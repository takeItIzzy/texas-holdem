import { createServer } from "node:http";
import { networkInterfaces } from "node:os";

const host = process.env.HOST ?? "0.0.0.0";
const port = Number(process.env.PORT ?? 5173);
const DEFAULT_BACKEND_PORT = 4174;
const configuredApiBaseUrl = (process.env.API_BASE_URL ?? "").trim();
const backendPortFromEnv = Number(process.env.API_PORT ?? DEFAULT_BACKEND_PORT);
const resolvedBackendPort =
  Number.isFinite(backendPortFromEnv) && backendPortFromEnv > 0
    ? Math.floor(backendPortFromEnv)
    : DEFAULT_BACKEND_PORT;

type RouteKey = "lobby" | "create-room" | "join-room" | "room";

function getLanIpv4Addresses(): string[] {
  const interfaces = networkInterfaces();
  const addresses = new Set<string>();

  for (const entries of Object.values(interfaces)) {
    if (!entries) {
      continue;
    }

    for (const entry of entries) {
      if (!entry || entry.family !== "IPv4" || entry.internal) {
        continue;
      }

      addresses.add(entry.address);
    }
  }

  return [...addresses];
}

function getAccessibleHosts(bindHost: string): string[] {
  if (bindHost !== "0.0.0.0" && bindHost !== "::") {
    return [bindHost];
  }

  return ["127.0.0.1", "localhost", ...getLanIpv4Addresses()];
}

function renderApiBaseScript(): string {
  return `
  const configuredApiBaseUrl = ${JSON.stringify(configuredApiBaseUrl)};
  const backendPort = ${resolvedBackendPort};
  const resolveApiBaseUrl = () => {
    if (configuredApiBaseUrl) {
      return configuredApiBaseUrl;
    }
    const protocol = window.location.protocol === "https:" ? "https:" : "http:";
    const hostname = window.location.hostname || "127.0.0.1";
    return protocol + "//" + hostname + ":" + String(backendPort);
  };
  const apiBaseUrl = resolveApiBaseUrl();
`;
}

const backendTargetHint = configuredApiBaseUrl
  ? configuredApiBaseUrl
  : "auto-resolve current host on port " + String(resolvedBackendPort);

const styles = `
:root {
  color-scheme: light;
  --bg: #edf2e1;
  --paper: #fffdf7;
  --ink: #14211c;
  --muted: #5c6e64;
  --accent: #0e6b49;
  --accent-2: #e4f3ea;
  --danger: #8d1d1d;
  --line: #d3e0d7;
  font-family: "Trebuchet MS", "Avenir Next", "Segoe UI", sans-serif;
}
* {
  box-sizing: border-box;
}
body {
  margin: 0;
  min-height: 100vh;
  background:
    radial-gradient(circle at 20% 10%, #f9f6de 0%, transparent 35%),
    radial-gradient(circle at 85% 5%, #dceddd 0%, transparent 40%),
    linear-gradient(180deg, #f4f8eb, var(--bg));
  color: var(--ink);
}
.shell {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}
.panel {
  width: min(100%, 30rem);
  border: 1px solid var(--line);
  border-radius: 1.1rem;
  background: var(--paper);
  box-shadow: 0 20px 50px rgba(16, 42, 29, 0.12);
  padding: 1rem;
}
.badge {
  display: inline-block;
  font-size: 0.72rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--accent);
  background: var(--accent-2);
  border-radius: 999px;
  padding: 0.24rem 0.54rem;
}
h1 {
  margin: 0.6rem 0 0.25rem;
  font-size: clamp(1.35rem, 7.2vw, 2rem);
  line-height: 1.08;
}
p {
  margin: 0;
  color: var(--muted);
  line-height: 1.35;
}
.stack {
  margin-top: 1rem;
  display: grid;
  gap: 0.7rem;
}
.cta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.8rem;
  text-decoration: none;
  color: inherit;
  border: 1px solid var(--line);
  border-radius: 0.9rem;
  padding: 0.9rem;
  background: #ffffff;
}
.cta strong {
  font-size: 1rem;
}
.cta span {
  color: var(--muted);
  font-size: 0.85rem;
}
.arrow {
  color: var(--accent);
  font-weight: 700;
}
form {
  margin-top: 1rem;
  display: grid;
  gap: 0.75rem;
}
label {
  display: grid;
  gap: 0.35rem;
  font-size: 0.86rem;
  color: var(--ink);
}
input {
  border: 1px solid var(--line);
  border-radius: 0.72rem;
  padding: 0.72rem;
  font-size: 1rem;
}
button,
.button-link {
  border: 0;
  border-radius: 0.75rem;
  background: var(--accent);
  color: #fff;
  font-size: 0.96rem;
  padding: 0.76rem 0.92rem;
  text-decoration: none;
  text-align: center;
}
button[disabled] {
  opacity: 0.65;
}
.alt-link {
  margin-top: 0.7rem;
  display: inline-block;
  color: var(--accent);
  text-decoration: none;
  font-size: 0.9rem;
}
.tip {
  margin-top: 0.8rem;
  font-size: 0.8rem;
  color: var(--muted);
}
.inline-error {
  margin-top: 0.75rem;
  padding: 0.65rem 0.7rem;
  border-radius: 0.7rem;
  border: 1px solid #ecc8c8;
  background: #fff0f0;
  color: var(--danger);
  font-size: 0.86rem;
}
.result-card {
  margin-top: 0.75rem;
  border: 1px solid var(--line);
  border-radius: 0.8rem;
  background: #ffffff;
  padding: 0.75rem;
}
.result-card h2 {
  margin: 0 0 0.55rem;
  font-size: 1rem;
}
.result-row {
  display: flex;
  justify-content: space-between;
  gap: 0.8rem;
  margin-top: 0.35rem;
  font-size: 0.9rem;
}
.result-row code {
  color: var(--accent);
  font-weight: 700;
  letter-spacing: 0.08em;
}
.roster-list {
  margin: 0.6rem 0 0;
  padding-left: 1rem;
  color: var(--ink);
}
.roster-list li {
  margin: 0.28rem 0;
  font-size: 0.88rem;
}
.street-pill {
  display: inline-block;
  border-radius: 999px;
  background: #e7f3eb;
  color: #1b5f43;
  padding: 0.25rem 0.62rem;
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}
.table-card {
  margin-top: 0.75rem;
  border: 1px solid var(--line);
  border-radius: 0.85rem;
  background: linear-gradient(180deg, #103f2f, #0e3125);
  color: #ecfff6;
  padding: 0.78rem;
}
.table-card h2 {
  margin: 0 0 0.55rem;
  font-size: 0.98rem;
}
.table-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.4rem;
  font-size: 0.86rem;
}
.table-row strong {
  color: #b7f0d4;
}
.card-strip {
  margin-top: 0.6rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.36rem;
}
.playing-card {
  border-radius: 0.48rem;
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: #f6fff9;
  color: #14211c;
  min-width: 2rem;
  text-align: center;
  font-weight: 700;
  letter-spacing: 0.02em;
  padding: 0.24rem 0.36rem;
  font-size: 0.82rem;
}
.playing-card--hidden {
  background: rgba(255, 255, 255, 0.16);
  color: #ddf5e8;
}
.seat-grid {
  margin-top: 0.62rem;
  display: grid;
  gap: 0.48rem;
}
.seat-item {
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 0.7rem;
  background: rgba(255, 255, 255, 0.08);
  padding: 0.5rem 0.58rem;
}
.seat-item--self {
  border-color: rgba(183, 240, 212, 0.7);
  background: rgba(183, 240, 212, 0.12);
}
.seat-head {
  display: flex;
  justify-content: space-between;
  gap: 0.55rem;
  align-items: center;
  font-size: 0.84rem;
}
.seat-meta {
  margin-top: 0.25rem;
  font-size: 0.78rem;
  color: #cfe9dc;
}
.action-card {
  margin-top: 0.75rem;
  border: 1px solid var(--line);
  border-radius: 0.85rem;
  background: #f9fdfb;
  padding: 0.7rem;
}
.action-card h2 {
  margin: 0 0 0.45rem;
  font-size: 0.95rem;
}
.action-help {
  margin-top: 0.2rem;
  font-size: 0.8rem;
  color: var(--muted);
}
.action-row {
  margin-top: 0.58rem;
  display: flex;
  gap: 0.46rem;
}
.action-row input {
  margin: 0;
  flex: 1;
  min-width: 0;
  padding: 0.58rem 0.62rem;
  font-size: 0.9rem;
}
.action-grid {
  margin-top: 0.58rem;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
}
.action-btn {
  border: 1px solid var(--line);
  border-radius: 0.66rem;
  background: #f4fbf7;
  color: #15563d;
  padding: 0.5rem 0.45rem;
  font-size: 0.82rem;
}
.action-btn--primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.action-btn[disabled] {
  opacity: 0.55;
}
.ghost {
  margin-top: 0.75rem;
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 0.75rem;
  background: #f4fbf7;
  color: var(--accent);
  font-size: 0.92rem;
  padding: 0.72rem;
}
@media (min-width: 640px) {
  .panel {
    padding: 1.2rem;
  }
}
@media (orientation: landscape) and (max-height: 500px) {
  .shell {
    align-items: flex-start;
    padding-top: 0.6rem;
    padding-bottom: 0.6rem;
  }
  .panel {
    width: min(100%, 40rem);
    display: grid;
    grid-template-columns: 1.1fr 1fr;
    gap: 1rem;
    align-items: start;
  }
  .hero,
  .content {
    min-width: 0;
  }
  .stack {
    margin-top: 0;
  }
}
`;

