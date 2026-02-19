import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const currentFilePath = fileURLToPath(import.meta.url);
const rootDir = resolve(dirname(currentFilePath), "..");
const backendHost = process.env.F024_BACKEND_HOST ?? "127.0.0.1";
const backendPort = Number(process.env.F024_BACKEND_PORT ?? 4176);
const baseUrl = `http://${backendHost}:${backendPort}`;
const startupTimeoutMs = Number(process.env.F024_STARTUP_TIMEOUT_MS ?? 15_000);

function buildBackendProcess() {
  const env = {
    ...process.env,
    HOST: backendHost,
    PORT: String(backendPort)
  };

  const child = spawn("npm", ["run", "dev", "--workspace", "backend"], {
    cwd: rootDir,
    env,
    stdio: ["ignore", "pipe", "pipe"]
  });

  const logs = [];
  const appendLog = (chunk) => {
    const text = chunk.toString();
    logs.push(text);
    if (logs.length > 200) {
      logs.shift();
    }
  };

  child.stdout?.on("data", appendLog);
  child.stderr?.on("data", appendLog);

  return {
    child,
    getLogs: () => logs.join("")
  };
}

async function waitForServerHealthy(getLogs) {
  const deadline = Date.now() + startupTimeoutMs;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/healthz`);
      if (response.ok) {
        return;
      }
    } catch {
      // Retry until timeout.
    }
    await delay(150);
  }

  const logs = getLogs().trim();
  throw new Error(
    `Timed out waiting for backend health at ${baseUrl}/healthz.\n` +
      (logs ? `Recent backend logs:\n${logs}` : "No backend logs captured.")
  );
}

async function stopBackend(child) {
  if (child.exitCode !== null) {
    return;
  }

  child.kill("SIGTERM");
  const exitPromise = once(child, "exit");
  const timeoutPromise = delay(2_000);
  await Promise.race([exitPromise, timeoutPromise]);

  if (child.exitCode === null) {
    child.kill("SIGKILL");
    await once(child, "exit");
  }
}

async function requestJson(path, init) {
  const response = await fetch(`${baseUrl}${path}`, init);

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  return {
    status: response.status,
    ok: response.ok,
    payload
  };
}

async function postJson(path, body) {
  return requestJson(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
}

function assertOkResult(result, label) {
  if (!result.ok) {
    throw new Error(
      `${label} failed with status ${result.status}: ${JSON.stringify(result.payload)}`
    );
  }
}

async function runMvpFlow() {
  const created = await postJson("/api/rooms", { displayName: "Host F024" });
  assert.equal(created.status, 201, "create room should return 201");
  assert.ok(created.payload, "create room payload missing");

  const roomCode = created.payload.roomCode;
  const hostPlayerId = created.payload.hostPlayerId;
  assert.equal(typeof roomCode, "string");
  assert.equal(typeof hostPlayerId, "string");

  const joinOne = await postJson("/api/rooms/join", { displayName: "P1 F024", roomCode });
  const joinTwo = await postJson("/api/rooms/join", { displayName: "P2 F024", roomCode });
  assertOkResult(joinOne, "join player one");
  assertOkResult(joinTwo, "join player two");
  assert.equal(joinTwo.payload.playerCount, 3, "three players should be connected");

  const started = await postJson("/api/rooms/start", {
    actorPlayerId: hostPlayerId,
    roomCode
  });
  assertOkResult(started, "start game");

  const expectedStreetOrder = ["preflop", "flop", "turn", "river", "showdown"];
  const visitedStreets = new Set([started.payload.street]);
  let snapshot = started.payload;
  let actionSteps = 0;

  while (snapshot.street !== "showdown") {
    actionSteps += 1;
    if (actionSteps > 120) {
      throw new Error(`Exceeded action safety limit before showdown. Last street: ${snapshot.street}`);
    }

    const actorPlayerId = snapshot.actingPlayerId;
    assert.equal(typeof actorPlayerId, "string", "acting player should exist before showdown");

    const tryCheck = await postJson("/api/rooms/action", {
      actorPlayerId,
      roomCode,
      actionType: "check"
    });

    if (tryCheck.ok) {
      snapshot = tryCheck.payload;
      visitedStreets.add(snapshot.street);
      continue;
    }

    const code = tryCheck.payload?.code;
    assert.equal(code, "CHECK_NOT_ALLOWED", "only check->call fallback is expected");

    const tryCall = await postJson("/api/rooms/action", {
      actorPlayerId,
      roomCode,
      actionType: "call"
    });
    assertOkResult(tryCall, "call action");
    snapshot = tryCall.payload;
    visitedStreets.add(snapshot.street);
  }

  for (const street of expectedStreetOrder) {
    assert.ok(visitedStreets.has(street), `street ${street} was not reached`);
  }

  const resolved = await postJson("/api/rooms/resolve-showdown", {
    actorPlayerId: hostPlayerId,
    roomCode
  });
  assertOkResult(resolved, "resolve showdown");
  assert.ok(resolved.payload.showdownSummary, "showdown summary should exist");

  const totalPayout = Object.values(resolved.payload.showdownSummary.totalPayoutByPlayerId).reduce(
    (sum, value) => sum + Number(value),
    0
  );
  assert.equal(totalPayout, resolved.payload.pot, "total payout should match settled pot");

  const completed = await postJson("/api/rooms/advance-phase", {
    actorPlayerId: hostPlayerId,
    roomCode,
    expectedCurrentStreet: "showdown"
  });
  assertOkResult(completed, "complete hand");
  assert.equal(completed.payload.street, "complete", "hand should move to complete");
  assert.ok(
    Array.isArray(completed.payload.expectedNextActions) &&
      completed.payload.expectedNextActions.includes("start_next_hand"),
    "table should be ready for next hand"
  );
  assert.equal(completed.payload.playerCount, 3, "all three players should remain connected");

  const nextHand = await postJson("/api/rooms/start", {
    actorPlayerId: hostPlayerId,
    roomCode
  });
  assertOkResult(nextHand, "start next hand");
  assert.equal(nextHand.payload.street, "preflop", "next hand should restart at preflop");
  assert.equal(
    nextHand.payload.handNumber,
    completed.payload.handNumber + 1,
    "next hand number should increment by one"
  );
  assert.equal(nextHand.payload.playerCount, 3, "next hand should include three connected players");

  return {
    roomCode,
    hostPlayerId,
    joinedPlayerIds: [joinOne.payload.joinedPlayerId, joinTwo.payload.joinedPlayerId],
    streetsVisited: expectedStreetOrder.filter((street) => visitedStreets.has(street)),
    showdownPot: resolved.payload.pot,
    completeStreet: completed.payload.street,
    nextHandNumber: nextHand.payload.handNumber
  };
}

async function main() {
  const { child, getLogs } = buildBackendProcess();
  let flowSummary = null;

  try {
    await waitForServerHealthy(getLogs);
    flowSummary = await runMvpFlow();
  } finally {
    await stopBackend(child);
  }

  console.log("F-024 MVP e2e flow passed");
  console.log(JSON.stringify(flowSummary, null, 2));
}

main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
