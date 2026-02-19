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
  return htmlLayout({
    title: "Create Room",
    route: "create-room",
    subtitle: "Host entry shell. Six-digit key generation is implemented in the next feature.",
    body: `
      <form aria-label="Create room form" data-testid="create-room-form">
        <label>
          Host display name
          <input type="text" placeholder="e.g. Alex" maxlength="24" />
        </label>
        <button type="button">Create room key</button>
      </form>
      <a class="alt-link" href="/" data-testid="back-lobby-link">← Back to lobby</a>
    `
  });
}

function joinRoomPage(): string {
  return htmlLayout({
    title: "Join Room",
    route: "join-room",
    subtitle: "Player join shell with room-key input path.",
    body: `
      <form aria-label="Join room form" data-testid="join-room-form">
        <label>
          Player display name
          <input type="text" placeholder="e.g. Mia" maxlength="24" />
        </label>
        <label>
          Six-digit room key
          <input type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="123456" />
        </label>
        <button type="button">Join room</button>
      </form>
      <a class="alt-link" href="/" data-testid="back-lobby-link">← Back to lobby</a>
    `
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