function htmlLayout(opts: {
  title: string;
  route: RouteKey;
  subtitle: string;
  body: string;
  script?: string;
}): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${opts.title}</title>
    <style>${styles}</style>
  </head>
  <body data-route="${opts.route}">
    <main class="shell">
      <section class="panel">
        <header class="hero">
          <span class="badge">Party local mode</span>
          <h1>${opts.title}</h1>
          <p>${opts.subtitle}</p>
          <p class="tip">Backend target: ${backendTargetHint}</p>
          <p class="tip">Share URL: <code data-testid="share-url-text">loading...</code></p>
        </header>
        <section class="content">
          ${opts.body}
        </section>
      </section>
    </main>
    <script>
      (() => {
        const shareUrlText = document.querySelector('[data-testid="share-url-text"]');
        if (shareUrlText) {
          shareUrlText.textContent = window.location.origin;
        }
      })();
    </script>
    ${opts.script ?? ""}
  </body>
</html>`;
}

function lobbyPage(): string {
  return htmlLayout({
    title: "Texas Holdem Party Local",
    route: "lobby",
    subtitle: "Mobile-first lobby shell for host create-room and player join-room flows.",
    body: `
      <nav class="stack" aria-label="Lobby actions">
        <a class="cta" href="/create-room" data-testid="cta-create-room">
          <span>
            <strong>Create room</strong><br />
            <span>Host starts a new table and gets a six-digit key</span>
          </span>
          <span class="arrow">→</span>
        </a>
        <a class="cta" href="/join-room" data-testid="cta-join-room">
          <span>
            <strong>Join room</strong><br />
            <span>Players enter a key and join from mobile or desktop</span>
          </span>
          <span class="arrow">→</span>
        </a>
      </nav>
    `
  });
}

function createRoomPage(): string {
  const script = `<script>
(() => {
${renderApiBaseScript()}
  const form = document.querySelector('[data-testid="create-room-form"]');
  if (!form) {
    return;
  }

  const nameInput = document.querySelector('[data-testid="host-display-name"]');
  const submitButton = document.querySelector('[data-testid="create-room-submit"]');
  const errorBox = document.querySelector('[data-testid="create-room-error"]');

  if (!(nameInput instanceof HTMLInputElement)) {
    return;
  }

  const SAFE_ERROR_MESSAGE_BY_CODE = {
    ROOM_NOT_FOUND: "Room is unavailable. Ask host to create a new room key.",
    ROOM_NOT_JOINABLE: "Room is no longer accepting joins.",
    ROOM_NOT_WAITING: "This action is only available before the hand starts.",
    ROOM_NOT_IN_HAND: "This action is only available during an active hand.",
    HOST_ONLY_ACTION: "Only the host can perform this action.",
    NOT_ACTOR_TURN: "Wait for your turn before acting.",
    ACTION_NOT_ALLOWED: "This action is not allowed right now.",
    CHECK_NOT_ALLOWED: "Check is not available in this state.",
    CALL_NOT_ALLOWED: "Call is not available in this state.",
    INVALID_BET_AMOUNT: "Bet amount is invalid for the current state.",
    INVALID_RAISE_AMOUNT: "Raise amount is invalid for the current state.",
    INSUFFICIENT_CHIPS: "Insufficient chips for this action.",
    BLIND_VALUE_INVALID: "Blind values must be valid positive integers with small blind <= big blind.",
    ACTION_SEQUENCE_INVALID: "Action sequence is out of sync. Reload the room and retry.",
    RECONNECT_TOKEN_INVALID: "Session expired. Rejoin the room from lobby.",
    DISPLAY_NAME_MISMATCH: "Reconnect name mismatch. Use the original session name.",
    ROOM_REQUEST_FAILED: "Server request failed. Retry in a moment.",
    API_ROUTE_NOT_FOUND: "API route is unavailable in this local build.",
    REQUEST_JSON_INVALID: "Request payload is invalid JSON.",
    REQUEST_BODY_TOO_LARGE: "Request payload is too large.",
    JOIN_RATE_LIMITED: "Too many invalid join attempts. Wait briefly and retry.",
    STREAM_INTERRUPTED: "Realtime connection interrupted. Waiting for reconnection..."
  };

  const getPayloadErrorCode = (payload) => {
    if (payload && typeof payload === "object" && typeof payload.code === "string") {
      return payload.code;
    }
    return null;
  };

  const buildSafeServerError = (payload, fallbackMessage) => {
    const errorCode = getPayloadErrorCode(payload);
    const safeMessage =
      errorCode && typeof SAFE_ERROR_MESSAGE_BY_CODE[errorCode] === "string"
        ? SAFE_ERROR_MESSAGE_BY_CODE[errorCode]
        : fallbackMessage;
    const wrapped = new Error(safeMessage);
    if (errorCode) {
      wrapped.code = errorCode;
    }
    return wrapped;
  };

  const readErrorCode = (error) => {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      typeof error.code === "string"
    ) {
      return error.code;
    }
    return null;
  };

  const renderHostDiagnostics = () => {
    if (
      !(hostDiagnosticsCard instanceof HTMLElement) ||
      !(hostDiagnosticsList instanceof HTMLElement) ||
      !(hostDiagnosticsEmpty instanceof HTMLElement)
    ) {
      return;
    }

    hostDiagnosticsCard.hidden = activeRole !== "host";
    if (activeRole !== "host") {
      return;
    }

    hostDiagnosticsList.innerHTML = "";
    if (hostDiagnostics.length === 0) {
      hostDiagnosticsEmpty.hidden = false;
      hostDiagnosticsEmpty.textContent = "No runtime errors captured for this host session.";
      return;
    }

    hostDiagnosticsEmpty.hidden = true;

    for (const entry of hostDiagnostics) {
      const item = document.createElement("li");
      const codePrefix = entry.code ? "[" + entry.code + "] " : "";
      item.textContent = entry.ts + " • " + entry.category + " • " + codePrefix + entry.message;
      hostDiagnosticsList.appendChild(item);
    }
  };

  const recordHostDiagnostic = (category, message, code = null) => {
    if (activeRole !== "host") {
      return;
    }

    const now = new Date();
    hostDiagnostics.unshift({
      ts: now.toLocaleTimeString(),
      category,
      message,
      code
    });
    while (hostDiagnostics.length > HOST_DIAGNOSTIC_LIMIT) {
      hostDiagnostics.pop();
    }
    renderHostDiagnostics();
  };

  const showError = (message, options = {}) => {
    if (!errorBox) {
      return;
    }
    errorBox.textContent = message;
    errorBox.hidden = false;
    const category =
      options && typeof options.category === "string" ? options.category : "runtime";
    const code = options && typeof options.code === "string" ? options.code : null;
    recordHostDiagnostic(category, message, code);
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (errorBox) {
      errorBox.hidden = true;
      errorBox.textContent = "";
    }

    const displayName = nameInput.value.trim();
    if (!displayName) {
      showError("Please enter a host display name.");
      return;
    }

    if (displayName.length > 24) {
      showError("Display name must be 24 characters or fewer.");
      return;
    }

    if (!/^[\\p{L}\\p{N} ._'-]+$/u.test(displayName)) {
      showError("Display name can only use letters, numbers, spaces, periods, apostrophes, underscores, and hyphens.");
      return;
    }

    if (submitButton instanceof HTMLButtonElement) {
      submitButton.disabled = true;
      submitButton.textContent = "Creating room...";
    }

    try {
      const response = await fetch(apiBaseUrl + "/api/rooms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ displayName })
      });

      let payload = {};
      try {
        payload = await response.json();
      } catch {
        payload = {};
      }

      if (!response.ok) {
        const fallbackMessage = "Unable to create room right now.";
        const message =
          payload && typeof payload.error === "string" ? payload.error : fallbackMessage;
        throw new Error(message);
      }

      const roomCode =
        payload && typeof payload.roomCode === "string" ? payload.roomCode : "";
      const hostPlayerId =
        payload && typeof payload.hostPlayerId === "string" ? payload.hostPlayerId : "";
      const hostDisplayName =
        payload && typeof payload.hostDisplayName === "string"
          ? payload.hostDisplayName
          : displayName;
      const reconnectToken =
        payload && typeof payload.reconnectToken === "string" ? payload.reconnectToken : "";

      if (!roomCode || !hostPlayerId || !reconnectToken) {
        throw new Error("Backend response missing room credentials.");
      }

      const params = new URLSearchParams({
        roomCode,
        playerId: hostPlayerId,
        displayName: hostDisplayName,
        reconnectToken,
        role: "host"
      });

      window.location.assign("/room?" + params.toString());
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unexpected error while creating room.";
      showError(message);
    } finally {
      if (submitButton instanceof HTMLButtonElement) {
        submitButton.disabled = false;
        submitButton.textContent = "Create room key";
      }
    }
  });
})();
</script>`;

  return htmlLayout({
    title: "Create Room",
    route: "create-room",
    subtitle: "Host enters a name and moves into live room waiting area with generated key.",
    body: `
      <form aria-label="Create room form" data-testid="create-room-form">
        <label>
          Host display name
          <input type="text" placeholder="e.g. Alex" maxlength="24" data-testid="host-display-name" />
        </label>
        <button type="submit" data-testid="create-room-submit">Create room key</button>
      </form>
      <p class="inline-error" data-testid="create-room-error" hidden></p>
      <a class="alt-link" href="/" data-testid="back-lobby-link">← Back to lobby</a>
    `,
    script
  });
}

function joinRoomPage(): string {
  const script = `<script>
