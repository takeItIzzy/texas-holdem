import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const currentFilePath = fileURLToPath(import.meta.url);
const rootDir = resolve(dirname(currentFilePath), "..");
const backendHost = process.env.F017_BACKEND_HOST ?? "127.0.0.1";
const backendPort = Number(process.env.F017_BACKEND_PORT ?? 4177);
const baseUrl = `http://${backendHost}:${backendPort}`;
const startupTimeoutMs = Number(process.env.F017_STARTUP_TIMEOUT_MS ?? 15_000);

function startBackendServer() {
  const child = spawn("npm", ["run", "dev", "--workspace", "backend"], {
    cwd: rootDir,
    env: {
      ...process.env,
      HOST: backendHost,
      PORT: String(backendPort)
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  const logs = [];
  const onData = (chunk) => {
    const text = chunk.toString();
    logs.push(text);
    if (logs.length > 200) {
      logs.shift();
    }
  };

  child.stdout?.on("data", onData);
  child.stderr?.on("data", onData);

  return {
    child,
    getLogs() {
      return logs.join("");
    }
  };
}

async function waitForHealth(getLogs) {
  const deadline = Date.now() + startupTimeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/healthz`);
      if (response.ok) {
        return;
      }
    } catch {
      // wait and retry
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
  await Promise.race([once(child, "exit"), delay(2_000)]);
  if (child.exitCode === null) {
    child.kill("SIGKILL");
    await once(child, "exit");
  }
}

async function postJson(path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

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

function assertOk(result, label) {
  if (!result.ok) {
    throw new Error(`${label} failed with ${result.status}: ${JSON.stringify(result.payload)}`);
  }
}

async function runFlow() {
  const created = await postJson("/api/rooms", { displayName: "Host F017" });
  assert.equal(created.status, 201);
  assert.ok(created.payload);
  const roomCode = created.payload.roomCode;
  const hostPlayerId = created.payload.hostPlayerId;

  const p1Join = await postJson("/api/rooms/join", { displayName: "P1 F017", roomCode });
  const p2Join = await postJson("/api/rooms/join", { displayName: "P2 F017", roomCode });
  assertOk(p1Join, "p1 join");
  assertOk(p2Join, "p2 join");
  const p1PlayerId = p1Join.payload.joinedPlayerId;
  const p2PlayerId = p2Join.payload.joinedPlayerId;

  const started = await postJson("/api/rooms/start", {
    actorPlayerId: hostPlayerId,
    roomCode
  });
  assertOk(started, "start");
  assert.equal(started.payload.actingPlayerId, hostPlayerId);

  const hostApplied = await postJson("/api/rooms/action", {
    actorPlayerId: hostPlayerId,
    roomCode,
    actionType: "call",
    actionSequence: 1
  });
  assertOk(hostApplied, "host applied");
  assert.equal(hostApplied.payload.actionSequenceStatus, "applied");
  assert.equal(hostApplied.payload.pot, 50);
  assert.equal(hostApplied.payload.actingPlayerId, p1PlayerId);

  const hostReplay = await postJson("/api/rooms/action", {
    actorPlayerId: hostPlayerId,
    roomCode,
    actionType: "call",
    actionSequence: 1
  });
  assertOk(hostReplay, "host replay");
  assert.equal(hostReplay.payload.actionSequenceStatus, "replayed");
  assert.equal(hostReplay.payload.pot, 50);
  assert.equal(hostReplay.payload.actingPlayerId, p1PlayerId);

  const hostOutOfTurn = await postJson("/api/rooms/action", {
    actorPlayerId: hostPlayerId,
    roomCode,
    actionType: "call",
    actionSequence: 2
  });
  assert.equal(hostOutOfTurn.status, 409);
  assert.equal(hostOutOfTurn.payload?.code, "NOT_ACTOR_TURN");

  const p1Applied = await postJson("/api/rooms/action", {
    actorPlayerId: p1PlayerId,
    roomCode,
    actionType: "call",
    actionSequence: 2
  });
  assertOk(p1Applied, "p1 applied");
  assert.equal(p1Applied.payload.actionSequenceStatus, "applied");
  assert.equal(p1Applied.payload.pot, 70);
  assert.equal(p1Applied.payload.actingPlayerId, p2PlayerId);

  const p1Stale = await postJson("/api/rooms/action", {
    actorPlayerId: p1PlayerId,
    roomCode,
    actionType: "call",
    actionSequence: 1
  });
  assertOk(p1Stale, "p1 stale");
  assert.equal(p1Stale.payload.actionSequenceStatus, "stale");
  assert.equal(p1Stale.payload.pot, 70);
  assert.equal(p1Stale.payload.actingPlayerId, p2PlayerId);

  const invalidSequenceType = await postJson("/api/rooms/action", {
    actorPlayerId: p2PlayerId,
    roomCode,
    actionType: "call",
    actionSequence: "invalid-sequence"
  });
  assert.equal(invalidSequenceType.status, 400);

  return {
    roomCode,
    hostPlayerId,
    p1PlayerId,
    p2PlayerId,
    hostReplayStatus: hostReplay.payload.actionSequenceStatus,
    p1StaleStatus: p1Stale.payload.actionSequenceStatus
  };
}

async function main() {
  const { child, getLogs } = startBackendServer();
  let summary = null;
  try {
    await waitForHealth(getLogs);
    summary = await runFlow();
  } finally {
    await stopBackend(child);
  }

  console.log("F-017 idempotency e2e flow passed");
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  console.error(message);
  process.exitCode = 1;
});
