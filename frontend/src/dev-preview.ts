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
    if (!displayName) {
      showError("Please enter a host display name.");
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
  const errorBox = document.querySelector('[data-testid="room-live-error"]');
  const startButton = document.querySelector('[data-testid="start-game-submit"]');
  const dissolveButton = document.querySelector('[data-testid="dissolve-room-submit"]');
  const leaveButton = document.querySelector('[data-testid="leave-room-submit"]');

  let stream = null;
  let roomClosed = false;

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
  };

  const applyRosterPayload = (payload) => {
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
        writeSessionToUrl();
      }
    }
  };

  const handleRoomClosed = (payload) => {
    roomClosed = true;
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
      const message =
        payload && typeof payload.error === "string" ? payload.error : fallbackMessage;
      throw new Error(message);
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

  const syncPrivateHandContext = async (payload) => {
    if (!payload || payload.roomStatus !== "in-hand") {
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
      throw new Error("Unable to synchronize private hand state after reconnect.");
    }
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
        } else {
          setEventMessage("Roster synchronized.");
        }

        clearError();
      } catch {
        showError("Received invalid roster payload from server.");
      }
    });

    stream.addEventListener("room_closed", (event) => {
      try {
        const payload = JSON.parse(event.data);
        handleRoomClosed(payload);
      } catch {
        showError("Received invalid room-close payload from server.");
      }
    });

    stream.addEventListener("error", () => {
      if (!roomClosed) {
        showError("Realtime connection interrupted. Waiting for reconnection...");
      }
    });
  };

  if (!/^\\d{6}$/.test(roomCode)) {
    showError("Room key is missing or invalid.");
    setControlsDisabled(true);
    return;
  }

  if (!reconnectToken) {
    showError("Reconnect token is missing.");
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
          const message =
            payload && typeof payload.error === "string" ? payload.error : fallbackMessage;
          throw new Error(message);
        }

        applyRosterPayload(payload);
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
        showError(message);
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
          const message =
            payload && typeof payload.error === "string" ? payload.error : fallbackMessage;
          throw new Error(message);
        }

        applyRosterPayload(payload);
        setEventMessage("Game started by host.");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unexpected start-game error.";
        showError(message);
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
          const message =
            payload && typeof payload.error === "string" ? payload.error : fallbackMessage;
          throw new Error(message);
        }

        handleRoomClosed(payload);
        window.setTimeout(() => {
          window.location.assign("/");
        }, 200);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unexpected dissolve-room error.";
        showError(message);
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
      await syncPrivateHandContext(reconnectPayload);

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
      showError(message);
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
    subtitle: "Live synchronized roster for host and players.",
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