(() => {
${renderApiBaseScript()}
  const form = document.querySelector('[data-testid="join-room-form"]');
  if (!form) {
    return;
  }

  const nameInput = document.querySelector('[data-testid="join-player-name"]');
  const roomCodeInput = document.querySelector('[data-testid="join-room-code"]');
  const submitButton = document.querySelector('[data-testid="join-room-submit"]');
  const errorBox = document.querySelector('[data-testid="join-room-error"]');

  if (!(nameInput instanceof HTMLInputElement) || !(roomCodeInput instanceof HTMLInputElement)) {
    return;
  }

  const showError = (message) => {
    if (!errorBox) {
      return;
    }
    errorBox.textContent = message;
    errorBox.hidden = false;
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (errorBox) {
      errorBox.hidden = true;
      errorBox.textContent = "";
    }

    const displayName = nameInput.value.trim();
    const roomCode = roomCodeInput.value.trim();

    if (!displayName) {
      showError("Please enter your display name.");
      return;
    }

    if (displayName.length > 24) {
      showError("Display name must be 24 characters or fewer.");
      return;
    }

    if (!/^[\\p{L}\\p{N} ._'-]+$/u.test(displayName)) {
      showError("Display name can only use letters, numbers, spaces, periods, apostrophes, underscores, and hyphens.");
      return;
    }

    if (!/^\\d{6}$/.test(roomCode)) {
      showError("Room key must be exactly six numeric digits.");
      return;
    }

    if (submitButton instanceof HTMLButtonElement) {
      submitButton.disabled = true;
      submitButton.textContent = "Joining room...";
    }

    try {
      const response = await fetch(apiBaseUrl + "/api/rooms/join", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ displayName, roomCode })
      });

      let payload = {};
      try {
        payload = await response.json();
      } catch {
        payload = {};
      }

      if (!response.ok) {
        const fallbackMessage = "Unable to join room right now.";
        const message =
          payload && typeof payload.error === "string" ? payload.error : fallbackMessage;
        throw new Error(message);
      }

      const joinedPlayerId =
        payload && typeof payload.joinedPlayerId === "string" ? payload.joinedPlayerId : "";
      const joinedDisplayName =
        payload && typeof payload.joinedDisplayName === "string"
          ? payload.joinedDisplayName
          : displayName;
      const responseRoomCode =
        payload && typeof payload.roomCode === "string" ? payload.roomCode : roomCode;
      const reconnectToken =
        payload && typeof payload.reconnectToken === "string" ? payload.reconnectToken : "";

      if (!joinedPlayerId || !reconnectToken) {
        throw new Error("Backend response missing player session id.");
      }

      const params = new URLSearchParams({
        roomCode: responseRoomCode,
        playerId: joinedPlayerId,
        displayName: joinedDisplayName,
        reconnectToken,
        role: "player"
      });

      window.location.assign("/room?" + params.toString());
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unexpected error while joining room.";
      showError(message);
    } finally {
      if (submitButton instanceof HTMLButtonElement) {
        submitButton.disabled = false;
        submitButton.textContent = "Join room";
      }
    }
  });
})();
</script>`;

  return htmlLayout({
    title: "Join Room",
    route: "join-room",
    subtitle: "Enter room key and move into synchronized waiting area.",
    body: `
      <form aria-label="Join room form" data-testid="join-room-form">
        <label>
          Player display name
          <input
            type="text"
            placeholder="e.g. Mia"
            maxlength="24"
            data-testid="join-player-name"
          />
        </label>
        <label>
          Six-digit room key
          <input
            type="text"
            inputmode="numeric"
            maxlength="6"
            placeholder="123456"
            data-testid="join-room-code"
          />
        </label>
        <button type="submit" data-testid="join-room-submit">Join room</button>
      </form>
      <p class="inline-error" data-testid="join-room-error" hidden></p>
      <a class="alt-link" href="/" data-testid="back-lobby-link">← Back to lobby</a>
    `,
    script
  });
}

function roomPage(): string {
  const script = `<script>
