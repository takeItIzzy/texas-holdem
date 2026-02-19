import { createServer } from "node:http";

const host = process.env.HOST ?? "0.0.0.0";
const port = Number(process.env.PORT ?? 5173);
const apiBaseUrl = process.env.API_BASE_URL ?? "http://127.0.0.1:4174";

type RouteKey = "lobby" | "create-room" | "join-room";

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
          <p class="tip">Backend target: ${apiBaseUrl}</p>
        </header>
        <section class="content">
          ${opts.body}
        </section>
      </section>
    </main>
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
  const apiBaseUrl = ${JSON.stringify(apiBaseUrl)};
  const form = document.querySelector('[data-testid="create-room-form"]');
  if (!form) {
    return;
  }

  const nameInput = document.querySelector('[data-testid="host-display-name"]');
  const submitButton = document.querySelector('[data-testid="create-room-submit"]');
  const errorBox = document.querySelector('[data-testid="create-room-error"]');
  const resultCard = document.querySelector('[data-testid="create-room-result"]');
  const roomCodeValue = document.querySelector('[data-testid="room-code-value"]');
  const hostNameValue = document.querySelector('[data-testid="host-name-value"]');
  const hostRoleValue = document.querySelector('[data-testid="host-role-value"]');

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

  const clearMessages = () => {
    if (errorBox) {
      errorBox.hidden = true;
      errorBox.textContent = "";
    }
    if (resultCard) {
      resultCard.hidden = true;
    }
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearMessages();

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

      if (roomCodeValue) {
        roomCodeValue.textContent =
          payload && typeof payload.roomCode === "string" ? payload.roomCode : "------";
      }
      if (hostNameValue) {
        hostNameValue.textContent =
          payload && typeof payload.hostDisplayName === "string"
            ? payload.hostDisplayName
            : displayName;
      }
      if (hostRoleValue) {
        hostRoleValue.textContent =
          payload && payload.role === "host"
            ? "Host (room owner: start game / dissolve room)"
            : "Host";
      }
      if (resultCard) {
        resultCard.hidden = false;
      }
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
    subtitle: "Host enters a name, backend allocates room state, and returns a six-digit key.",
    body: `
      <form aria-label="Create room form" data-testid="create-room-form">
        <label>
          Host display name
          <input type="text" placeholder="e.g. Alex" maxlength="24" data-testid="host-display-name" />
        </label>
        <button type="submit" data-testid="create-room-submit">Create room key</button>
      </form>
      <p class="inline-error" data-testid="create-room-error" hidden></p>
      <section class="result-card" data-testid="create-room-result" hidden>
        <h2>Room created</h2>
        <div class="result-row"><span>Room key</span> <code data-testid="room-code-value">------</code></div>
        <div class="result-row"><span>Host</span> <strong data-testid="host-name-value">-</strong></div>
        <div class="result-row"><span>Role</span> <strong data-testid="host-role-value">-</strong></div>
      </section>
      <a class="alt-link" href="/" data-testid="back-lobby-link">← Back to lobby</a>
    `,
    script
  });
}

function joinRoomPage(): string {
  const script = `<script>
(() => {
  const apiBaseUrl = ${JSON.stringify(apiBaseUrl)};
  const form = document.querySelector('[data-testid="join-room-form"]');
  if (!form) {
    return;
  }

  const nameInput = document.querySelector('[data-testid="join-player-name"]');
  const roomCodeInput = document.querySelector('[data-testid="join-room-code"]');
  const submitButton = document.querySelector('[data-testid="join-room-submit"]');
  const errorBox = document.querySelector('[data-testid="join-room-error"]');
  const waitingCard = document.querySelector('[data-testid="join-room-waiting"]');
  const waitingCode = document.querySelector('[data-testid="waiting-room-code"]');
  const waitingPlayer = document.querySelector('[data-testid="waiting-player-name"]');
  const waitingCount = document.querySelector('[data-testid="waiting-player-count"]');
  const waitingRoster = document.querySelector('[data-testid="waiting-roster"]');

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

  const clearMessages = () => {
    if (errorBox) {
      errorBox.hidden = true;
      errorBox.textContent = "";
    }
    if (waitingCard) {
      waitingCard.hidden = true;
    }
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearMessages();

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

      if (waitingCode) {
        waitingCode.textContent =
          payload && typeof payload.roomCode === "string" ? payload.roomCode : roomCode;
      }
      if (waitingPlayer) {
        waitingPlayer.textContent =
          payload && typeof payload.joinedDisplayName === "string"
            ? payload.joinedDisplayName
            : displayName;
      }
      if (waitingCount) {
        waitingCount.textContent =
          payload && typeof payload.playerCount === "number" ? String(payload.playerCount) : "?";
      }
      if (waitingRoster instanceof HTMLElement) {
        waitingRoster.innerHTML = "";
        const players =
          payload &&
          typeof payload === "object" &&
          Array.isArray(payload.players) &&
          payload.players.length > 0
            ? payload.players
            : [];

        for (const entry of players) {
          if (!entry || typeof entry !== "object") {
            continue;
          }
          const name =
            "displayName" in entry && typeof entry.displayName === "string"
              ? entry.displayName
              : "Unknown";
          const seat =
            "seatIndex" in entry && typeof entry.seatIndex === "number"
              ? "Seat " + String(entry.seatIndex + 1)
              : "Seat ?";
          const hostSuffix =
            "isHost" in entry && entry.isHost === true ? " (host)" : "";
          const listItem = document.createElement("li");
          listItem.textContent = seat + ": " + name + hostSuffix;
          waitingRoster.appendChild(listItem);
        }
      }

      if (waitingCard) {
        waitingCard.hidden = false;
      }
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
    subtitle: "Enter a valid room key, recover from errors, and move into waiting area on success.",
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
      <section class="result-card" data-testid="join-room-waiting" hidden>
        <h2>Waiting area</h2>
        <div class="result-row"><span>Room key</span> <code data-testid="waiting-room-code">------</code></div>
        <div class="result-row"><span>You joined as</span> <strong data-testid="waiting-player-name">-</strong></div>
        <div class="result-row"><span>Players seated</span> <strong data-testid="waiting-player-count">-</strong></div>
        <ul class="roster-list" data-testid="waiting-roster"></ul>
      </section>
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
    res.end(JSON.stringify({ status: "ok", apiBaseUrl }));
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
  console.log(`frontend preview server listening on http://${host}:${port}`);
});