(() => {
${renderApiBaseScript()}
  const params = new URLSearchParams(window.location.search);
  let roomCode = (params.get("roomCode") || "").trim();
  let reconnectToken = (params.get("reconnectToken") || "").trim();
  let activePlayerId = (params.get("playerId") || "").trim();
  let activeDisplayName = (params.get("displayName") || "").trim();
  let activeRole = (params.get("role") || "player").trim() === "host" ? "host" : "player";

  const roomCodeValue = document.querySelector('[data-testid="room-code-value"]');
  const roleValue = document.querySelector('[data-testid="room-role-value"]');
  const statusValue = document.querySelector('[data-testid="room-status-value"]');
  const playerValue = document.querySelector('[data-testid="room-player-value"]');
  const playerCountValue = document.querySelector('[data-testid="room-player-count"]');
  const eventValue = document.querySelector('[data-testid="room-last-event"]');
  const rosterList = document.querySelector('[data-testid="room-live-roster"]');
  const blindConfigCard = document.querySelector('[data-testid="blind-config-card"]');
  const blindCurrentValue = document.querySelector('[data-testid="blind-current-value"]');
  const blindSmallInput = document.querySelector('[data-testid="blind-small-input"]');
  const blindBigInput = document.querySelector('[data-testid="blind-big-input"]');
  const blindApplyButton = document.querySelector('[data-testid="blind-apply-submit"]');
  const blindConfigHelp = document.querySelector('[data-testid="blind-config-help"]');
  const streetValue = document.querySelector('[data-testid="table-street-value"]');
  const turnValue = document.querySelector('[data-testid="table-turn-value"]');
  const potValue = document.querySelector('[data-testid="table-pot-value"]');
  const communityCards = document.querySelector('[data-testid="table-community-cards"]');
  const holeCards = document.querySelector('[data-testid="table-hole-cards"]');
  const seatGrid = document.querySelector('[data-testid="table-seat-grid"]');
  const actionHelp = document.querySelector('[data-testid="action-bar-help"]');
  const actionAmountInput = document.querySelector('[data-testid="action-amount-input"]');
  const foldButton = document.querySelector('[data-testid="action-fold"]');
  const checkButton = document.querySelector('[data-testid="action-check"]');
  const callButton = document.querySelector('[data-testid="action-call"]');
  const betButton = document.querySelector('[data-testid="action-bet"]');
  const raiseButton = document.querySelector('[data-testid="action-raise"]');
  const allInButton = document.querySelector('[data-testid="action-all-in"]');
  const errorBox = document.querySelector('[data-testid="room-live-error"]');
  const hostDiagnosticsCard = document.querySelector('[data-testid="host-diagnostics-card"]');
  const hostDiagnosticsList = document.querySelector('[data-testid="host-diagnostics-list"]');
  const hostDiagnosticsEmpty = document.querySelector('[data-testid="host-diagnostics-empty"]');
  const startButton = document.querySelector('[data-testid="start-game-submit"]');
  const dissolveButton = document.querySelector('[data-testid="dissolve-room-submit"]');
  const leaveButton = document.querySelector('[data-testid="leave-room-submit"]');
  const actionButtons = [foldButton, checkButton, callButton, betButton, raiseButton, allInButton];

  let stream = null;
  let roomClosed = false;
  let actionInFlight = false;
  let blindConfigInFlight = false;
  let blindInputsDirty = false;
  let latestRoster = null;
  let latestHandView = null;
  const HOST_DIAGNOSTIC_LIMIT = 10;
  const hostDiagnostics = [];

  const showError = (message) => {
    if (!errorBox) {
      return;
    }
    errorBox.textContent = message;
    errorBox.hidden = false;
  };

  const clearError = () => {
    if (!errorBox) {
      return;
    }
    errorBox.hidden = true;
    errorBox.textContent = "";
  };

  const setEventMessage = (message) => {
    if (eventValue) {
      eventValue.textContent = message;
    }
  };

  const setStatus = (status) => {
    if (!statusValue) {
      return;
    }
    statusValue.textContent = typeof status === "string" && status.length > 0 ? status : "waiting";
  };

  const formatStreet = (street) => {
    if (typeof street !== "string" || street.length === 0) {
      return "lobby";
    }
    return street.replaceAll("-", " ").toUpperCase();
  };

  const formatCard = (card) => {
    if (typeof card !== "string" || card.length < 2) {
      return "--";
    }
    const suit = card.slice(-1).toUpperCase();
    const rawRank = card.slice(0, -1).toUpperCase();
    const rank = rawRank === "T" ? "10" : rawRank;
    return rank + suit;
  };

  const setCardStrip = (container, cards, hiddenCount) => {
    if (!(container instanceof HTMLElement)) {
      return;
    }
    container.innerHTML = "";

    const normalizedCards = Array.isArray(cards)
      ? cards.filter((entry) => typeof entry === "string")
      : [];

    if (normalizedCards.length === 0 && hiddenCount <= 0) {
      const placeholder = document.createElement("span");
      placeholder.className = "playing-card playing-card--hidden";
      placeholder.textContent = "--";
      container.appendChild(placeholder);
      return;
    }

    for (const card of normalizedCards) {
      const token = document.createElement("span");
      token.className = "playing-card";
      token.textContent = formatCard(card);
      container.appendChild(token);
    }

    for (let index = 0; index < hiddenCount; index += 1) {
      const token = document.createElement("span");
      token.className = "playing-card playing-card--hidden";
      token.textContent = "??";
      container.appendChild(token);
    }
  };

  const setRoleLabel = () => {
    if (roleValue) {
      roleValue.textContent = activeRole === "host" ? "Host" : "Player";
    }
  };

  const applyRoleControls = () => {
    if (leaveButton instanceof HTMLButtonElement) {
      leaveButton.hidden = activeRole === "host";
    }
    if (startButton instanceof HTMLButtonElement) {
      startButton.hidden = activeRole !== "host";
    }
    if (dissolveButton instanceof HTMLButtonElement) {
      dissolveButton.hidden = activeRole !== "host";
    }
    if (blindConfigCard instanceof HTMLElement) {
      blindConfigCard.hidden = activeRole !== "host";
    }
    if (hostDiagnosticsCard instanceof HTMLElement) {
      hostDiagnosticsCard.hidden = activeRole !== "host";
    }
    renderHostDiagnostics();
  };

  const formatBlindSummary = (smallBlind, bigBlind) => {
    return "SB " + String(smallBlind) + " / BB " + String(bigBlind);
  };

  const parseBlindInput = (inputElement) => {
    if (!(inputElement instanceof HTMLInputElement)) {
      return null;
    }

    const raw = inputElement.value.trim();
    if (raw.length === 0) {
      return null;
    }

    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      return null;
    }

    return parsed;
  };

  const syncBlindConfigControls = () => {
    if (!(blindConfigCard instanceof HTMLElement)) {
      return;
    }

    const isHost = activeRole === "host";
    blindConfigCard.hidden = !isHost;
    if (!isHost) {
      return;
    }

    const blindConfig =
      latestRoster &&
      latestRoster.blindConfig &&
      typeof latestRoster.blindConfig.smallBlind === "number" &&
      typeof latestRoster.blindConfig.bigBlind === "number"
        ? latestRoster.blindConfig
        : { smallBlind: 10, bigBlind: 20 };

    if (blindCurrentValue) {
      blindCurrentValue.textContent = formatBlindSummary(blindConfig.smallBlind, blindConfig.bigBlind);
    }

    if (blindSmallInput instanceof HTMLInputElement && (!blindInputsDirty || blindConfigInFlight)) {
      blindSmallInput.value = String(blindConfig.smallBlind);
    }

    if (blindBigInput instanceof HTMLInputElement && (!blindInputsDirty || blindConfigInFlight)) {
      blindBigInput.value = String(blindConfig.bigBlind);
    }

    const roomStatus =
      latestRoster && typeof latestRoster.roomStatus === "string" ? latestRoster.roomStatus : "waiting";
    const hasRoster = !!latestRoster;
    const canConfigure =
      hasRoster &&
      !roomClosed &&
      !actionInFlight &&
      !blindConfigInFlight &&
      roomStatus === "waiting" &&
      isHost;

    if (blindSmallInput instanceof HTMLInputElement) {
      blindSmallInput.disabled = !canConfigure;
    }
    if (blindBigInput instanceof HTMLInputElement) {
      blindBigInput.disabled = !canConfigure;
    }
    if (blindApplyButton instanceof HTMLButtonElement) {
      blindApplyButton.disabled = !canConfigure;
      blindApplyButton.textContent = blindConfigInFlight
        ? "Applying..."
        : "Apply blind values";
    }

    if (blindConfigHelp) {
      if (roomClosed) {
        blindConfigHelp.textContent = "Room is closed.";
      } else if (!hasRoster) {
        blindConfigHelp.textContent = "Waiting for room sync before blind configuration.";
      } else if (roomStatus !== "waiting") {
        blindConfigHelp.textContent = "Blind values are locked after the hand starts.";
      } else if (blindConfigInFlight) {
        blindConfigHelp.textContent = "Applying blind values...";
      } else {
        blindConfigHelp.textContent =
          "Host-only setup: set positive integer blinds where small blind <= big blind.";
      }
    }
  };

  const writeSessionToUrl = () => {
    const nextParams = new URLSearchParams({
      roomCode,
      playerId: activePlayerId,
      displayName: activeDisplayName,
      reconnectToken,
      role: activeRole
    });
    window.history.replaceState({}, "", "/room?" + nextParams.toString());
  };

  const renderSeatGrid = (players) => {
    if (!(seatGrid instanceof HTMLElement)) {
      return;
    }

    seatGrid.innerHTML = "";
    const normalizedPlayers =
      Array.isArray(players) && players.length > 0
        ? players
            .filter((entry) => entry && typeof entry === "object")
            .slice()
            .sort((a, b) => {
              const seatA = typeof a.seatIndex === "number" ? a.seatIndex : 999;
              const seatB = typeof b.seatIndex === "number" ? b.seatIndex : 999;
              return seatA - seatB;
            })
        : [];

    for (const entry of normalizedPlayers) {
      const item = document.createElement("div");
      item.className = "seat-item";
      if (entry.playerId === activePlayerId) {
        item.className += " seat-item--self";
      }

      const seatIndex = typeof entry.seatIndex === "number" ? entry.seatIndex : -1;
      const seatLabel = seatIndex >= 0 ? "Seat " + String(seatIndex + 1) : "Seat ?";
      const playerName = typeof entry.displayName === "string" ? entry.displayName : "Unknown";
      const hostSuffix = entry.isHost === true ? " (host)" : "";
      const disconnected = entry.isConnected === false ? " [left]" : "";

      const chips = typeof entry.chips === "number" ? entry.chips : 0;
      const currentBet = typeof entry.currentBet === "number" ? entry.currentBet : 0;
      const totalContribution =
        typeof entry.totalContribution === "number" ? entry.totalContribution : 0;

      let statusSuffix = "";
      if (entry.hasFolded === true) {
        statusSuffix = " folded";
      } else if (entry.isAllIn === true) {
        statusSuffix = " all-in";
      }

      const head = document.createElement("div");
      head.className = "seat-head";
      head.innerHTML =
        "<strong>" +
        seatLabel +
        ": " +
        playerName +
        hostSuffix +
        disconnected +
        "</strong>" +
        "<strong>" +
        String(chips) +
        " chips</strong>";

      const meta = document.createElement("div");
      meta.className = "seat-meta";
      meta.textContent =
        "Bet: " +
        String(currentBet) +
        " | Total: " +
        String(totalContribution) +
        (statusSuffix ? " |" + statusSuffix : "");

      item.appendChild(head);
      item.appendChild(meta);
      seatGrid.appendChild(item);
    }
  };

  const renderRoster = (players) => {
    if (!(rosterList instanceof HTMLElement)) {
      return;
    }

    rosterList.innerHTML = "";

    const normalizedPlayers =
      Array.isArray(players) && players.length > 0
        ? players
            .filter((entry) => entry && typeof entry === "object")
            .slice()
            .sort((a, b) => {
              const seatA = typeof a.seatIndex === "number" ? a.seatIndex : 999;
              const seatB = typeof b.seatIndex === "number" ? b.seatIndex : 999;
              return seatA - seatB;
            })
        : [];

    for (const entry of normalizedPlayers) {
      const seatIndex = typeof entry.seatIndex === "number" ? entry.seatIndex : -1;
      const seatLabel = seatIndex >= 0 ? "Seat " + String(seatIndex + 1) : "Seat ?";
      const name = typeof entry.displayName === "string" ? entry.displayName : "Unknown";
      const hostSuffix = entry.isHost === true ? " (host)" : "";
      const connectedSuffix = entry.isConnected === false ? " [left]" : "";

      const item = document.createElement("li");
      item.textContent = seatLabel + ": " + name + hostSuffix + connectedSuffix;
      rosterList.appendChild(item);
    }
  };

  const renderTable = () => {
    if (streetValue) {
      const street = latestRoster && typeof latestRoster.street === "string" ? latestRoster.street : "lobby";
      streetValue.textContent = formatStreet(street);
    }

    if (potValue) {
      const pot = latestRoster && typeof latestRoster.pot === "number" ? latestRoster.pot : 0;
      potValue.textContent = String(pot);
    }

    if (turnValue) {
      if (!latestRoster || !Array.isArray(latestRoster.players)) {
        turnValue.textContent = "Waiting for players";
      } else if (typeof latestRoster.actingPlayerId === "string") {
        const actor = latestRoster.players.find(
          (entry) =>
            entry &&
            typeof entry === "object" &&
            typeof entry.playerId === "string" &&
            entry.playerId === latestRoster.actingPlayerId
        );
        if (actor && typeof actor.displayName === "string") {
          turnValue.textContent = actor.displayName;
        } else {
          turnValue.textContent = "Seat action";
        }
      } else {
        turnValue.textContent = "No active turn";
      }
    }

    const community = latestRoster && Array.isArray(latestRoster.communityCards)
      ? latestRoster.communityCards
      : [];
    setCardStrip(communityCards, community, 0);

    if (
      latestHandView &&
      Array.isArray(latestHandView.holeCards) &&
      (latestRoster && latestRoster.roomStatus === "in-hand")
    ) {
      setCardStrip(holeCards, latestHandView.holeCards, 0);
    } else if (latestRoster && latestRoster.roomStatus === "in-hand") {
      setCardStrip(holeCards, [], 2);
    } else {
      setCardStrip(holeCards, [], 0);
    }

    const players = latestRoster && Array.isArray(latestRoster.players) ? latestRoster.players : [];
    renderSeatGrid(players);
  };

  const setControlsDisabled = (disabled) => {
    if (startButton instanceof HTMLButtonElement) {
      startButton.disabled = disabled;
    }
    if (dissolveButton instanceof HTMLButtonElement) {
      dissolveButton.disabled = disabled;
    }
    if (leaveButton instanceof HTMLButtonElement) {
      leaveButton.disabled = disabled;
    }
    if (actionAmountInput instanceof HTMLInputElement) {
      actionAmountInput.disabled = disabled;
    }
    for (const button of actionButtons) {
      if (button instanceof HTMLButtonElement) {
        button.disabled = disabled;
      }
    }
    if (blindSmallInput instanceof HTMLInputElement) {
      blindSmallInput.disabled = disabled;
    }
    if (blindBigInput instanceof HTMLInputElement) {
      blindBigInput.disabled = disabled;
    }
    if (blindApplyButton instanceof HTMLButtonElement) {
      blindApplyButton.disabled = disabled;
    }
  };

  const parseAmountInput = () => {
    if (!(actionAmountInput instanceof HTMLInputElement)) {
      return null;
    }
    const raw = actionAmountInput.value.trim();
    if (raw.length === 0) {
      return null;
    }
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      return null;
    }
    return parsed;
  };

  const syncActionControls = () => {
    const disableActionControls = (disabled) => {
      for (const button of actionButtons) {
        if (button instanceof HTMLButtonElement) {
          button.disabled = disabled;
        }
      }
      if (actionAmountInput instanceof HTMLInputElement) {
        actionAmountInput.disabled = disabled;
      }
    };

    if (roomClosed || actionInFlight || !latestRoster) {
      disableActionControls(true);
      if (actionHelp) {
        actionHelp.textContent = roomClosed
          ? "Room is closed."
          : "Waiting for room sync before actions.";
      }
      return;
    }

    const players = Array.isArray(latestRoster.players) ? latestRoster.players : [];
    const self = players.find(
      (entry) =>
        entry &&
        typeof entry === "object" &&
        typeof entry.playerId === "string" &&
        entry.playerId === activePlayerId
    );

    if (!self || latestRoster.roomStatus !== "in-hand") {
      disableActionControls(true);
      if (actionHelp) {
        actionHelp.textContent = "Action bar enables once the hand starts.";
      }
      return;
    }

    const highestBet =
      latestRoster && typeof latestRoster.highestBet === "number" ? latestRoster.highestBet : 0;
    const minimumRaiseAmount =
      latestRoster && typeof latestRoster.minimumRaiseAmount === "number"
        ? latestRoster.minimumRaiseAmount
        : 0;
    const currentBet = typeof self.currentBet === "number" ? self.currentBet : 0;
    const chips = typeof self.chips === "number" ? self.chips : 0;
    const toCall = Math.max(0, highestBet - currentBet);
    const amountInput = parseAmountInput();
    const isActorsTurn =
      typeof latestRoster.actingPlayerId === "string" && latestRoster.actingPlayerId === activePlayerId;
    const canAct =
      isActorsTurn && self.isConnected !== false && self.hasFolded !== true && self.isAllIn !== true;

    const minimumBetTarget = Math.max(minimumRaiseAmount, 1);
    const maximumTarget = currentBet + chips;
    const minimumRaiseTarget = highestBet + minimumRaiseAmount;

    const canBetTarget =
      amountInput !== null &&
      highestBet === 0 &&
      amountInput >= minimumBetTarget &&
      amountInput > currentBet &&
      amountInput <= maximumTarget;
    const canRaiseTarget =
      amountInput !== null &&
      highestBet > 0 &&
      amountInput >= minimumRaiseTarget &&
      amountInput > highestBet &&
      amountInput <= maximumTarget;

    if (foldButton instanceof HTMLButtonElement) {
      foldButton.disabled = !canAct;
    }
    if (checkButton instanceof HTMLButtonElement) {
      checkButton.disabled = !canAct || toCall > 0;
    }
    if (callButton instanceof HTMLButtonElement) {
      callButton.disabled = !canAct || toCall <= 0 || chips <= 0;
    }
    if (betButton instanceof HTMLButtonElement) {
      betButton.disabled = !canAct || !canBetTarget;
    }
    if (raiseButton instanceof HTMLButtonElement) {
      raiseButton.disabled = !canAct || !canRaiseTarget;
    }
    if (allInButton instanceof HTMLButtonElement) {
      allInButton.disabled = !canAct || chips <= 0;
    }
    if (actionAmountInput instanceof HTMLInputElement) {
      actionAmountInput.disabled = !canAct;
    }

    if (actionHelp) {
      if (!canAct) {
        actionHelp.textContent = "Waiting for your turn.";
      } else if (highestBet === 0) {
        actionHelp.textContent =
          "No live bet. Use check/fold/all-in, or enter amount >= " +
          String(minimumBetTarget) +
          " to bet.";
      } else {
        actionHelp.textContent =
          "To call: " +
          String(toCall) +
          ". Raise target must be >= " +
          String(minimumRaiseTarget) +
          ".";
      }
    }
  };

  const applyRosterPayload = (payload) => {
    latestRoster = payload;

    if (payload && typeof payload.playerCount === "number" && playerCountValue) {
      playerCountValue.textContent = String(payload.playerCount);
    }

    if (payload && typeof payload.roomStatus === "string") {
      setStatus(payload.roomStatus);
      if (payload.roomStatus !== "waiting" && startButton instanceof HTMLButtonElement) {
        startButton.disabled = true;
      }
      if (
        payload.roomStatus !== "waiting" &&
        leaveButton instanceof HTMLButtonElement &&
        activeRole !== "host"
      ) {
        leaveButton.disabled = true;
      }
      if (payload.roomStatus === "waiting" && !roomClosed) {
        if (startButton instanceof HTMLButtonElement && activeRole === "host") {
          startButton.disabled = false;
        }
        if (leaveButton instanceof HTMLButtonElement && activeRole !== "host") {
          leaveButton.disabled = false;
        }
      }
    }

    const players = payload && Array.isArray(payload.players) ? payload.players : [];
    renderRoster(players);
    renderTable();
    syncBlindConfigControls();
    syncActionControls();

    const selfEntry = players.find(
      (entry) =>
        entry &&
        typeof entry === "object" &&
        typeof entry.playerId === "string" &&
        entry.playerId === activePlayerId
    );
    if (selfEntry && typeof selfEntry.isHost === "boolean") {
      const nextRole = selfEntry.isHost ? "host" : "player";
      if (nextRole !== activeRole) {
        activeRole = nextRole;
        setRoleLabel();
        applyRoleControls();
        syncBlindConfigControls();
        writeSessionToUrl();
      }
    }
  };

  const refreshHandView = async () => {
    if (!latestRoster || latestRoster.roomStatus !== "in-hand") {
      latestHandView = null;
      renderTable();
      syncActionControls();
      return;
    }

    const response = await fetch(
      apiBaseUrl +
        "/api/rooms/hand-view?roomCode=" +
        encodeURIComponent(roomCode) +
        "&actorPlayerId=" +
        encodeURIComponent(activePlayerId)
    );

    if (!response.ok) {
      latestHandView = null;
      let payload = {};
      try {
        payload = await response.json();
      } catch {
        payload = {};
      }
      throw buildSafeServerError(payload, "Unable to load private hand cards.");
    }

    let payload = {};
    try {
      payload = await response.json();
    } catch {
      payload = {};
    }

    latestHandView = payload;
    renderTable();
    syncActionControls();
  };

  const handleRoomClosed = (payload) => {
    roomClosed = true;
    latestHandView = null;
    applyRosterPayload(payload);
    setStatus("dissolved");
    setEventMessage("Room dissolved by host.");
    setControlsDisabled(true);
    if (stream) {
      stream.close();
      stream = null;
    }
  };

  const reconnectSession = async () => {
    const requestBody = {
      reconnectToken,
      roomCode,
      ...(activeDisplayName ? { displayName: activeDisplayName } : {})
    };
    const response = await fetch(apiBaseUrl + "/api/rooms/reconnect", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(requestBody)
    });

    let payload = {};
    try {
      payload = await response.json();
    } catch {
      payload = {};
    }

    if (!response.ok) {
      const fallbackMessage = "Unable to reconnect this player session.";
      throw buildSafeServerError(payload, fallbackMessage);
    }

    const nextRoomCode = payload && typeof payload.roomCode === "string" ? payload.roomCode : roomCode;
    const nextPlayerId =
      payload && typeof payload.reconnectedPlayerId === "string" ? payload.reconnectedPlayerId : "";
    const nextDisplayName =
      payload && typeof payload.reconnectedDisplayName === "string"
        ? payload.reconnectedDisplayName
        : activeDisplayName;
    const nextReconnectToken =
      payload && typeof payload.reconnectToken === "string" ? payload.reconnectToken : reconnectToken;
    const nextRole = payload && payload.role === "host" ? "host" : "player";

    if (!nextRoomCode || !nextPlayerId || !nextReconnectToken) {
      throw new Error("Reconnect response missing session fields.");
    }

    roomCode = nextRoomCode;
    activePlayerId = nextPlayerId;
    activeDisplayName = nextDisplayName;
    reconnectToken = nextReconnectToken;
    activeRole = nextRole;

    if (roomCodeValue) {
      roomCodeValue.textContent = roomCode;
    }
    if (playerValue) {
      playerValue.textContent = activeDisplayName || "Unknown";
    }
    setRoleLabel();
    applyRoleControls();
    writeSessionToUrl();

    applyRosterPayload(payload);
    return payload;
  };

  const openStream = () => {
    if (stream) {
      stream.close();
      stream = null;
    }

    stream = new EventSource(
      apiBaseUrl +
        "/api/rooms/stream?roomCode=" +
        encodeURIComponent(roomCode) +
        "&actorPlayerId=" +
        encodeURIComponent(activePlayerId)
    );

    stream.addEventListener("roster", (event) => {
      try {
        const payload = JSON.parse(event.data);

        applyRosterPayload(payload);
        if (payload && payload.roomStatus === "in-hand") {
          refreshHandView().catch((error) => {
            const message =
              error instanceof Error ? error.message : "Unable to refresh private cards.";
            showError(message, {
              category: "game",
              code: readErrorCode(error)
            });
          });
        } else {
          latestHandView = null;
          renderTable();
          syncActionControls();
        }

        const changedName =
          payload && typeof payload.changedDisplayName === "string" ? payload.changedDisplayName : "";
        const eventType = payload && typeof payload.eventType === "string" ? payload.eventType : "sync";

        if (eventType === "join" && changedName) {
          setEventMessage(changedName + " joined the room.");
        } else if (eventType === "leave" && changedName) {
          setEventMessage(changedName + " left the room.");
        } else if (eventType === "disconnect" && changedName) {
          setEventMessage(changedName + " disconnected (auto-fold/sit-out applied).");
        } else if (eventType === "reconnect" && changedName) {
          setEventMessage(changedName + " reconnected.");
        } else if (eventType === "start") {
          setEventMessage("Game started by host.");
        } else if (eventType === "action" && changedName) {
          setEventMessage(changedName + " acted.");
        } else {
          setEventMessage("Roster synchronized.");
        }

        clearError();
      } catch {
        showError("Received invalid roster payload from server.", {
          category: "transport",
          code: "STREAM_PAYLOAD_INVALID"
        });
      }
    });

    stream.addEventListener("room_closed", (event) => {
      try {
        const payload = JSON.parse(event.data);
        handleRoomClosed(payload);
      } catch {
        showError("Received invalid room-close payload from server.", {
          category: "transport",
          code: "STREAM_PAYLOAD_INVALID"
        });
      }
    });

    stream.addEventListener("error", () => {
      if (!roomClosed) {
        const safeTransportMessage =
          SAFE_ERROR_MESSAGE_BY_CODE.STREAM_INTERRUPTED ??
          "Realtime connection interrupted. Waiting for reconnection...";
        showError(safeTransportMessage, {
          category: "transport",
          code: "STREAM_INTERRUPTED"
        });
      }
    });
  };

  const performAction = async (actionType, requireAmount) => {
    if (roomClosed || !latestRoster) {
      return;
    }

    const requestBody = {
      roomCode,
      actorPlayerId: activePlayerId,
      actionType
    };

    if (requireAmount) {
      const parsedAmount = parseAmountInput();
      if (parsedAmount === null) {
        showError("Enter a valid numeric target amount first.");
        syncActionControls();
        return;
      }
      requestBody.amount = parsedAmount;
    }

    actionInFlight = true;
    clearError();
    syncActionControls();

    try {
      const response = await fetch(apiBaseUrl + "/api/rooms/action", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(requestBody)
      });

      let payload = {};
      try {
        payload = await response.json();
      } catch {
        payload = {};
      }

      if (!response.ok) {
        const fallbackMessage = "Unable to perform action.";
        throw buildSafeServerError(payload, fallbackMessage);
      }

      applyRosterPayload(payload);
      await refreshHandView();
      setEventMessage("Action sent: " + actionType + ".");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unexpected action error.";
      showError(message, {
        category: "game",
        code: readErrorCode(error)
      });
    } finally {
      actionInFlight = false;
      syncActionControls();
    }
  };

  const applyBlindConfig = async () => {
    if (roomClosed || activeRole !== "host") {
      return;
    }

    if (!latestRoster || latestRoster.roomStatus !== "waiting") {
      showError("Blind values can only be changed before the hand starts.", {
        category: "game",
        code: "ROOM_NOT_WAITING"
      });
      syncBlindConfigControls();
      return;
    }

    const smallBlind = parseBlindInput(blindSmallInput);
    const bigBlind = parseBlindInput(blindBigInput);

    if (smallBlind === null || bigBlind === null) {
      showError("Blind values must be positive integers.", {
        category: "game",
        code: "BLIND_VALUE_INVALID"
      });
      syncBlindConfigControls();
      return;
    }

    if (smallBlind > bigBlind) {
      showError("Small blind must be less than or equal to big blind.", {
        category: "game",
        code: "BLIND_VALUE_INVALID"
      });
      syncBlindConfigControls();
      return;
    }

    blindConfigInFlight = true;
    clearError();
    syncBlindConfigControls();

    try {
      const response = await fetch(apiBaseUrl + "/api/rooms/blinds", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          roomCode,
          actorPlayerId: activePlayerId,
          smallBlind,
          bigBlind
        })
      });

      let payload = {};
      try {
        payload = await response.json();
      } catch {
        payload = {};
      }

      if (!response.ok) {
        const fallbackMessage = "Unable to update blind values.";
        throw buildSafeServerError(payload, fallbackMessage);
      }

      applyRosterPayload(payload);
      blindInputsDirty = false;
      setEventMessage("Blind values updated.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unexpected blind-config error.";
      showError(message, {
        category: "game",
        code: readErrorCode(error)
      });
    } finally {
      blindConfigInFlight = false;
      syncBlindConfigControls();
    }
  };

  if (!/^\\d{6}$/.test(roomCode)) {
    showError("Room key is missing or invalid.", {
      category: "transport",
      code: "ROOM_CODE_INVALID"
    });
    setControlsDisabled(true);
    return;
  }

  if (!reconnectToken) {
    showError("Reconnect token is missing.", {
      category: "transport",
      code: "RECONNECT_TOKEN_INVALID"
    });
    setControlsDisabled(true);
    return;
  }

  if (roomCodeValue) {
    roomCodeValue.textContent = roomCode;
  }
  if (playerValue) {
    playerValue.textContent = activeDisplayName || "Unknown";
  }
  setRoleLabel();
  applyRoleControls();
  setStatus("waiting");
  renderTable();
  syncBlindConfigControls();
  syncActionControls();

  if (actionAmountInput instanceof HTMLInputElement) {
    actionAmountInput.addEventListener("input", () => {
      syncActionControls();
    });
  }

  if (blindSmallInput instanceof HTMLInputElement) {
    blindSmallInput.addEventListener("input", () => {
      blindInputsDirty = true;
      syncBlindConfigControls();
    });
  }

  if (blindBigInput instanceof HTMLInputElement) {
    blindBigInput.addEventListener("input", () => {
      blindInputsDirty = true;
      syncBlindConfigControls();
    });
  }

  if (blindApplyButton instanceof HTMLButtonElement) {
    blindApplyButton.addEventListener("click", async () => {
      await applyBlindConfig();
    });
  }

  if (foldButton instanceof HTMLButtonElement) {
    foldButton.addEventListener("click", async () => {
      await performAction("fold", false);
    });
  }
  if (checkButton instanceof HTMLButtonElement) {
    checkButton.addEventListener("click", async () => {
      await performAction("check", false);
    });
  }
  if (callButton instanceof HTMLButtonElement) {
    callButton.addEventListener("click", async () => {
      await performAction("call", false);
    });
  }
  if (betButton instanceof HTMLButtonElement) {
    betButton.addEventListener("click", async () => {
      await performAction("bet", true);
    });
  }
  if (raiseButton instanceof HTMLButtonElement) {
    raiseButton.addEventListener("click", async () => {
      await performAction("raise", true);
    });
  }
  if (allInButton instanceof HTMLButtonElement) {
    allInButton.addEventListener("click", async () => {
      await performAction("all-in", false);
    });
  }

  if (leaveButton instanceof HTMLButtonElement) {
    leaveButton.addEventListener("click", async () => {
      if (roomClosed) {
        return;
      }
      clearError();
      leaveButton.disabled = true;
      leaveButton.textContent = "Leaving...";

      try {
        const response = await fetch(apiBaseUrl + "/api/rooms/leave", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ roomCode, playerId: activePlayerId })
        });

        let payload = {};
        try {
          payload = await response.json();
        } catch {
          payload = {};
        }

        if (!response.ok) {
          const fallbackMessage = "Unable to leave room.";
          throw buildSafeServerError(payload, fallbackMessage);
        }

        applyRosterPayload(payload);
        latestHandView = null;
        setEventMessage("You left the room.");
        roomClosed = true;

        if (stream) {
          stream.close();
          stream = null;
        }

        setControlsDisabled(true);
        leaveButton.textContent = "Left room";
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unexpected leave-room error.";
        showError(message, {
          category: "game",
          code: readErrorCode(error)
        });
        leaveButton.disabled = false;
        leaveButton.textContent = "Leave room";
      }
    });
  }

  if (startButton instanceof HTMLButtonElement) {
    startButton.addEventListener("click", async () => {
      if (roomClosed) {
        return;
      }

      clearError();
      startButton.disabled = true;
      startButton.textContent = "Starting...";

      try {
        const response = await fetch(apiBaseUrl + "/api/rooms/start", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ roomCode, actorPlayerId: activePlayerId })
        });

        let payload = {};
        try {
          payload = await response.json();
        } catch {
          payload = {};
        }

        if (!response.ok) {
          const fallbackMessage = "Unable to start game.";
          throw buildSafeServerError(payload, fallbackMessage);
        }

        applyRosterPayload(payload);
        await refreshHandView();
        setEventMessage("Game started by host.");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unexpected start-game error.";
        showError(message, {
          category: "game",
          code: readErrorCode(error)
        });
      } finally {
        startButton.textContent = "Start game";
        if (!roomClosed && statusValue && statusValue.textContent === "waiting") {
          startButton.disabled = false;
        }
      }
    });
  }

  if (dissolveButton instanceof HTMLButtonElement) {
    dissolveButton.addEventListener("click", async () => {
      if (roomClosed) {
        return;
      }

      clearError();
      setControlsDisabled(true);
      dissolveButton.textContent = "Dissolving...";

      try {
        const response = await fetch(apiBaseUrl + "/api/rooms/dissolve", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ roomCode, actorPlayerId: activePlayerId })
        });

        let payload = {};
        try {
          payload = await response.json();
        } catch {
          payload = {};
        }

        if (!response.ok) {
          const fallbackMessage = "Unable to dissolve room.";
          throw buildSafeServerError(payload, fallbackMessage);
        }

        handleRoomClosed(payload);
        window.setTimeout(() => {
          window.location.assign("/");
        }, 200);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unexpected dissolve-room error.";
        showError(message, {
          category: "game",
          code: readErrorCode(error)
        });
        if (!roomClosed) {
          setControlsDisabled(false);
          dissolveButton.textContent = "Dissolve room";
        }
      }
    });
  }

  const initialize = async () => {
    clearError();
    setEventMessage("Reconnecting session...");
    setControlsDisabled(true);

    try {
      const reconnectPayload = await reconnectSession();
      if (reconnectPayload && reconnectPayload.roomStatus === "in-hand") {
        await refreshHandView();
      } else {
        latestHandView = null;
        renderTable();
      }

      if (reconnectPayload && reconnectPayload.changedConnectionState === true) {
        setEventMessage("Reconnected to existing player seat.");
      } else {
        setEventMessage("Session synchronized.");
      }

      if (!roomClosed) {
        setControlsDisabled(false);
      }
      openStream();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unexpected reconnect error.";
      showError(message, {
        category: "transport",
        code: readErrorCode(error)
      });
      setEventMessage("Reconnect failed.");
      setControlsDisabled(true);
    }
  };

  initialize();
})();
</script>`;

  return htmlLayout({
    title: "Room Waiting Area",
    route: "room",
    subtitle: "Live synchronized room with in-hand table cards and one-handed action controls.",
    body: `
      <section class="result-card" data-testid="room-live-card">
        <h2>Room status</h2>
        <div class="result-row"><span>Room key</span> <code data-testid="room-code-value">------</code></div>
        <div class="result-row"><span>You are</span> <strong data-testid="room-player-value">-</strong></div>
        <div class="result-row"><span>Role</span> <strong data-testid="room-role-value">-</strong></div>
        <div class="result-row"><span>Room state</span> <strong data-testid="room-status-value">waiting</strong></div>
        <div class="result-row"><span>Players connected</span> <strong data-testid="room-player-count">-</strong></div>
        <div class="result-row"><span>Last event</span> <strong data-testid="room-last-event">Waiting for sync...</strong></div>
        <ul class="roster-list" data-testid="room-live-roster"></ul>
      </section>

      <section class="result-card" data-testid="host-diagnostics-card">
        <h2>Host diagnostics</h2>
        <p class="tip" data-testid="host-diagnostics-empty">No runtime errors captured for this host session.</p>
        <ul class="roster-list" data-testid="host-diagnostics-list"></ul>
      </section>

      <section class="result-card" data-testid="blind-config-card">
        <h2>Blind setup</h2>
        <div class="result-row"><span>Current blinds</span> <strong data-testid="blind-current-value">SB 10 / BB 20</strong></div>
        <div class="action-row">
          <input
            type="number"
            min="1"
            inputmode="numeric"
            placeholder="Small blind"
            data-testid="blind-small-input"
          />
          <input
            type="number"
            min="1"
            inputmode="numeric"
            placeholder="Big blind"
            data-testid="blind-big-input"
          />
        </div>
        <button class="ghost" type="button" data-testid="blind-apply-submit">Apply blind values</button>
        <p class="tip" data-testid="blind-config-help">Host-only setup: set positive integer blinds where small blind &lt;= big blind.</p>
      </section>

      <section class="table-card" data-testid="inhand-table-card">
        <h2>
          Table
          <span class="street-pill" data-testid="table-street-value">LOBBY</span>
        </h2>
        <div class="table-row"><span>Pot</span> <strong data-testid="table-pot-value">0</strong></div>
        <div class="table-row"><span>Acting player</span> <strong data-testid="table-turn-value">Waiting for players</strong></div>
        <div class="table-row"><span>Community cards</span></div>
        <div class="card-strip" data-testid="table-community-cards"></div>
        <div class="table-row"><span>Your hole cards</span></div>
        <div class="card-strip" data-testid="table-hole-cards"></div>
        <div class="seat-grid" data-testid="table-seat-grid"></div>
      </section>

      <section class="action-card" data-testid="action-bar-card">
        <h2>Action bar</h2>
        <p class="action-help" data-testid="action-bar-help">Action bar enables once the hand starts.</p>
        <div class="action-row">
          <input
            type="number"
            min="1"
            inputmode="numeric"
            placeholder="Bet/Raise target amount"
            data-testid="action-amount-input"
          />
        </div>
        <div class="action-grid">
          <button class="action-btn" type="button" data-testid="action-fold">Fold</button>
          <button class="action-btn" type="button" data-testid="action-check">Check</button>
          <button class="action-btn action-btn--primary" type="button" data-testid="action-call">Call</button>
          <button class="action-btn" type="button" data-testid="action-bet">Bet</button>
          <button class="action-btn" type="button" data-testid="action-raise">Raise</button>
          <button class="action-btn action-btn--primary" type="button" data-testid="action-all-in">All-in</button>
        </div>
      </section>

      <button class="ghost" type="button" data-testid="start-game-submit">Start game</button>
      <button class="ghost" type="button" data-testid="dissolve-room-submit">Dissolve room</button>
      <button class="ghost" type="button" data-testid="leave-room-submit">Leave room</button>
      <p class="inline-error" data-testid="room-live-error" hidden></p>
      <a class="alt-link" href="/" data-testid="back-lobby-link">← Back to lobby</a>
    `,
    script
  });
}

function notFoundPage(): string {
  return htmlLayout({
    title: "Page Not Found",
    route: "lobby",
    subtitle: "This route is not part of the lobby shell.",
    body: `
      <a class="button-link" href="/" data-testid="go-lobby">Go to lobby</a>
    `
  });
}

const server = createServer((req, res) => {
  if (!req.url) {
    res.statusCode = 400;
    res.end("bad request");
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host ?? `${host}:${port}`}`);

  if (url.pathname === "/healthz") {
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        status: "ok",
        configuredApiBaseUrl,
        backendPort: resolvedBackendPort
      })
    );
    return;
  }

  if (req.method && req.method !== "GET") {
    res.statusCode = 405;
    res.end("method not allowed");
    return;
  }

  let page = "";
  let statusCode = 200;

  switch (url.pathname) {
    case "/":
      page = lobbyPage();
      break;
    case "/create-room":
      page = createRoomPage();
      break;
    case "/join-room":
      page = joinRoomPage();
      break;
    case "/room":
      page = roomPage();
      break;
    default:
      statusCode = 404;
      page = notFoundPage();
      break;
  }

  res.statusCode = statusCode;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(page);
});

server.listen(port, host, () => {
  const accessibleHosts = getAccessibleHosts(host);
  console.log(`frontend preview server listening on http://${host}:${port}`);
  for (const reachableHost of accessibleHosts) {
    console.log(`frontend reachable at http://${reachableHost}:${port}`);
  }
});
