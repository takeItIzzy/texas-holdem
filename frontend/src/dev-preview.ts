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
  : "自动使用当前主机，端口 " + String(resolvedBackendPort);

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
.restart-modal {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  z-index: 11000;
  background:
    radial-gradient(circle at 30% 20%, rgba(246, 218, 154, 0.24) 0%, rgba(18, 10, 6, 0.9) 72%),
    linear-gradient(170deg, rgba(15, 9, 6, 0.44) 0%, rgba(15, 9, 6, 0.86) 100%);
}
.restart-modal[hidden] {
  display: none;
}
.restart-modal__card {
  width: min(100%, 27rem);
  border: 1px solid #8a6745;
  border-radius: 1rem;
  padding: 0.95rem;
  background:
    linear-gradient(180deg, #f4e3ca 0%, #e8ccab 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.62),
    inset 0 -7px 14px rgba(99, 63, 35, 0.14),
    0 16px 34px rgba(0, 0, 0, 0.42);
  color: #3f2919;
}
.restart-modal__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  padding: 0.2rem 0.56rem;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  background: linear-gradient(180deg, #f4d58f 0%, #dca34d 100%);
  color: #5e3613;
  border: 1px solid rgba(121, 72, 28, 0.38);
  box-shadow:
    inset 0 1px 0 rgba(255, 246, 217, 0.76),
    0 1px 0 rgba(108, 70, 36, 0.2);
}
.restart-modal__title {
  margin: 0.55rem 0 0.25rem;
  font-size: 1.12rem;
  color: #3d2616;
}
.restart-modal__copy {
  margin: 0;
  color: #5e4330;
  font-size: 0.9rem;
  line-height: 1.42;
}
.restart-modal__meter {
  margin-top: 0.72rem;
  border: 1px solid rgba(129, 90, 54, 0.38);
  border-radius: 0.72rem;
  background: rgba(255, 248, 234, 0.56);
  padding: 0.52rem 0.58rem;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.74);
  font-size: 0.84rem;
  color: #573a27;
}
.restart-modal__actions {
  margin-top: 0.78rem;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}
.restart-modal__btn {
  border: 1px solid #8f6f4d;
  border-radius: 0.72rem;
  background: linear-gradient(180deg, #fdf5e7 0%, #e7cfaf 100%);
  color: #4a3020;
  font-size: 0.88rem;
  font-weight: 700;
  padding: 0.6rem 0.52rem;
  box-shadow: 0 2px 0 rgba(112, 73, 38, 0.24);
}
.restart-modal__btn--primary {
  background: linear-gradient(180deg, #dc6f34 0%, #aa4a19 100%);
  border-color: #7a2f0d;
  color: #fff7ee;
}
.restart-modal__btn[disabled] {
  opacity: 0.6;
}
.winner-celebration {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  opacity: 0;
  z-index: 12000;
  background:
    radial-gradient(circle at center, rgba(255, 233, 176, 0.26) 0%, rgba(13, 7, 4, 0.74) 72%),
    linear-gradient(160deg, rgba(17, 10, 6, 0.34) 0%, rgba(17, 10, 6, 0.78) 100%);
  transition: opacity 220ms ease;
}
.winner-celebration--visible {
  opacity: 1;
}
.winner-celebration__fireworks {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}
.winner-celebration__fireworks-canvas {
  width: 100%;
  height: 100%;
  display: block;
  filter:
    saturate(1.16)
    brightness(1.08)
    drop-shadow(0 0 10px rgba(255, 222, 142, 0.28));
}
.winner-celebration__crown {
  position: absolute;
  left: 50%;
  top: 50%;
  width: min(80vw, 25rem);
  display: flex;
  flex-direction: column;
  align-items: center;
  transform: translate(-50%, -50%);
  filter:
    drop-shadow(0 16px 30px rgba(0, 0, 0, 0.58))
    drop-shadow(0 0 18px rgba(255, 208, 107, 0.46));
  animation: winner-crown-float 1.55s ease-in-out infinite;
}
.winner-crown__title {
  margin-bottom: 0.34rem;
  font-size: clamp(0.98rem, 3.1vw, 1.26rem);
  font-weight: 800;
  letter-spacing: 0.14em;
  color: #ffe8b0;
  text-shadow:
    0 2px 0 rgba(73, 43, 13, 0.88),
    0 0 14px rgba(255, 224, 141, 0.74);
}
.winner-crown__graphic {
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
}
.winner-crown__svg {
  width: 100%;
  height: 100%;
  display: block;
}
.winner-crown__name-plate {
  position: absolute;
  left: 50%;
  bottom: 27%;
  transform: translateX(-50%);
  width: min(56%, 12.6rem);
  min-height: clamp(1.7rem, 5vw, 2.2rem);
  border-radius: 0.62rem;
  border: 1px solid rgba(124, 71, 22, 0.6);
  background:
    linear-gradient(180deg, #fce1a4 0%, #e9ba63 42%, #bc7a29 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 248, 230, 0.8),
    inset 0 -2px 0 rgba(96, 58, 23, 0.4),
    0 6px 12px rgba(10, 6, 3, 0.34);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.22rem 0.48rem;
}
.winner-crown__name {
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: clamp(0.84rem, 2.6vw, 1rem);
  font-weight: 800;
  letter-spacing: 0.04em;
  color: #5a340c;
  text-shadow:
    0 1px 0 rgba(255, 240, 206, 0.84),
    0 0 6px rgba(114, 67, 22, 0.2);
}
@keyframes winner-crown-float {
  0%,
  100% {
    transform: translate(-50%, -50%);
  }
  50% {
    transform: translate(-50%, calc(-50% - 0.22rem));
  }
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
  position: relative;
  margin-top: 0.75rem;
  border: 1px solid #78532f;
  border-radius: 1rem;
  background:
    radial-gradient(circle at 50% 34%, rgba(44, 128, 83, 0.95) 0%, rgba(17, 69, 45, 0.98) 66%),
    linear-gradient(180deg, #1d5f40 0%, #133927 100%);
  color: #ecfff6;
  padding: 0.82rem;
  box-shadow:
    inset 0 0 0 2px rgba(222, 196, 150, 0.2),
    inset 0 22px 34px rgba(255, 255, 255, 0.07),
    inset 0 -24px 30px rgba(0, 0, 0, 0.24),
    0 12px 26px rgba(13, 8, 5, 0.38);
  overflow: hidden;
}
@keyframes table-card-turn-pulse {
  0%,
  100% {
    box-shadow:
      inset 0 0 0 2px rgba(222, 196, 150, 0.2),
      inset 0 22px 34px rgba(255, 255, 255, 0.07),
      inset 0 -24px 30px rgba(0, 0, 0, 0.24),
      0 12px 26px rgba(13, 8, 5, 0.38),
      0 0 0 1px rgba(251, 227, 158, 0.6),
      0 0 20px rgba(251, 227, 158, 0.32);
  }
  50% {
    box-shadow:
      inset 0 0 0 2px rgba(222, 196, 150, 0.2),
      inset 0 22px 34px rgba(255, 255, 255, 0.07),
      inset 0 -24px 30px rgba(0, 0, 0, 0.24),
      0 12px 26px rgba(13, 8, 5, 0.38),
      0 0 0 2px rgba(255, 237, 191, 0.94),
      0 0 30px rgba(255, 237, 191, 0.55);
  }
}
.table-card--active-turn {
  border-color: #f8d88c;
  animation: table-card-turn-pulse 1.1s ease-in-out infinite;
}
.table-card::before {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    repeating-linear-gradient(
      125deg,
      rgba(255, 255, 255, 0.06) 0 2px,
      rgba(0, 0, 0, 0) 2px 5px
    );
  opacity: 0.16;
}
.table-card > * {
  position: relative;
  z-index: 1;
}
.table-card h2 {
  margin: 0 0 0.55rem;
  font-size: 1rem;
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
  color: #dcf8e9;
}
.table-row--pot {
  align-items: flex-end;
}
.table-pot-visual {
  display: inline-flex;
  align-items: flex-end;
  gap: 0.46rem;
}
.table-pot-visual > strong {
  font-size: 1rem;
  letter-spacing: 0.03em;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.36);
}
.chip-stack-shell {
  display: inline-flex;
  align-items: flex-end;
  gap: 0.26rem;
  min-height: 2.34rem;
}
.chip-stack-shell--pot {
  min-width: 4.2rem;
  justify-content: flex-end;
}
.chip-stack-shell--compact {
  min-height: 1.7rem;
}
.chip-pile {
  --chip-size: 1.12rem;
  --chip-thickness: 0.32rem;
  --chip-step: 0.22rem;
  --chip-top-light: #e3e3e3;
  --chip-top: #c7c7c7;
  --chip-edge: #7d7d7d;
  --chip-ring: rgba(255, 255, 255, 0.68);
  --chip-stripe: rgba(250, 250, 250, 0.92);
  position: relative;
  width: var(--chip-size);
  height: calc(var(--chip-thickness) + ((var(--chip-visible-count, 1) - 1) * var(--chip-step)) + 0.85rem);
  animation: chip-stack-rise 380ms ease-out both;
  animation-delay: var(--pile-delay-ms, 0ms);
  will-change: opacity, transform;
}
.chip-pile--no-rise {
  animation: none;
  will-change: auto;
}
.chip-stack-shell--compact .chip-pile {
  --chip-size: 0.94rem;
  --chip-thickness: 0.28rem;
  --chip-step: 0.18rem;
}
.chip-pile__chip {
  position: absolute;
  left: 50%;
  bottom: calc(var(--chip-index, 0) * var(--chip-step));
  transform: translateX(-50%);
  width: var(--chip-size);
  height: var(--chip-thickness);
  border-radius: 999px;
  border: 1px solid rgba(24, 14, 8, 0.45);
  background: linear-gradient(180deg, var(--chip-top-light) 0%, var(--chip-top) 42%, var(--chip-edge) 100%);
  box-shadow:
    inset 0 1px 0 var(--chip-ring),
    inset 0 -1px 0 rgba(0, 0, 0, 0.35),
    0 1px 2px rgba(0, 0, 0, 0.42);
}
.chip-pile__chip::before {
  content: "";
  position: absolute;
  inset: 1px 18%;
  border-radius: 999px;
  border-top: 1px solid rgba(255, 255, 255, 0.62);
  border-bottom: 1px solid rgba(0, 0, 0, 0.2);
}
.chip-pile__chip::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  width: 58%;
  height: 38%;
  transform: translate(-50%, -50%);
  border-radius: 999px;
  border: 1px solid var(--chip-stripe);
  opacity: 0.76;
}
.chip-pile__count {
  position: absolute;
  left: 50%;
  bottom: calc((var(--chip-visible-count, 1) * var(--chip-step)) + 0.22rem);
  transform: translateX(-50%);
  font-size: 0.5rem;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.02em;
  color: #f7e9cc;
  padding: 0.08rem 0.22rem;
  border-radius: 999px;
  background: rgba(14, 10, 8, 0.58);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
  white-space: nowrap;
}
.chip-stack-shell--compact .chip-pile__count {
  font-size: 0.45rem;
  padding: 0.06rem 0.2rem;
}
.chip-stack-empty {
  align-self: center;
  color: rgba(236, 250, 244, 0.74);
  font-size: 0.64rem;
}
.chip-flight-layer {
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
  z-index: 9999;
  overflow: visible;
}
.chip-flight-token {
  --flight-chip-light: #f0c18b;
  --flight-chip-main: #d89147;
  --flight-chip-edge: #7b4c24;
  position: absolute;
  width: 1.28rem;
  height: 0.34rem;
  margin-left: -0.64rem;
  margin-top: -0.38rem;
  filter: drop-shadow(0 6px 9px rgba(0, 0, 0, 0.3));
}
.chip-flight-token__chip {
  position: absolute;
  left: 0;
  width: 1.28rem;
  height: 0.34rem;
  border-radius: 999px;
  border: 1px solid rgba(24, 14, 8, 0.46);
  background: linear-gradient(180deg, var(--flight-chip-light) 0%, var(--flight-chip-main) 42%, var(--flight-chip-edge) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.72),
    inset 0 -1px 0 rgba(0, 0, 0, 0.34);
}
.chip-flight-token__chip::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  width: 58%;
  height: 36%;
  transform: translate(-50%, -50%);
  border-radius: 999px;
  border: 1px solid rgba(255, 245, 225, 0.92);
  opacity: 0.82;
}
.chip-flight-token__chip--1 {
  bottom: 0;
}
.chip-flight-token__chip--2 {
  bottom: 0.2rem;
}
.chip-flight-token__chip--3 {
  bottom: 0.4rem;
}
.chip-flight-token__badge {
  position: absolute;
  left: 50%;
  top: -0.82rem;
  transform: translateX(-50%);
  min-width: 1.18rem;
  text-align: center;
  padding: 0.09rem 0.24rem;
  border-radius: 999px;
  background: rgba(18, 12, 9, 0.74);
  color: #f9edd2;
  font-size: 0.56rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.35);
}
.chip-flight-token--obsidian {
  --flight-chip-light: #646874;
  --flight-chip-main: #424550;
  --flight-chip-edge: #20222b;
}
.chip-flight-token--amber {
  --flight-chip-light: #f0c18b;
  --flight-chip-main: #d89147;
  --flight-chip-edge: #7b4c24;
}
.chip-flight-token--emerald {
  --flight-chip-light: #76ce9a;
  --flight-chip-main: #2d9b63;
  --flight-chip-edge: #15623d;
}
.chip-flight-token--ruby {
  --flight-chip-light: #f08692;
  --flight-chip-main: #d24053;
  --flight-chip-edge: #7f1f2e;
}
.chip-flight-token--ivory {
  --flight-chip-light: #fff7dd;
  --flight-chip-main: #eadab4;
  --flight-chip-edge: #9f7f52;
}
.chip-pile--obsidian {
  --chip-top-light: #646874;
  --chip-top: #424550;
  --chip-edge: #20222b;
  --chip-ring: rgba(225, 227, 233, 0.52);
  --chip-stripe: rgba(242, 203, 116, 0.92);
}
.chip-pile--amber {
  --chip-top-light: #f0c18b;
  --chip-top: #d89147;
  --chip-edge: #7b4c24;
  --chip-ring: rgba(255, 236, 198, 0.72);
  --chip-stripe: rgba(98, 55, 22, 0.55);
}
.chip-pile--emerald {
  --chip-top-light: #76ce9a;
  --chip-top: #2d9b63;
  --chip-edge: #15623d;
  --chip-ring: rgba(208, 255, 225, 0.74);
  --chip-stripe: rgba(236, 250, 240, 0.84);
}
.chip-pile--ruby {
  --chip-top-light: #f08692;
  --chip-top: #d24053;
  --chip-edge: #7f1f2e;
  --chip-ring: rgba(255, 220, 223, 0.74);
  --chip-stripe: rgba(255, 247, 214, 0.82);
}
.chip-pile--ivory {
  --chip-top-light: #fff7dd;
  --chip-top: #eadab4;
  --chip-edge: #9f7f52;
  --chip-ring: rgba(255, 255, 255, 0.86);
  --chip-stripe: rgba(129, 92, 51, 0.52);
}
@keyframes chip-stack-rise {
  from {
    opacity: 0;
    transform: translateY(0.18rem);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
.card-strip {
  margin-top: 0.6rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.46rem;
}
.playing-card {
  position: relative;
  width: 3rem;
  height: 4.25rem;
  border-radius: 0.44rem;
  border: 1px solid #cbcbcb;
  background: linear-gradient(180deg, #ffffff 0%, #f2f2f2 100%);
  color: #191919;
  box-shadow:
    inset 0 2px 0 rgba(255, 255, 255, 0.9),
    inset 0 -2px 0 rgba(0, 0, 0, 0.08),
    0 8px 16px rgba(8, 12, 10, 0.38);
  overflow: hidden;
  font-family: "Times New Roman", "Georgia", serif;
  transform-style: preserve-3d;
  backface-visibility: hidden;
}
.playing-card--deal-flip {
  animation: playing-card-deal-flip 920ms cubic-bezier(0.2, 0.72, 0.24, 1) both;
  animation-delay: var(--deal-delay-ms, 0ms);
  will-change: transform, opacity;
}
@keyframes playing-card-deal-flip {
  0% {
    opacity: 0;
    transform: perspective(680px) translateY(-0.62rem) rotateY(-88deg) scale(0.94);
  }
  60% {
    opacity: 1;
  }
  100% {
    opacity: 1;
    transform: perspective(680px) translateY(0) rotateY(0deg) scale(1);
  }
}
.playing-card--red {
  color: #c6253f;
}
.playing-card--black {
  color: #202020;
}
.playing-card__corner {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 0.92;
}
.playing-card__corner--top {
  top: 0.22rem;
  left: 0.22rem;
}
.playing-card__corner--bottom {
  right: 0.22rem;
  bottom: 0.22rem;
  transform: rotate(180deg);
}
.playing-card__rank {
  font-size: 0.75rem;
  font-weight: 700;
}
.playing-card__suit {
  font-size: 0.62rem;
}
.playing-card__pip {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -54%);
  font-size: 1.38rem;
  line-height: 1;
  opacity: 0.96;
}
.playing-card--placeholder {
  border: 1px dashed rgba(227, 244, 234, 0.62);
  background: rgba(255, 255, 255, 0.08);
  color: #e9f5ef;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.92rem;
  font-family: "Trebuchet MS", "Avenir Next", "Segoe UI", sans-serif;
  box-shadow: none;
}
.playing-card--hidden {
  border-color: #75489f;
  background:
    radial-gradient(circle at 30% 20%, rgba(255, 255, 255, 0.32) 0%, rgba(255, 255, 255, 0) 38%),
    repeating-linear-gradient(
      45deg,
      rgba(255, 255, 255, 0.16) 0 4px,
      rgba(255, 255, 255, 0.05) 4px 8px
    ),
    linear-gradient(160deg, #6f3d95 0%, #3f1f66 100%);
  color: #f6efff;
  box-shadow:
    inset 0 0 0 1px rgba(255, 255, 255, 0.28),
    0 7px 15px rgba(8, 12, 10, 0.4);
}
.playing-card__back-mark {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.1rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.32);
}
.seat-grid {
  margin-top: 0.62rem;
  display: grid;
  gap: 0.48rem;
}
.seat-item {
  border: 1px solid rgba(235, 216, 180, 0.4);
  border-radius: 0.75rem;
  background: rgba(20, 53, 37, 0.48);
  padding: 0.5rem 0.58rem;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1);
}
.seat-item--self {
  border-color: rgba(239, 222, 181, 0.78);
  background: rgba(33, 85, 58, 0.62);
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
  color: #ddf4e8;
}
.seat-chip-stack {
  margin-top: 0.34rem;
}
.seat-card-strip {
  margin-top: 0.38rem;
  gap: 0.3rem;
}
.seat-card-strip .playing-card {
  width: 2.02rem;
  height: 2.88rem;
}
.seat-card-strip .playing-card__pip {
  font-size: 1rem;
}
.seat-card-strip .playing-card__rank {
  font-size: 0.6rem;
}
.seat-card-strip .playing-card__suit {
  font-size: 0.5rem;
}
.seat-card-strip .playing-card__back-mark {
  font-size: 0.78rem;
}
.action-card {
  margin-top: 0.75rem;
  border: 1px solid #8f6f4f;
  border-radius: 0.95rem;
  background:
    linear-gradient(180deg, #f2dfc5 0%, #e2c39f 100%);
  padding: 0.76rem;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.62),
    inset 0 -6px 12px rgba(106, 66, 35, 0.16),
    0 10px 20px rgba(17, 11, 7, 0.2);
}
@keyframes action-card-turn-pulse {
  0%,
  100% {
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.62),
      inset 0 -6px 12px rgba(106, 66, 35, 0.16),
      0 10px 20px rgba(17, 11, 7, 0.2),
      0 0 0 1px rgba(247, 206, 112, 0.52),
      0 0 16px rgba(255, 212, 125, 0.34);
  }
  50% {
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.62),
      inset 0 -6px 12px rgba(106, 66, 35, 0.16),
      0 10px 20px rgba(17, 11, 7, 0.2),
      0 0 0 2px rgba(255, 231, 174, 0.92),
      0 0 26px rgba(255, 231, 174, 0.62);
  }
}
.action-card--active-turn {
  border-color: #f6cc6d;
  animation: action-card-turn-pulse 1.1s ease-in-out infinite;
}
.action-card h2 {
  margin: 0 0 0.45rem;
  font-size: 0.98rem;
  color: #3a2516;
}
.action-help {
  margin-top: 0.2rem;
  font-size: 0.82rem;
  color: #5f4531;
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
  font-size: 1rem;
}
.player-chips-list {
  margin-top: 0.58rem;
  display: grid;
  gap: 0.46rem;
}
.player-chips-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 6.2rem 4.2rem;
  gap: 0.42rem;
  align-items: center;
}
.player-chips-row__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.84rem;
  font-weight: 700;
  color: #412a19;
}
.player-chips-row__name[data-connected="false"] {
  opacity: 0.58;
}
.player-chips-row__input {
  margin: 0;
  min-width: 0;
  padding: 0.48rem 0.52rem;
  font-size: 0.9rem;
}
.player-chips-row__apply {
  margin: 0;
  border: 1px solid #9f7f5c;
  border-radius: 0.62rem;
  background: linear-gradient(180deg, #fcf5eb 0%, #e8d4bc 100%);
  color: #3d2918;
  padding: 0.5rem 0.42rem;
  font-size: 0.8rem;
  box-shadow: 0 2px 0 rgba(119, 79, 44, 0.25);
}
.player-chips-row__apply[disabled] {
  opacity: 0.53;
}
.action-grid {
  margin-top: 0.58rem;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
}
.action-btn {
  border: 1px solid #9f7f5c;
  border-radius: 0.68rem;
  background: linear-gradient(180deg, #fcf5eb 0%, #e8d4bc 100%);
  color: #3d2918;
  padding: 0.5rem 0.45rem;
  font-size: 0.82rem;
  box-shadow: 0 2px 0 rgba(119, 79, 44, 0.25);
}
.action-btn--primary {
  background: linear-gradient(180deg, #d33b52 0%, #9f2034 100%);
  border-color: #7f1728;
  color: #fff8f8;
}
.action-btn[disabled] {
  opacity: 0.53;
}
.ghost {
  margin-top: 0.75rem;
  width: 100%;
  border: 1px solid #9b7a57;
  border-radius: 0.76rem;
  background: linear-gradient(180deg, #f8ebd7 0%, #e7cfad 100%);
  color: #4a3020;
  font-size: 0.92rem;
  padding: 0.72rem;
  box-shadow: 0 2px 0 rgba(112, 73, 38, 0.24);
}
body[data-route="room"] {
  background:
    radial-gradient(circle at 16% 10%, rgba(248, 219, 171, 0.16) 0%, transparent 40%),
    radial-gradient(circle at 84% 10%, rgba(54, 129, 84, 0.2) 0%, transparent 42%),
    linear-gradient(160deg, #2f1e14 0%, #3e291b 45%, #28180f 100%);
}
body[data-route="room"] .panel {
  width: min(100%, 36rem);
  border: 1px solid #6b4e35;
  background: linear-gradient(170deg, #4b3424 0%, #3e291b 100%);
  box-shadow:
    inset 0 0 0 2px rgba(208, 173, 132, 0.2),
    0 24px 45px rgba(8, 5, 4, 0.5);
}
body[data-route="room"] .hero h1,
body[data-route="room"] .hero p,
body[data-route="room"] .hero .tip {
  color: #f6e9d6;
}
body[data-route="room"] .badge {
  background: linear-gradient(180deg, #e8d4b6 0%, #d2b488 100%);
  color: #4e2f1a;
}
body[data-route="room"] .result-card {
  border-color: #7a5a3f;
  background: linear-gradient(180deg, #f4e4ce 0%, #e6cba7 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.56);
}
body[data-route="room"] .result-card,
body[data-route="room"] .result-card .tip,
body[data-route="room"] .result-card .result-row {
  color: #3b2516;
}
body[data-route="room"] .result-row code {
  color: #71311f;
}
body[data-route="room"] .street-pill {
  background: linear-gradient(180deg, #f4d48d 0%, #d8a34f 100%);
  color: #563013;
}
body[data-route="room"] .inline-error {
  border-color: #cc9a95;
  background: #ffe7e5;
  color: #7f2222;
}
@media (prefers-reduced-motion: reduce) {
  .table-card--active-turn {
    animation: none;
    box-shadow:
      inset 0 0 0 2px rgba(222, 196, 150, 0.2),
      inset 0 22px 34px rgba(255, 255, 255, 0.07),
      inset 0 -24px 30px rgba(0, 0, 0, 0.24),
      0 12px 26px rgba(13, 8, 5, 0.38),
      0 0 0 2px rgba(255, 237, 191, 0.94),
      0 0 22px rgba(255, 237, 191, 0.5);
  }
  .action-card--active-turn {
    animation: none;
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.62),
      inset 0 -6px 12px rgba(106, 66, 35, 0.16),
      0 10px 20px rgba(17, 11, 7, 0.2),
      0 0 0 2px rgba(255, 231, 174, 0.92),
      0 0 18px rgba(255, 231, 174, 0.44);
  }
  .playing-card--deal-flip {
    animation: none;
  }
  .chip-pile {
    animation: none;
  }
  .chip-flight-token {
    transition: none !important;
  }
  .winner-celebration__crown {
    animation: none;
  }
  .winner-celebration__fireworks-canvas {
    filter: none;
    opacity: 0.58;
  }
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
<html lang="zh-CN">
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
          <span class="badge">本地牌局模式</span>
          <h1>${opts.title}</h1>
          <p>${opts.subtitle}</p>
          <p class="tip">后端地址：${backendTargetHint}</p>
          <p class="tip">分享链接：<code data-testid="share-url-text">加载中...</code></p>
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
    title: "德州扑克本地派对",
    route: "lobby",
    subtitle: "面向手机优化的大厅：房主建房，玩家输码加入。",
    body: `
      <nav class="stack" aria-label="大厅操作">
        <a class="cta" href="/create-room" data-testid="cta-create-room">
          <span>
            <strong>创建房间</strong><br />
            <span>房主开启新牌桌并获取六位房间码</span>
          </span>
          <span class="arrow">→</span>
        </a>
        <a class="cta" href="/join-room" data-testid="cta-join-room">
          <span>
            <strong>加入房间</strong><br />
            <span>玩家输入房间码，可用手机或电脑加入</span>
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
    ROOM_NOT_FOUND: "房间不可用，请让房主重新创建房间码。",
    ROOM_NOT_JOINABLE: "房间已停止接受加入。",
    ROOM_NOT_WAITING: "该操作只能在手牌开始前执行。",
    ROOM_NOT_IN_HAND: "该操作只能在进行中的手牌里执行。",
    HOST_ONLY_ACTION: "仅房主可执行该操作。",
    NOT_ACTOR_TURN: "还没轮到你行动，请稍候。",
    ACTION_NOT_ALLOWED: "当前状态不允许此操作。",
    CHECK_NOT_ALLOWED: "当前状态不可过牌。",
    CALL_NOT_ALLOWED: "当前状态不可跟注。",
    INVALID_BET_AMOUNT: "下注金额不符合当前状态。",
    INVALID_RAISE_AMOUNT: "加注金额不符合当前状态。",
    INSUFFICIENT_CHIPS: "筹码不足，无法执行该操作。",
    BLIND_VALUE_INVALID: "盲注必须为正整数，且小盲 <= 大盲。",
    RESTART_DECISION_REQUIRED: "当前需要所有在线玩家确认重开或离开。",
    RESTART_NOT_REQUIRED: "当前状态无需确认重开。",
    RESTART_ALREADY_CONFIRMED: "你已确认重开，等待其他玩家。",
    ACTION_SEQUENCE_INVALID: "行动序列不同步，请刷新房间后重试。",
    RECONNECT_TOKEN_INVALID: "会话已过期，请返回大厅重新加入。",
    DISPLAY_NAME_MISMATCH: "重连昵称不匹配，请使用原会话昵称。",
    ROOM_REQUEST_FAILED: "服务器请求失败，请稍后重试。",
    API_ROUTE_NOT_FOUND: "本地构建中该 API 路由不可用。",
    REQUEST_JSON_INVALID: "请求体不是有效 JSON。",
    REQUEST_BODY_TOO_LARGE: "请求体过大。",
    JOIN_RATE_LIMITED: "无效加入尝试过多，请稍后再试。",
    STREAM_INTERRUPTED: "实时连接已中断，正在等待重连..."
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
      showError("请输入房主昵称。");
      return;
    }

    if (displayName.length > 24) {
      showError("昵称长度不能超过 24 个字符。");
      return;
    }

    if (!/^[\\p{L}\\p{N} ._'-]+$/u.test(displayName)) {
      showError("昵称仅支持字母、数字、空格、句点、单引号、下划线和连字符。");
      return;
    }

    if (submitButton instanceof HTMLButtonElement) {
      submitButton.disabled = true;
      submitButton.textContent = "正在创建房间...";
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
        const fallbackMessage = "暂时无法创建房间。";
        throw buildSafeServerError(payload, fallbackMessage);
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
        throw new Error("后端返回缺少房间凭据。");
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
      const message = error instanceof Error ? error.message : "创建房间时发生未知错误。";
      showError(message);
    } finally {
      if (submitButton instanceof HTMLButtonElement) {
        submitButton.disabled = false;
        submitButton.textContent = "创建房间码";
      }
    }
  });
})();
</script>`;

  return htmlLayout({
    title: "创建房间",
    route: "create-room",
    subtitle: "房主输入昵称后进入实时房间等待区，并生成房间码。",
    body: `
      <form aria-label="创建房间表单" data-testid="create-room-form">
        <label>
          房主昵称
          <input type="text" placeholder="例如：Alex" maxlength="24" data-testid="host-display-name" />
        </label>
        <button type="submit" data-testid="create-room-submit">创建房间码</button>
      </form>
      <p class="inline-error" data-testid="create-room-error" hidden></p>
      <a class="alt-link" href="/" data-testid="back-lobby-link">← 返回大厅</a>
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

  const SAFE_ERROR_MESSAGE_BY_CODE = {
    ROOM_NOT_FOUND: "房间不存在，请确认房间码后重试。",
    ROOM_NOT_JOINABLE: "房间当前不可加入。",
    DISPLAY_NAME_INVALID_CHARACTERS: "昵称仅支持字母、数字、空格、句点、单引号、下划线和连字符。",
    DISPLAY_NAME_TYPE_INVALID: "昵称格式不正确。",
    ROOM_CODE_TYPE_INVALID: "房间码格式不正确。",
    REQUEST_BODY_INVALID: "请求参数不完整。",
    REQUEST_JSON_INVALID: "请求体不是有效 JSON。",
    REQUEST_BODY_TOO_LARGE: "请求体过大。",
    JOIN_RATE_LIMITED: "加入尝试过于频繁，请稍后再试。"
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
      showError("请输入你的昵称。");
      return;
    }

    if (displayName.length > 24) {
      showError("昵称长度不能超过 24 个字符。");
      return;
    }

    if (!/^[\\p{L}\\p{N} ._'-]+$/u.test(displayName)) {
      showError("昵称仅支持字母、数字、空格、句点、单引号、下划线和连字符。");
      return;
    }

    if (!/^\\d{6}$/.test(roomCode)) {
      showError("房间码必须是 6 位数字。");
      return;
    }

    if (submitButton instanceof HTMLButtonElement) {
      submitButton.disabled = true;
      submitButton.textContent = "正在加入房间...";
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
        const fallbackMessage = "暂时无法加入房间。";
        throw buildSafeServerError(payload, fallbackMessage);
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
        throw new Error("后端返回缺少玩家会话标识。");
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
      const message = error instanceof Error ? error.message : "加入房间时发生未知错误。";
      showError(message);
    } finally {
      if (submitButton instanceof HTMLButtonElement) {
        submitButton.disabled = false;
        submitButton.textContent = "加入房间";
      }
    }
  });
})();
</script>`;

  return htmlLayout({
    title: "加入房间",
    route: "join-room",
    subtitle: "输入房间码后进入实时同步等待区。",
    body: `
      <form aria-label="加入房间表单" data-testid="join-room-form">
        <label>
          玩家昵称
          <input
            type="text"
            placeholder="例如：Mia"
            maxlength="24"
            data-testid="join-player-name"
          />
        </label>
        <label>
          六位房间码
          <input
            type="text"
            inputmode="numeric"
            maxlength="6"
            placeholder="123456"
            data-testid="join-room-code"
          />
        </label>
        <button type="submit" data-testid="join-room-submit">加入房间</button>
      </form>
      <p class="inline-error" data-testid="join-room-error" hidden></p>
      <a class="alt-link" href="/" data-testid="back-lobby-link">← 返回大厅</a>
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
  const playerChipsCard = document.querySelector('[data-testid="player-chips-card"]');
  const playerChipsList = document.querySelector('[data-testid="player-chips-list"]');
  const playerChipsHelp = document.querySelector('[data-testid="player-chips-help"]');
  const streetValue = document.querySelector('[data-testid="table-street-value"]');
  const turnValue = document.querySelector('[data-testid="table-turn-value"]');
  const potValue = document.querySelector('[data-testid="table-pot-value"]');
  const potChipStack = document.querySelector('[data-testid="table-pot-chips"]');
  const communityCards = document.querySelector('[data-testid="table-community-cards"]');
  const holeCards = document.querySelector('[data-testid="table-hole-cards"]');
  const seatGrid = document.querySelector('[data-testid="table-seat-grid"]');
  const tableCard = document.querySelector('[data-testid="inhand-table-card"]');
  const actionBarCard = document.querySelector('[data-testid="action-bar-card"]');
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
  const resolveShowdownButton = document.querySelector('[data-testid="resolve-showdown-submit"]');
  const completeHandButton = document.querySelector('[data-testid="complete-hand-submit"]');
  const dissolveButton = document.querySelector('[data-testid="dissolve-room-submit"]');
  const leaveButton = document.querySelector('[data-testid="leave-room-submit"]');
  const restartModal = document.querySelector('[data-testid="restart-decision-modal"]');
  const restartModalTitle = document.querySelector('[data-testid="restart-modal-title"]');
  const restartModalCopy = document.querySelector('[data-testid="restart-modal-copy"]');
  const restartModalMeter = document.querySelector('[data-testid="restart-modal-meter"]');
  const restartLeaveButton = document.querySelector('[data-testid="restart-modal-leave"]');
  const restartConfirmButton = document.querySelector('[data-testid="restart-modal-confirm"]');
  const actionButtons = [foldButton, checkButton, callButton, betButton, raiseButton, allInButton];

  let stream = null;
  let roomClosed = false;
  let actionInFlight = false;
  let blindConfigInFlight = false;
  let playerChipsConfigInFlightPlayerId = null;
  let restartDecisionInFlight = false;
  let blindInputsDirty = false;
  let latestRoster = null;
  let latestHandView = null;
  let currentRoomStatus = "waiting";
  let chipFlightLayer = null;
  let chipFlightQueue = Promise.resolve();
  let winnerCelebrationLayer = null;
  let winnerFireworksStop = null;
  let winnerCelebrationTimeoutId = null;
  let lastWinnerCelebrationKey = "";
  const HOST_DIAGNOSTIC_LIMIT = 10;
  const WINNER_CELEBRATION_DURATION_MS = 6000;
  const hostDiagnostics = [];
  const cardStripStateByElement = new WeakMap();
  const chipStackStateByElement = new WeakMap();
  const chipStackSignatureById = new Map();
  const CHIP_ACTION_TYPES_WITH_FLIGHT = new Set(["call", "bet", "raise"]);
  const CHIP_PILE_MODEL = [
    { value: 500, tone: "obsidian" },
    { value: 100, tone: "amber" },
    { value: 25, tone: "emerald" },
    { value: 5, tone: "ruby" },
    { value: 1, tone: "ivory" }
  ];

  const SAFE_ERROR_MESSAGE_BY_CODE = {
    ROOM_NOT_FOUND: "房间不存在，请确认房间码后重试。",
    ROOM_NOT_JOINABLE: "房间当前不可加入。",
    ROOM_NOT_WAITING: "该操作只能在手牌开始前执行。",
    ROOM_NOT_IN_HAND: "该操作只能在进行中的手牌里执行。",
    HOST_ONLY_ACTION: "仅房主可执行该操作。",
    NOT_ACTOR_TURN: "还没轮到你行动，请稍候。",
    ACTION_NOT_ALLOWED: "当前状态不允许此操作。",
    CHECK_NOT_ALLOWED: "当前状态不可过牌。",
    CALL_NOT_ALLOWED: "当前状态不可跟注。",
    INVALID_BET_AMOUNT: "下注金额不符合当前状态。",
    INVALID_RAISE_AMOUNT: "加注金额不符合当前状态。",
    INSUFFICIENT_CHIPS: "筹码不足，无法执行该操作。",
    BLIND_VALUE_INVALID: "盲注必须为正整数，且小盲 <= 大盲。",
    TARGET_PLAYER_NOT_FOUND: "目标玩家不存在或当前不在线。",
    CHIPS_VALUE_INVALID: "筹码必须是正整数。",
    RESTART_DECISION_REQUIRED: "当前需要所有在线玩家确认重开或离开。",
    RESTART_NOT_REQUIRED: "当前状态无需确认重开。",
    RESTART_ALREADY_CONFIRMED: "你已确认重开，等待其他玩家。",
    ACTION_SEQUENCE_INVALID: "行动序列不同步，请刷新房间后重试。",
    RECONNECT_TOKEN_INVALID: "会话已过期，请返回大厅重新加入。",
    DISPLAY_NAME_MISMATCH: "重连昵称不匹配，请使用原会话昵称。",
    ROOM_REQUEST_FAILED: "服务器请求失败，请稍后重试。",
    API_ROUTE_NOT_FOUND: "本地构建中该 API 路由不可用。",
    REQUEST_JSON_INVALID: "请求体不是有效 JSON。",
    REQUEST_BODY_TOO_LARGE: "请求体过大。",
    JOIN_RATE_LIMITED: "加入尝试过于频繁，请稍后再试。",
    STREAM_INTERRUPTED: "实时连接已中断，正在等待重连..."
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

  const readRestartPrompt = (rosterPayload) => {
    if (!rosterPayload || typeof rosterPayload !== "object") {
      return null;
    }
    const prompt = rosterPayload.restartPrompt;
    if (!prompt || typeof prompt !== "object") {
      return null;
    }
    const requiredPlayerIds = Array.isArray(prompt.requiredPlayerIds)
      ? prompt.requiredPlayerIds.filter((entry) => typeof entry === "string" && entry.length > 0)
      : [];
    if (requiredPlayerIds.length <= 0) {
      return null;
    }
    const readySet = new Set(
      Array.isArray(prompt.readyPlayerIds)
        ? prompt.readyPlayerIds.filter((entry) => typeof entry === "string" && entry.length > 0)
        : []
    );
    const readyPlayerIds = requiredPlayerIds.filter((playerId) => readySet.has(playerId));
    const message =
      typeof prompt.message === "string" && prompt.message.trim().length > 0
        ? prompt.message.trim()
        : "当前牌桌无法继续，请全体在线玩家确认重开或离开。";

    return {
      message,
      requiredPlayerIds,
      readyPlayerIds
    };
  };

  const syncRestartPromptModal = () => {
    if (!(restartModal instanceof HTMLElement)) {
      return;
    }

    const prompt = readRestartPrompt(latestRoster);
    const players = latestRoster && Array.isArray(latestRoster.players) ? latestRoster.players : [];
    const self = players.find(
      (entry) =>
        entry &&
        typeof entry === "object" &&
        typeof entry.playerId === "string" &&
        entry.playerId === activePlayerId
    );
    const isSelfConnected = !!self && self.isConnected !== false;
    const isRequiredPlayer =
      !!prompt &&
      Array.isArray(prompt.requiredPlayerIds) &&
      prompt.requiredPlayerIds.includes(activePlayerId);
    const showPrompt =
      !roomClosed &&
      !!prompt &&
      latestRoster &&
      latestRoster.roomStatus === "in-hand" &&
      latestRoster.street === "complete" &&
      isSelfConnected &&
      isRequiredPlayer;

    restartModal.hidden = !showPrompt;
    if (!showPrompt || !prompt) {
      return;
    }

    const totalRequired = prompt.requiredPlayerIds.length;
    const readyCount = prompt.readyPlayerIds.length;
    const pendingCount = Math.max(0, totalRequired - readyCount);
    const alreadyConfirmed = prompt.readyPlayerIds.includes(activePlayerId);

    if (restartModalTitle) {
      restartModalTitle.textContent = "本桌已无法继续";
    }
    if (restartModalCopy) {
      restartModalCopy.textContent = prompt.message;
    }
    if (restartModalMeter) {
      restartModalMeter.textContent =
        "重开确认进度：" +
        String(readyCount) +
        "/" +
        String(totalRequired) +
        "（待确认 " +
        String(pendingCount) +
        "）";
    }

    if (restartConfirmButton instanceof HTMLButtonElement) {
      restartConfirmButton.textContent = alreadyConfirmed ? "已确认重开" : "同意重开";
      restartConfirmButton.disabled =
        restartDecisionInFlight ||
        alreadyConfirmed ||
        actionInFlight ||
        blindConfigInFlight ||
        typeof playerChipsConfigInFlightPlayerId === "string";
    }
    if (restartLeaveButton instanceof HTMLButtonElement) {
      restartLeaveButton.disabled =
        restartDecisionInFlight ||
        actionInFlight ||
        blindConfigInFlight ||
        typeof playerChipsConfigInFlightPlayerId === "string";
    }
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
      hostDiagnosticsEmpty.textContent = "当前房主会话暂无运行时错误。";
      return;
    }

    hostDiagnosticsEmpty.hidden = true;

    for (const entry of hostDiagnostics) {
      const item = document.createElement("li");
      const codePrefix = entry.code ? "[" + entry.code + "] " : "";
      const categoryLabelByType = {
        runtime: "运行时",
        game: "对局",
        transport: "网络"
      };
      const categoryLabel =
        typeof categoryLabelByType[entry.category] === "string"
          ? categoryLabelByType[entry.category]
          : entry.category;
      item.textContent = entry.ts + " • " + categoryLabel + " • " + codePrefix + entry.message;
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
    const normalizedStatus = typeof status === "string" && status.length > 0 ? status : "waiting";
    currentRoomStatus = normalizedStatus;
    if (!statusValue) {
      return;
    }
    const labelByStatus = {
      waiting: "等待中",
      "in-hand": "手牌进行中",
      dissolved: "已解散",
      showdown: "摊牌中",
      complete: "本局完成"
    };
    statusValue.textContent =
      typeof labelByStatus[normalizedStatus] === "string"
        ? labelByStatus[normalizedStatus]
        : normalizedStatus;
  };

  const formatStreet = (street) => {
    if (typeof street !== "string" || street.length === 0) {
      return "大厅";
    }
    const labelByStreet = {
      lobby: "大厅",
      preflop: "翻牌前",
      flop: "翻牌",
      turn: "转牌",
      river: "河牌",
      showdown: "摊牌",
      complete: "完成"
    };
    return typeof labelByStreet[street] === "string"
      ? labelByStreet[street]
      : street.replaceAll("-", " ");
  };

  const normalizeChipAmount = (amount) => {
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
      return 0;
    }
    return Math.floor(amount);
  };

  const buildChipPiles = (amount) => {
    const normalizedAmount = normalizeChipAmount(amount);
    if (normalizedAmount <= 0) {
      return [];
    }

    let remaining = normalizedAmount;
    const piles = [];

    for (const pileModel of CHIP_PILE_MODEL) {
      const chipCount = Math.floor(remaining / pileModel.value);
      if (chipCount <= 0) {
        continue;
      }
      remaining -= chipCount * pileModel.value;
      piles.push({
        tone: pileModel.tone,
        chipCount,
        visibleCount: Math.min(chipCount, 10)
      });
    }

    if (remaining > 0) {
      const tailPile = piles[piles.length - 1];
      if (tailPile) {
        tailPile.chipCount += remaining;
      }
    }

    if (piles.length === 0) {
      piles.push({
        tone: "ivory",
        chipCount: normalizedAmount,
        visibleCount: Math.min(normalizedAmount, 10)
      });
    }

    return piles;
  };

  const setChipStack = (container, amount, options = {}) => {
    if (!(container instanceof HTMLElement)) {
      return;
    }

    const compact = options && options.compact === true;
    const stackId =
      options &&
      typeof options.stackId === "string" &&
      options.stackId.trim().length > 0
        ? options.stackId.trim()
        : "";
    const normalizedAmount = normalizeChipAmount(amount);
    const piles = buildChipPiles(normalizedAmount);
    const pileSignature = piles
      .map((pile) => pile.tone + ":" + String(pile.chipCount))
      .join("|");
    const nextSignature =
      (compact ? "compact" : "regular") +
      "|" +
      String(normalizedAmount) +
      "|" +
      pileSignature;
    const previousState = chipStackStateByElement.get(container);
    if (previousState && previousState.signature === nextSignature) {
      return;
    }
    const shouldAnimate = !(
      previousState ||
      (stackId && chipStackSignatureById.has(stackId))
    );

    container.innerHTML = "";
    container.classList.add("chip-stack-shell");
    container.classList.toggle("chip-stack-shell--compact", compact);
    container.setAttribute("aria-label", "筹码堆（总筹码 " + String(normalizedAmount) + "）");

    if (piles.length <= 0) {
      const emptyLabel = document.createElement("span");
      emptyLabel.className = "chip-stack-empty";
      emptyLabel.textContent = "无筹码";
      container.appendChild(emptyLabel);
      chipStackStateByElement.set(container, { signature: nextSignature });
      if (stackId) {
        chipStackSignatureById.set(stackId, nextSignature);
      }
      return;
    }

    for (let pileIndex = 0; pileIndex < piles.length; pileIndex += 1) {
      const pile = piles[pileIndex];
      const pileElement = document.createElement("span");
      pileElement.className =
        "chip-pile chip-pile--" + pile.tone + (shouldAnimate ? "" : " chip-pile--no-rise");
      pileElement.style.setProperty("--chip-visible-count", String(pile.visibleCount));
      pileElement.style.setProperty("--pile-delay-ms", String(pileIndex * 55) + "ms");

      for (let chipIndex = 0; chipIndex < pile.visibleCount; chipIndex += 1) {
        const chip = document.createElement("span");
        chip.className = "chip-pile__chip";
        chip.style.setProperty("--chip-index", String(chipIndex));
        chip.setAttribute("aria-hidden", "true");
        pileElement.appendChild(chip);
      }

      const countBadge = document.createElement("span");
      countBadge.className = "chip-pile__count";
      countBadge.textContent = "x" + String(pile.chipCount);
      pileElement.appendChild(countBadge);

      container.appendChild(pileElement);
    }

    chipStackStateByElement.set(container, { signature: nextSignature });
    if (stackId) {
      chipStackSignatureById.set(stackId, nextSignature);
    }
  };

  const waitForMs = (durationMs) =>
    new Promise((resolve) => {
      window.setTimeout(resolve, durationMs);
    });

  const waitForNextFrame = () =>
    new Promise((resolve) => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(resolve);
      });
    });

  const getElementCenterPoint = (element, options = {}) => {
    if (!(element instanceof HTMLElement)) {
      return null;
    }
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    const pageCoordinates = options && options.pageCoordinates === true;
    const offsetX = pageCoordinates ? window.scrollX : 0;
    const offsetY = pageCoordinates ? window.scrollY : 0;
    return {
      x: rect.left + rect.width / 2 + offsetX,
      y: rect.top + rect.height / 2 + offsetY
    };
  };

  const getDocumentDimensions = () => {
    const root = document.documentElement;
    const body = document.body;
    const width = Math.max(
      root ? root.scrollWidth : 0,
      root ? root.clientWidth : 0,
      body ? body.scrollWidth : 0,
      body ? body.clientWidth : 0
    );
    const height = Math.max(
      root ? root.scrollHeight : 0,
      root ? root.clientHeight : 0,
      body ? body.scrollHeight : 0,
      body ? body.clientHeight : 0
    );
    return { width, height };
  };

  const ensureChipFlightLayer = () => {
    if (!(chipFlightLayer instanceof HTMLElement) || !chipFlightLayer.isConnected) {
      const layer = document.createElement("div");
      layer.className = "chip-flight-layer";
      document.body.appendChild(layer);
      chipFlightLayer = layer;
    }

    const dimensions = getDocumentDimensions();
    chipFlightLayer.style.width = String(Math.max(1, dimensions.width)) + "px";
    chipFlightLayer.style.height = String(Math.max(1, dimensions.height)) + "px";

    return chipFlightLayer;
  };

  const pickChipToneByAmount = (amount) => {
    const normalizedAmount = normalizeChipAmount(amount);
    for (const pileModel of CHIP_PILE_MODEL) {
      if (normalizedAmount >= pileModel.value) {
        return pileModel.tone;
      }
    }
    return "ivory";
  };

  const createChipFlightToken = (amount) => {
    const normalizedAmount = normalizeChipAmount(amount);
    const token = document.createElement("div");
    token.className = "chip-flight-token chip-flight-token--" + pickChipToneByAmount(normalizedAmount);

    const chipLevels = [
      "chip-flight-token__chip--1",
      "chip-flight-token__chip--2",
      "chip-flight-token__chip--3"
    ];
    for (const levelClass of chipLevels) {
      const chip = document.createElement("span");
      chip.className = "chip-flight-token__chip " + levelClass;
      chip.setAttribute("aria-hidden", "true");
      token.appendChild(chip);
    }

    const badge = document.createElement("span");
    badge.className = "chip-flight-token__badge";
    badge.textContent = "+" + String(normalizedAmount);
    token.appendChild(badge);
    return token;
  };

  const animateChipFlightStep = async (token, targetPoint, durationMs, easing) => {
    await new Promise((resolve) => {
      let resolved = false;
      const finish = () => {
        if (resolved) {
          return;
        }
        resolved = true;
        resolve(undefined);
      };
      const onEnd = () => {
        token.removeEventListener("transitionend", onEnd);
        finish();
      };
      token.addEventListener("transitionend", onEnd, { once: true });
      token.style.transition = "transform " + String(durationMs) + "ms " + easing;
      token.style.transform =
        "translate(" + String(Math.round(targetPoint.x)) + "px, " + String(Math.round(targetPoint.y)) + "px)";
      window.setTimeout(() => {
        token.removeEventListener("transitionend", onEnd);
        finish();
      }, durationMs + 100);
    });
  };

  const runChipFlightAnimation = async (actorPlayerId, amount) => {
    if (!(seatGrid instanceof HTMLElement)) {
      return;
    }
    if (typeof actorPlayerId !== "string" || actorPlayerId.length === 0) {
      return;
    }
    const normalizedAmount = normalizeChipAmount(amount);
    if (normalizedAmount <= 0) {
      return;
    }

    const sourceSeat = seatGrid.querySelector('[data-seat-player-id="' + actorPlayerId + '"]');
    const sourceChipStack =
      sourceSeat instanceof HTMLElement
        ? sourceSeat.querySelector(".seat-chip-stack")
        : null;
    const sourcePoint = getElementCenterPoint(sourceChipStack, { pageCoordinates: true });
    const tableCenterPoint = getElementCenterPoint(tableCard, { pageCoordinates: true });
    const potPoint = getElementCenterPoint(potChipStack, { pageCoordinates: true });
    if (!sourcePoint || !tableCenterPoint || !potPoint) {
      return;
    }

    const layer = ensureChipFlightLayer();
    if (!(layer instanceof HTMLElement)) {
      return;
    }

    const token = createChipFlightToken(normalizedAmount);
    token.style.transform =
      "translate(" + String(Math.round(sourcePoint.x)) + "px, " + String(Math.round(sourcePoint.y)) + "px)";
    layer.appendChild(token);

    try {
      const reducedMotion =
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      await waitForNextFrame();
      if (reducedMotion) {
        token.style.transition = "none";
        token.style.transform =
          "translate(" + String(Math.round(potPoint.x)) + "px, " + String(Math.round(potPoint.y)) + "px)";
        await waitForMs(70);
        return;
      }

      await animateChipFlightStep(
        token,
        tableCenterPoint,
        340,
        "cubic-bezier(0.22, 0.76, 0.26, 1)"
      );
      await waitForMs(1000);
      await animateChipFlightStep(
        token,
        potPoint,
        360,
        "cubic-bezier(0.2, 0.78, 0.24, 1)"
      );
    } finally {
      token.remove();
    }
  };

  const queueChipFlightAnimation = (actorPlayerId, amount) => {
    if (typeof actorPlayerId !== "string" || actorPlayerId.length === 0) {
      return;
    }
    const normalizedAmount = normalizeChipAmount(amount);
    if (normalizedAmount <= 0) {
      return;
    }
    chipFlightQueue = chipFlightQueue
      .catch(() => undefined)
      .then(() => runChipFlightAnimation(actorPlayerId, normalizedAmount));
  };

  const normalizeWinnerName = (value) => {
    if (typeof value !== "string") {
      return "赢家";
    }
    const trimmed = value.trim();
    if (trimmed.length <= 0) {
      return "赢家";
    }
    return trimmed.slice(0, 24);
  };

  const readTournamentWinner = (rosterPayload) => {
    if (
      !rosterPayload ||
      typeof rosterPayload !== "object" ||
      rosterPayload.roomStatus !== "in-hand" ||
      rosterPayload.street !== "complete" ||
      !Array.isArray(rosterPayload.players)
    ) {
      return null;
    }

    const normalizedPlayers = [];
    for (let index = 0; index < rosterPayload.players.length; index += 1) {
      const entry = rosterPayload.players[index];
      if (!entry || typeof entry !== "object") {
        continue;
      }
      const fallbackId = "seat:" + String(index);
      const playerId =
        typeof entry.playerId === "string" && entry.playerId.length > 0
          ? entry.playerId
          : fallbackId;
      const chips =
        typeof entry.chips === "number" && Number.isFinite(entry.chips)
          ? Math.max(0, Math.floor(entry.chips))
          : 0;
      normalizedPlayers.push({
        playerId,
        chips,
        displayName: normalizeWinnerName(entry.displayName)
      });
    }

    if (normalizedPlayers.length < 2) {
      return null;
    }

    const playersWithChips = normalizedPlayers.filter((entry) => entry.chips > 0);
    if (playersWithChips.length !== 1) {
      return null;
    }

    const winner = playersWithChips[0];
    const allOthersBusted = normalizedPlayers.every((entry) => {
      if (entry.playerId === winner.playerId) {
        return true;
      }
      return entry.chips === 0;
    });

    if (!allOthersBusted) {
      return null;
    }

    const chipSignature = normalizedPlayers
      .slice()
      .sort((left, right) => left.playerId.localeCompare(right.playerId))
      .map((entry) => entry.playerId + ":" + String(entry.chips))
      .join("|");

    return {
      winnerName: winner.displayName,
      celebrationKey: roomCode + "|" + winner.playerId + "|" + chipSignature
    };
  };

  const getWinnerCrownSvgMarkup = (gradientId) =>
    [
      '<svg class="winner-crown__svg" viewBox="0 -6 34 34" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">',
      "<defs>",
      '<linearGradient x1="50%" y1="0%" x2="50%" y2="100%" id="' + gradientId + '">',
      '<stop stop-color="#FFC923" offset="0%"></stop>',
      '<stop stop-color="#FFAD41" offset="100%"></stop>',
      "</linearGradient>",
      "</defs>",
      '<g stroke="none" stroke-width="1" fill="none" fill-rule="evenodd">',
      '<g transform="translate(-1513.000000, -2041.000000)" fill="url(#' + gradientId + ')" fill-rule="nonzero">',
      '<g transform="translate(50.000000, 1871.000000)">',
      '<path d="M1480.91651,170.219311 C1481.3389,170.433615 1481.67193,170.790192 1481.85257,171.227002 L1485.64818,180.405177 L1493.44429,170.905749 C1494.13844,170.059929 1495.39769,169.928221 1496.25688,170.61157 C1496.72686,170.98536 1497,171.548271 1497,172.143061 L1497,189.04671 C1497,190.677767 1495.65685,192 1494,192 L1466,192 C1464.34315,192 1463,190.677767 1463,189.04671 L1463,172.142612 C1463,171.055241 1463.89543,170.173752 1465,170.173752 C1465.60413,170.173752 1466.17588,170.442575 1466.55559,170.905145 L1474.35377,180.405143 L1478.1477,171.227264 C1478.54422,170.268054 1479.62151,169.783179 1480.60701,170.093228 L1480.75404,170.145737 L1480.91651,170.219311 Z"></path>',
      "</g>",
      "</g>",
      "</g>",
      "</svg>"
    ].join("");

  const startWinnerFireworks = (canvasElement) => {
    if (!(canvasElement instanceof HTMLCanvasElement)) {
      return null;
    }
    const context = canvasElement.getContext("2d");
    if (!context) {
      return null;
    }

    const reducedMotion =
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let viewportWidth = 1;
    let viewportHeight = 1;
    let devicePixelRatio = 1;
    let rafId = null;
    let previousTimestamp = performance.now();
    let spawnCooldownMs = 0;
    let active = true;
    const rockets = [];
    const particles = [];

    const randomBetween = (min, max) => Math.random() * (max - min) + min;

    const resizeCanvas = () => {
      const bounds = canvasElement.getBoundingClientRect();
      viewportWidth = Math.max(1, Math.floor(bounds.width));
      viewportHeight = Math.max(1, Math.floor(bounds.height));
      devicePixelRatio = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      canvasElement.width = Math.max(1, Math.floor(viewportWidth * devicePixelRatio));
      canvasElement.height = Math.max(1, Math.floor(viewportHeight * devicePixelRatio));
      context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      context.clearRect(0, 0, viewportWidth, viewportHeight);
    };

    const palette = [22, 36, 52, 188, 206, 284, 336];

    const createRocket = () => {
      const launchX = viewportWidth * randomBetween(0.14, 0.86);
      const launchY = viewportHeight + randomBetween(14, 38);
      const targetY = viewportHeight * randomBetween(0.16, 0.52);
      const speed = randomBetween(8.4, 11.8);
      const hue = palette[Math.floor(Math.random() * palette.length)] + randomBetween(-9, 9);
      return {
        x: launchX,
        y: launchY,
        vx: randomBetween(-0.28, 0.28),
        vy: -speed,
        gravity: randomBetween(0.048, 0.075),
        hue,
        targetY,
        trail: []
      };
    };

    const burstRocket = (rocket) => {
      const count = Math.floor(randomBetween(56, 94));
      for (let index = 0; index < count; index += 1) {
        const angle = randomBetween(0, Math.PI * 2);
        const speed = Math.pow(Math.random(), 0.34) * randomBetween(1.6, 6.9);
        particles.push({
          x: rocket.x,
          y: rocket.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: randomBetween(0.962, 0.985),
          gravity: randomBetween(0.027, 0.052),
          alpha: 1,
          decay: randomBetween(0.01, 0.02),
          size: randomBetween(1.2, 3.05),
          hue: rocket.hue + randomBetween(-20, 20),
          brightness: randomBetween(54, 78),
          trail: []
        });
      }
    };

    const drawRocket = (rocket) => {
      const trail = rocket.trail;
      if (trail.length > 1) {
        context.beginPath();
        context.moveTo(trail[0].x, trail[0].y);
        for (let index = 1; index < trail.length; index += 1) {
          context.lineTo(trail[index].x, trail[index].y);
        }
        context.strokeStyle = "hsla(" + String(rocket.hue) + ", 100%, 74%, 0.36)";
        context.lineWidth = 1.6;
        context.lineCap = "round";
        context.stroke();
      }

      context.beginPath();
      context.arc(rocket.x, rocket.y, 1.95, 0, Math.PI * 2);
      context.fillStyle = "hsla(" + String(rocket.hue) + ", 100%, 78%, 0.94)";
      context.fill();
    };

    const drawParticle = (particle) => {
      if (particle.trail.length > 1) {
        context.beginPath();
        context.moveTo(particle.trail[0].x, particle.trail[0].y);
        for (let index = 1; index < particle.trail.length; index += 1) {
          context.lineTo(particle.trail[index].x, particle.trail[index].y);
        }
        context.strokeStyle =
          "hsla(" +
          String(particle.hue) +
          ", 100%, " +
          String(particle.brightness) +
          "%, " +
          String(Math.max(0, particle.alpha * 0.28)) +
          ")";
        context.lineWidth = Math.max(0.6, particle.size * 0.56);
        context.lineCap = "round";
        context.stroke();
      }

      context.beginPath();
      context.arc(
        particle.x,
        particle.y,
        Math.max(0.45, particle.size * Math.max(0.34, particle.alpha)),
        0,
        Math.PI * 2
      );
      context.fillStyle =
        "hsla(" +
        String(particle.hue) +
        ", 100%, " +
        String(particle.brightness) +
        "%, " +
        String(Math.max(0, particle.alpha)) +
        ")";
      context.fill();
    };

    const frame = (timestamp) => {
      if (!active) {
        return;
      }

      const deltaMs = Math.min(36, Math.max(8, timestamp - previousTimestamp || 16));
      previousTimestamp = timestamp;
      const speedFactor = deltaMs / 16;

      spawnCooldownMs -= deltaMs;
      if (spawnCooldownMs <= 0) {
        rockets.push(createRocket());
        if (Math.random() > 0.7) {
          rockets.push(createRocket());
        }
        spawnCooldownMs = randomBetween(120, 260);
      }

      context.globalCompositeOperation = "source-over";
      context.fillStyle = "rgba(4, 4, 12, 0.24)";
      context.fillRect(0, 0, viewportWidth, viewportHeight);
      context.globalCompositeOperation = "lighter";

      for (let index = rockets.length - 1; index >= 0; index -= 1) {
        const rocket = rockets[index];
        rocket.vy += rocket.gravity * speedFactor;
        rocket.x += rocket.vx * speedFactor;
        rocket.y += rocket.vy * speedFactor;
        rocket.trail.push({ x: rocket.x, y: rocket.y });
        if (rocket.trail.length > 11) {
          rocket.trail.shift();
        }
        drawRocket(rocket);

        if (rocket.y <= rocket.targetY || rocket.vy >= -0.5 || rocket.y < viewportHeight * 0.08) {
          burstRocket(rocket);
          rockets.splice(index, 1);
        }
      }

      for (let index = particles.length - 1; index >= 0; index -= 1) {
        const particle = particles[index];
        particle.vx *= particle.drag;
        particle.vy = particle.vy * particle.drag + particle.gravity * speedFactor;
        particle.x += particle.vx * speedFactor;
        particle.y += particle.vy * speedFactor;
        particle.alpha -= particle.decay * speedFactor;
        particle.trail.push({ x: particle.x, y: particle.y });
        if (particle.trail.length > 9) {
          particle.trail.shift();
        }

        if (particle.alpha <= 0) {
          particles.splice(index, 1);
          continue;
        }
        drawParticle(particle);
      }

      rafId = window.requestAnimationFrame(frame);
    };

    resizeCanvas();

    if (reducedMotion) {
      context.fillStyle = "rgba(255, 218, 139, 0.22)";
      context.beginPath();
      context.arc(viewportWidth * 0.28, viewportHeight * 0.22, Math.max(20, viewportWidth * 0.08), 0, Math.PI * 2);
      context.arc(viewportWidth * 0.72, viewportHeight * 0.18, Math.max(22, viewportWidth * 0.09), 0, Math.PI * 2);
      context.arc(viewportWidth * 0.52, viewportHeight * 0.3, Math.max(18, viewportWidth * 0.07), 0, Math.PI * 2);
      context.fill();
      return () => {
        context.clearRect(0, 0, viewportWidth, viewportHeight);
      };
    }

    window.addEventListener("resize", resizeCanvas);
    rafId = window.requestAnimationFrame(frame);

    return () => {
      active = false;
      if (typeof rafId === "number") {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener("resize", resizeCanvas);
      context.clearRect(0, 0, viewportWidth, viewportHeight);
    };
  };

  const clearWinnerCelebrationLayer = () => {
    if (typeof winnerCelebrationTimeoutId === "number") {
      window.clearTimeout(winnerCelebrationTimeoutId);
    }
    winnerCelebrationTimeoutId = null;

    if (typeof winnerFireworksStop === "function") {
      winnerFireworksStop();
    }
    winnerFireworksStop = null;

    if (winnerCelebrationLayer instanceof HTMLElement) {
      winnerCelebrationLayer.remove();
    }
    winnerCelebrationLayer = null;
  };

  const createWinnerCelebrationLayer = (winnerName) => {
    const layer = document.createElement("div");
    layer.className = "winner-celebration";
    layer.setAttribute("data-testid", "winner-celebration-overlay");
    layer.setAttribute("aria-hidden", "true");

    const fireworks = document.createElement("div");
    fireworks.className = "winner-celebration__fireworks";
    const fireworksCanvas = document.createElement("canvas");
    fireworksCanvas.className = "winner-celebration__fireworks-canvas";
    fireworksCanvas.setAttribute("aria-hidden", "true");
    fireworks.appendChild(fireworksCanvas);
    layer.appendChild(fireworks);

    const crown = document.createElement("div");
    crown.className = "winner-celebration__crown";

    const title = document.createElement("span");
    title.className = "winner-crown__title";
    title.textContent = "赢家通吃";
    crown.appendChild(title);

    const crownGraphic = document.createElement("div");
    crownGraphic.className = "winner-crown__graphic";
    const gradientId = "winner-crown-gradient-" + Math.random().toString(36).slice(2, 10);
    crownGraphic.innerHTML = getWinnerCrownSvgMarkup(gradientId);

    const namePlate = document.createElement("span");
    namePlate.className = "winner-crown__name-plate";
    const name = document.createElement("span");
    name.className = "winner-crown__name";
    name.textContent = normalizeWinnerName(winnerName);
    namePlate.appendChild(name);
    crownGraphic.appendChild(namePlate);

    crown.appendChild(crownGraphic);
    layer.appendChild(crown);
    return layer;
  };

  const showWinnerCelebration = (winnerName, celebrationKey) => {
    clearWinnerCelebrationLayer();
    const layer = createWinnerCelebrationLayer(winnerName);
    document.body.appendChild(layer);
    winnerCelebrationLayer = layer;
    const fireworksCanvas = layer.querySelector(".winner-celebration__fireworks-canvas");
    winnerFireworksStop = startWinnerFireworks(fireworksCanvas) || null;
    lastWinnerCelebrationKey = celebrationKey;

    const revealLayer = () => {
      if (winnerCelebrationLayer !== layer) {
        return;
      }
      layer.classList.add("winner-celebration--visible");
    };
    window.requestAnimationFrame(revealLayer);
    window.setTimeout(revealLayer, 64);

    winnerCelebrationTimeoutId = window.setTimeout(() => {
      if (!(winnerCelebrationLayer instanceof HTMLElement)) {
        return;
      }

      const closingLayer = winnerCelebrationLayer;
      winnerCelebrationLayer = null;
      winnerCelebrationTimeoutId = null;
      if (typeof winnerFireworksStop === "function") {
        winnerFireworksStop();
      }
      winnerFireworksStop = null;
      closingLayer.classList.remove("winner-celebration--visible");
      window.setTimeout(() => {
        closingLayer.remove();
      }, 220);
    }, WINNER_CELEBRATION_DURATION_MS);
  };

  const maybeCelebrateRoomChampion = (nextRoster) => {
    const nextWinner = readTournamentWinner(nextRoster);
    if (!nextWinner) {
      return null;
    }

    if (lastWinnerCelebrationKey === nextWinner.celebrationKey) {
      return null;
    }

    showWinnerCelebration(nextWinner.winnerName, nextWinner.celebrationKey);
    return nextWinner;
  };

  const readPlayerCurrentBet = (rosterPayload, playerId) => {
    if (
      !rosterPayload ||
      typeof rosterPayload !== "object" ||
      !Array.isArray(rosterPayload.players) ||
      typeof playerId !== "string" ||
      playerId.length === 0
    ) {
      return 0;
    }
    const entry = rosterPayload.players.find(
      (playerEntry) =>
        playerEntry &&
        typeof playerEntry === "object" &&
        typeof playerEntry.playerId === "string" &&
        playerEntry.playerId === playerId
    );
    if (!entry || typeof entry.currentBet !== "number" || !Number.isFinite(entry.currentBet)) {
      return 0;
    }
    return Math.max(0, Math.floor(entry.currentBet));
  };

  const inferActionCommittedAmount = (previousRoster, nextRoster, actorPlayerId) => {
    const previousBet = readPlayerCurrentBet(previousRoster, actorPlayerId);
    const nextBet = readPlayerCurrentBet(nextRoster, actorPlayerId);
    return Math.max(0, nextBet - previousBet);
  };

  const parseCardFace = (card) => {
    if (typeof card !== "string" || card.length < 2) {
      return null;
    }

    const suitCode = card.slice(-1).toLowerCase();
    const rawRank = card.slice(0, -1).toUpperCase();
    const normalizedRank = rawRank === "10" ? "T" : rawRank;
    const suitSymbolByCode = {
      s: "♠",
      h: "♥",
      d: "♦",
      c: "♣"
    };
    const suitSymbol = suitSymbolByCode[suitCode];
    const rankIsValid = /^(A|K|Q|J|T|[2-9])$/.test(normalizedRank);

    if (!suitSymbol || !rankIsValid) {
      return null;
    }

    const rankText = normalizedRank === "T" ? "10" : normalizedRank;
    const isRed = suitCode === "h" || suitCode === "d";

    return {
      rankText,
      suitSymbol,
      colorClass: isRed ? "playing-card--red" : "playing-card--black",
      ariaLabel: rankText + suitSymbol
    };
  };

  const createFaceCardElement = (card) => {
    const face = parseCardFace(card);
    const token = document.createElement("span");
    token.className = "playing-card";

    if (!face) {
      token.classList.add("playing-card--placeholder");
      token.textContent = "--";
      return token;
    }

    token.classList.add(face.colorClass);
    token.setAttribute("aria-label", face.ariaLabel);

    const topCorner = document.createElement("span");
    topCorner.className = "playing-card__corner playing-card__corner--top";
    const topRank = document.createElement("span");
    topRank.className = "playing-card__rank";
    topRank.textContent = face.rankText;
    const topSuit = document.createElement("span");
    topSuit.className = "playing-card__suit";
    topSuit.textContent = face.suitSymbol;
    topCorner.appendChild(topRank);
    topCorner.appendChild(topSuit);

    const centerPip = document.createElement("span");
    centerPip.className = "playing-card__pip";
    centerPip.textContent = face.suitSymbol;

    const bottomCorner = document.createElement("span");
    bottomCorner.className = "playing-card__corner playing-card__corner--bottom";
    const bottomRank = document.createElement("span");
    bottomRank.className = "playing-card__rank";
    bottomRank.textContent = face.rankText;
    const bottomSuit = document.createElement("span");
    bottomSuit.className = "playing-card__suit";
    bottomSuit.textContent = face.suitSymbol;
    bottomCorner.appendChild(bottomRank);
    bottomCorner.appendChild(bottomSuit);

    token.appendChild(topCorner);
    token.appendChild(centerPip);
    token.appendChild(bottomCorner);
    return token;
  };

  const createHiddenCardElement = () => {
    const token = document.createElement("span");
    token.className = "playing-card playing-card--hidden";
    token.setAttribute("aria-hidden", "true");
    const mark = document.createElement("span");
    mark.className = "playing-card__back-mark";
    mark.textContent = "♠ ♥";
    token.appendChild(mark);
    return token;
  };

  const createEmptyCardElement = () => {
    const token = document.createElement("span");
    token.className = "playing-card playing-card--placeholder";
    token.textContent = "--";
    return token;
  };

  const setCardStrip = (container, cards, hiddenCount, options = {}) => {
    if (!(container instanceof HTMLElement)) {
      return;
    }

    const normalizedCards = Array.isArray(cards)
      ? cards.filter((entry) => typeof entry === "string")
      : [];
    const normalizedHiddenCount =
      typeof hiddenCount === "number" && hiddenCount > 0
        ? Math.floor(hiddenCount)
        : 0;
    const animateNewFaceCards = options && options.animateNewFaceCards === true;
    const dealStaggerMs =
      options && typeof options.dealStaggerMs === "number"
        ? Math.max(0, Math.floor(options.dealStaggerMs))
        : 70;
    const previousState = cardStripStateByElement.get(container) || {
      faceCards: [],
      hiddenCount: 0
    };
    const hasSameCardCount = previousState.faceCards.length === normalizedCards.length;
    const hasSameCards =
      hasSameCardCount &&
      previousState.faceCards.every((entry, index) => entry === normalizedCards[index]);
    const hasSameHiddenCount = previousState.hiddenCount === normalizedHiddenCount;

    if (hasSameCards && hasSameHiddenCount) {
      return;
    }

    container.innerHTML = "";

    if (normalizedCards.length === 0 && normalizedHiddenCount <= 0) {
      container.appendChild(createEmptyCardElement());
      cardStripStateByElement.set(container, {
        faceCards: [],
        hiddenCount: 0
      });
      return;
    }

    let revealedCardCount = 0;
    for (let index = 0; index < normalizedCards.length; index += 1) {
      const card = normalizedCards[index];
      const token = createFaceCardElement(card);
      const previousCard = previousState.faceCards[index];
      const shouldAnimate = animateNewFaceCards && previousCard !== card;
      if (shouldAnimate) {
        const dealDelayMs = revealedCardCount * dealStaggerMs;
        token.classList.add("playing-card--deal-flip");
        token.style.setProperty(
          "--deal-delay-ms",
          String(dealDelayMs) + "ms"
        );
        revealedCardCount += 1;
      }
      container.appendChild(token);
    }

    for (let index = 0; index < normalizedHiddenCount; index += 1) {
      container.appendChild(createHiddenCardElement());
    }

    cardStripStateByElement.set(container, {
      faceCards: normalizedCards.slice(),
      hiddenCount: normalizedHiddenCount
    });
  };

  const setRoleLabel = () => {
    if (roleValue) {
      roleValue.textContent = activeRole === "host" ? "房主" : "玩家";
    }
  };

  const applyRoleControls = () => {
    if (leaveButton instanceof HTMLButtonElement) {
      leaveButton.hidden = activeRole === "host";
    }
    if (startButton instanceof HTMLButtonElement) {
      startButton.hidden = activeRole !== "host";
    }
    if (resolveShowdownButton instanceof HTMLButtonElement) {
      resolveShowdownButton.hidden = activeRole !== "host";
    }
    if (completeHandButton instanceof HTMLButtonElement) {
      completeHandButton.hidden = activeRole !== "host";
    }
    if (dissolveButton instanceof HTMLButtonElement) {
      dissolveButton.hidden = activeRole !== "host";
    }
    if (blindConfigCard instanceof HTMLElement) {
      blindConfigCard.hidden = activeRole !== "host";
    }
    if (playerChipsCard instanceof HTMLElement) {
      playerChipsCard.hidden = activeRole !== "host";
    }
    if (hostDiagnosticsCard instanceof HTMLElement) {
      hostDiagnosticsCard.hidden = activeRole !== "host";
    }
    renderHostDiagnostics();
  };

  const syncLifecycleControls = () => {
    const hasRoster = !!latestRoster;
    const roomStatus =
      latestRoster && typeof latestRoster.roomStatus === "string"
        ? latestRoster.roomStatus
        : currentRoomStatus;
    const street =
      latestRoster && typeof latestRoster.street === "string"
        ? latestRoster.street
        : "lobby";
    const showdownResolved =
      !!(
        latestRoster &&
        latestRoster.showdownSummary &&
        typeof latestRoster.showdownSummary === "object"
      );
    const connectedPlayerCount =
      latestRoster && typeof latestRoster.playerCount === "number" ? latestRoster.playerCount : 0;
    const hasValidStartPlayerCount = connectedPlayerCount >= 2 && connectedPlayerCount <= 9;
    const isHost = activeRole === "host";
    const isCompleteState = roomStatus === "in-hand" && street === "complete";
    const isShowdownState = roomStatus === "in-hand" && street === "showdown";
    const restartPrompt = readRestartPrompt(latestRoster);
    const restartDecisionRequired =
      roomStatus === "in-hand" && street === "complete" && !!restartPrompt;
    const playerChipsConfigInFlight = typeof playerChipsConfigInFlightPlayerId === "string";

    if (leaveButton instanceof HTMLButtonElement) {
      leaveButton.disabled =
        roomClosed ||
        !hasRoster ||
        actionInFlight ||
        blindConfigInFlight ||
        playerChipsConfigInFlight ||
        isHost ||
        roomStatus !== "waiting";
    }

    if (startButton instanceof HTMLButtonElement) {
      startButton.textContent = restartDecisionRequired
        ? "等待重开确认"
        : isCompleteState
          ? "开始下一手"
          : "开始游戏";
      startButton.disabled =
        roomClosed ||
        !hasRoster ||
        actionInFlight ||
        blindConfigInFlight ||
        playerChipsConfigInFlight ||
        restartDecisionInFlight ||
        !isHost ||
        !hasValidStartPlayerCount ||
        restartDecisionRequired ||
        (roomStatus !== "waiting" && !isCompleteState);
    }

    if (resolveShowdownButton instanceof HTMLButtonElement) {
      resolveShowdownButton.disabled =
        roomClosed ||
        !hasRoster ||
        actionInFlight ||
        blindConfigInFlight ||
        playerChipsConfigInFlight ||
        !isHost ||
        !isShowdownState ||
        showdownResolved;
    }

    if (completeHandButton instanceof HTMLButtonElement) {
      completeHandButton.disabled =
        roomClosed ||
        !hasRoster ||
        actionInFlight ||
        blindConfigInFlight ||
        playerChipsConfigInFlight ||
        !isHost ||
        !isShowdownState ||
        !showdownResolved;
    }

    syncPlayerChipsConfigControls();
    syncRestartPromptModal();
  };

  const formatBlindSummary = (smallBlind, bigBlind) => {
    return "小盲 " + String(smallBlind) + " / 大盲 " + String(bigBlind);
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

  const parsePositiveIntegerRaw = (rawValue) => {
    if (typeof rawValue !== "string") {
      return null;
    }
    const raw = rawValue.trim();
    if (raw.length === 0) {
      return null;
    }
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      return null;
    }
    return parsed;
  };

  const isPreHandConfigurableRoster = (rosterPayload) => {
    if (!rosterPayload || typeof rosterPayload !== "object") {
      return false;
    }
    const roomStatus = rosterPayload.roomStatus;
    const street = rosterPayload.street;
    const restartPrompt = readRestartPrompt(rosterPayload);
    return roomStatus === "waiting" || (roomStatus === "in-hand" && street === "complete" && !restartPrompt);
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

    const hasRoster = !!latestRoster;
    const canConfigurePreHand = isPreHandConfigurableRoster(latestRoster);
    const playerChipsConfigInFlight = typeof playerChipsConfigInFlightPlayerId === "string";
    const canConfigure =
      hasRoster &&
      !roomClosed &&
      !actionInFlight &&
      !blindConfigInFlight &&
      !playerChipsConfigInFlight &&
      !restartDecisionInFlight &&
      canConfigurePreHand &&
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
        ? "应用中..."
        : "应用盲注";
    }

    if (blindConfigHelp) {
      if (roomClosed) {
        blindConfigHelp.textContent = "房间已关闭。";
      } else if (!hasRoster) {
        blindConfigHelp.textContent = "等待房间同步后再配置盲注。";
      } else if (!canConfigurePreHand) {
        blindConfigHelp.textContent = readRestartPrompt(latestRoster)
          ? "请先完成重开确认后再配置盲注。"
          : "手牌开始后盲注会被锁定，需等待本局结束。";
      } else if (blindConfigInFlight) {
        blindConfigHelp.textContent = "正在应用盲注...";
      } else if (playerChipsConfigInFlight) {
        blindConfigHelp.textContent = "正在应用玩家筹码，请稍候。";
      } else {
        blindConfigHelp.textContent =
          "仅房主可设置：可在开局前修改盲注，且小盲 <= 大盲。";
      }
    }
  };

  const syncPlayerChipsConfigControls = () => {
    if (!(playerChipsCard instanceof HTMLElement) || !(playerChipsList instanceof HTMLElement)) {
      return;
    }

    const isHost = activeRole === "host";
    playerChipsCard.hidden = !isHost;
    if (!isHost) {
      return;
    }

    const hasRoster = !!latestRoster;
    const canConfigurePreHand = isPreHandConfigurableRoster(latestRoster);
    const playerChipsConfigInFlight = typeof playerChipsConfigInFlightPlayerId === "string";
    const canConfigure =
      hasRoster &&
      !roomClosed &&
      !actionInFlight &&
      !blindConfigInFlight &&
      !restartDecisionInFlight &&
      !playerChipsConfigInFlight &&
      canConfigurePreHand;

    const players =
      latestRoster && Array.isArray(latestRoster.players)
        ? latestRoster
            .players
            .filter((entry) => entry && typeof entry === "object")
            .slice()
            .sort((left, right) => {
              const leftSeat = typeof left.seatIndex === "number" ? left.seatIndex : 999;
              const rightSeat = typeof right.seatIndex === "number" ? right.seatIndex : 999;
              return leftSeat - rightSeat;
            })
        : [];

    playerChipsList.innerHTML = "";
    for (const player of players) {
      const playerId =
        typeof player.playerId === "string" && player.playerId.length > 0 ? player.playerId : "";
      if (!playerId) {
        continue;
      }

      const chips =
        typeof player.chips === "number" && Number.isFinite(player.chips)
          ? Math.max(0, Math.floor(player.chips))
          : 0;
      const isConnected = player.isConnected !== false;
      const displayName =
        typeof player.displayName === "string" && player.displayName.trim().length > 0
          ? player.displayName.trim()
          : "玩家";
      const roleSuffix = player.isHost === true ? "（房主）" : "";
      const rowDisabled = !canConfigure || !isConnected;
      const rowInFlight = playerChipsConfigInFlightPlayerId === playerId;

      const row = document.createElement("div");
      row.className = "player-chips-row";
      row.setAttribute("data-player-chip-row", playerId);

      const name = document.createElement("span");
      name.className = "player-chips-row__name";
      name.setAttribute("data-connected", isConnected ? "true" : "false");
      name.textContent = displayName + roleSuffix;
      row.appendChild(name);

      const input = document.createElement("input");
      input.className = "player-chips-row__input";
      input.type = "number";
      input.min = "1";
      input.inputMode = "numeric";
      input.value = String(chips);
      input.disabled = rowDisabled;
      input.setAttribute("data-player-chip-input", playerId);
      row.appendChild(input);

      const button = document.createElement("button");
      button.className = "player-chips-row__apply";
      button.type = "button";
      button.disabled = rowDisabled;
      button.textContent = rowInFlight ? "应用中..." : "设置";
      button.setAttribute("data-player-chip-apply", playerId);
      row.appendChild(button);

      playerChipsList.appendChild(row);
    }

    if (!(playerChipsHelp instanceof HTMLElement)) {
      return;
    }

    if (roomClosed) {
      playerChipsHelp.textContent = "房间已关闭。";
    } else if (!hasRoster) {
      playerChipsHelp.textContent = "等待房间同步后再配置玩家筹码。";
    } else if (!canConfigurePreHand) {
      playerChipsHelp.textContent = readRestartPrompt(latestRoster)
        ? "请先完成重开确认后再调整玩家筹码。"
        : "仅可在开局前调整玩家筹码。";
    } else if (playerChipsConfigInFlight) {
      playerChipsHelp.textContent = "正在应用玩家筹码...";
    } else if (blindConfigInFlight) {
      playerChipsHelp.textContent = "正在应用盲注，请稍候。";
    } else if (players.length === 0) {
      playerChipsHelp.textContent = "等待玩家加入后可设置筹码。";
    } else {
      playerChipsHelp.textContent = "仅房主可设置：可在开局前为每位在线玩家设置筹码。";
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
    const revealSeatHoleCards =
      !!(
        latestRoster &&
        latestRoster.roomStatus === "in-hand" &&
        (latestRoster.street === "showdown" || latestRoster.street === "complete")
      );
    const handViewByPlayerId = new Map();
    if (latestHandView && Array.isArray(latestHandView.players)) {
      for (const entry of latestHandView.players) {
        if (
          entry &&
          typeof entry === "object" &&
          typeof entry.playerId === "string"
        ) {
          handViewByPlayerId.set(entry.playerId, entry);
        }
      }
    }

    for (const entry of normalizedPlayers) {
      const item = document.createElement("div");
      item.className = "seat-item";
      if (typeof entry.playerId === "string" && entry.playerId.length > 0) {
        item.setAttribute("data-seat-player-id", entry.playerId);
      }
      if (entry.playerId === activePlayerId) {
        item.className += " seat-item--self";
      }

      const seatIndex = typeof entry.seatIndex === "number" ? entry.seatIndex : -1;
      const seatLabel = seatIndex >= 0 ? "座位 " + String(seatIndex + 1) : "座位 ?";
      const playerName = typeof entry.displayName === "string" ? entry.displayName : "未知";
      const hostSuffix = entry.isHost === true ? "（房主）" : "";
      const disconnected = entry.isConnected === false ? "［已离开］" : "";

      const chips = typeof entry.chips === "number" ? entry.chips : 0;
      const currentBet = typeof entry.currentBet === "number" ? entry.currentBet : 0;
      const totalContribution =
        typeof entry.totalContribution === "number" ? entry.totalContribution : 0;

      let statusSuffix = "";
      if (entry.hasFolded === true) {
        statusSuffix = "已弃牌";
      } else if (entry.isAllIn === true) {
        statusSuffix = "全下";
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
        " 筹码</strong>";

      const meta = document.createElement("div");
      meta.className = "seat-meta";
      meta.textContent =
        "本轮下注：" +
        String(currentBet) +
        " | 总投入：" +
        String(totalContribution) +
        (statusSuffix ? " | " + statusSuffix : "");

      item.appendChild(head);
      item.appendChild(meta);

      const seatChipStack = document.createElement("div");
      seatChipStack.className = "chip-stack-shell chip-stack-shell--compact seat-chip-stack";
      const seatStackId =
        typeof entry.playerId === "string" && entry.playerId.length > 0
          ? "seat:" + entry.playerId
          : "seat-index:" + String(seatIndex);
      setChipStack(seatChipStack, chips, { compact: true, stackId: seatStackId });
      item.appendChild(seatChipStack);

      if (revealSeatHoleCards && typeof entry.playerId === "string") {
        const handViewPlayer = handViewByPlayerId.get(entry.playerId);
        const visibleCards =
          handViewPlayer && Array.isArray(handViewPlayer.holeCards)
            ? handViewPlayer.holeCards.filter((card) => typeof card === "string")
            : [];
        const hiddenCount =
          handViewPlayer && typeof handViewPlayer.hiddenHoleCardCount === "number"
            ? handViewPlayer.hiddenHoleCardCount
            : 0;

        if (visibleCards.length > 0 || hiddenCount > 0) {
          const cards = document.createElement("div");
          cards.className = "card-strip seat-card-strip";
          setCardStrip(cards, visibleCards, hiddenCount);
          item.appendChild(cards);
        }
      }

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
      const seatLabel = seatIndex >= 0 ? "座位 " + String(seatIndex + 1) : "座位 ?";
      const name = typeof entry.displayName === "string" ? entry.displayName : "未知";
      const hostSuffix = entry.isHost === true ? "（房主）" : "";
      const connectedSuffix = entry.isConnected === false ? "［已离开］" : "";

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
      setChipStack(potChipStack, pot, { stackId: "pot-main" });
    }

    if (turnValue) {
      if (!latestRoster || !Array.isArray(latestRoster.players)) {
        turnValue.textContent = "等待玩家加入";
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
          turnValue.textContent = "等待该座位行动";
        }
      } else {
        turnValue.textContent = "当前无人行动";
      }
    }

    const community = latestRoster && Array.isArray(latestRoster.communityCards)
      ? latestRoster.communityCards
      : [];
    setCardStrip(communityCards, community, 0, {
      animateNewFaceCards: true,
      dealStaggerMs: 140
    });

    if (
      latestHandView &&
      Array.isArray(latestHandView.holeCards) &&
      (latestRoster && latestRoster.roomStatus === "in-hand")
    ) {
      setCardStrip(holeCards, latestHandView.holeCards, 0, {
        animateNewFaceCards: true,
        dealStaggerMs: 180
      });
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
    if (resolveShowdownButton instanceof HTMLButtonElement) {
      resolveShowdownButton.disabled = disabled;
    }
    if (completeHandButton instanceof HTMLButtonElement) {
      completeHandButton.disabled = disabled;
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
    if (playerChipsList instanceof HTMLElement) {
      const chipInputs = playerChipsList.querySelectorAll("[data-player-chip-input]");
      for (const entry of chipInputs) {
        if (entry instanceof HTMLInputElement) {
          entry.disabled = disabled;
        }
      }
      const chipButtons = playerChipsList.querySelectorAll("[data-player-chip-apply]");
      for (const entry of chipButtons) {
        if (entry instanceof HTMLButtonElement) {
          entry.disabled = disabled;
        }
      }
    }
    if (restartLeaveButton instanceof HTMLButtonElement) {
      restartLeaveButton.disabled = disabled;
    }
    if (restartConfirmButton instanceof HTMLButtonElement) {
      restartConfirmButton.disabled = disabled;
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

  const setTurnHighlights = (enabled) => {
    if (tableCard instanceof HTMLElement) {
      tableCard.classList.toggle("table-card--active-turn", enabled);
    }
    if (!(actionBarCard instanceof HTMLElement)) {
      return;
    }
    actionBarCard.classList.toggle("action-card--active-turn", enabled);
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

    setTurnHighlights(false);

    if (roomClosed || actionInFlight || !latestRoster) {
      disableActionControls(true);
      if (actionHelp) {
        actionHelp.textContent = roomClosed
          ? "房间已关闭。"
          : "等待房间同步后即可操作。";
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
        actionHelp.textContent = "手牌开始后行动栏才会启用。";
      }
      return;
    }

    if (latestRoster.street === "showdown") {
      disableActionControls(true);
      if (actionHelp) {
        actionHelp.textContent = "摊牌中，等待房主结算结果。";
      }
      return;
    }

    if (latestRoster.street === "complete") {
      disableActionControls(true);
      if (actionHelp) {
        actionHelp.textContent = readRestartPrompt(latestRoster)
          ? "本局已完成，等待全体玩家确认重开或离开。"
          : "本局已完成，等待房主开始下一手。";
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
    setTurnHighlights(canAct);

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
        actionHelp.textContent = "还没轮到你行动。";
      } else if (highestBet === 0) {
        actionHelp.textContent =
          "当前无人下注。可选择过牌/弃牌/全下，或输入 >= " +
          String(minimumBetTarget) +
          " 进行下注。";
      } else {
        actionHelp.textContent =
          "需跟注：" +
          String(toCall) +
          "。加注目标需 >= " +
          String(minimumRaiseTarget) +
          ".";
      }
    }
  };

  const applyRosterPayload = (payload) => {
    latestRoster = payload;
    if (!readTournamentWinner(payload)) {
      lastWinnerCelebrationKey = "";
    }

    if (payload && typeof payload.playerCount === "number" && playerCountValue) {
      playerCountValue.textContent = String(payload.playerCount);
    }

    if (payload && typeof payload.roomStatus === "string") {
      setStatus(payload.roomStatus);
    }

    const players = payload && Array.isArray(payload.players) ? payload.players : [];
    renderRoster(players);
    renderTable();
    syncBlindConfigControls();
    syncActionControls();
    syncLifecycleControls();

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
        syncLifecycleControls();
        writeSessionToUrl();
      }
    }

    return maybeCelebrateRoomChampion(payload);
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
      throw buildSafeServerError(payload, "无法加载你的底牌。");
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
    clearWinnerCelebrationLayer();
    applyRosterPayload(payload);
    setStatus("dissolved");
    setEventMessage("房间已由房主解散。");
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
      const fallbackMessage = "无法恢复当前玩家会话。";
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
      throw new Error("重连响应缺少会话字段。");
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
      playerValue.textContent = activeDisplayName || "未知";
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
        const previousRoster = latestRoster;
        const championCelebration = applyRosterPayload(payload);
        if (payload && payload.roomStatus === "in-hand") {
          refreshHandView().catch((error) => {
            const message =
              error instanceof Error ? error.message : "无法刷新底牌信息。";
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
        const changedPlayerId =
          payload && typeof payload.changedPlayerId === "string" ? payload.changedPlayerId : "";
        const eventType = payload && typeof payload.eventType === "string" ? payload.eventType : "sync";
        const actionType =
          payload && typeof payload.actionType === "string" ? payload.actionType : "";
        const amountCommittedFromPayload =
          payload && typeof payload.amountCommitted === "number" ? payload.amountCommitted : null;
        const inferredAmountCommitted = inferActionCommittedAmount(
          previousRoster,
          payload,
          changedPlayerId
        );
        const resolvedAmountCommitted =
          typeof amountCommittedFromPayload === "number" && amountCommittedFromPayload > 0
            ? amountCommittedFromPayload
            : inferredAmountCommitted;
        const shouldAnimateAction =
          CHIP_ACTION_TYPES_WITH_FLIGHT.has(actionType) ||
          (actionType.length === 0 && resolvedAmountCommitted > 0);

        if (
          eventType === "action" &&
          changedPlayerId &&
          shouldAnimateAction
        ) {
          queueChipFlightAnimation(changedPlayerId, resolvedAmountCommitted);
        }

        if (championCelebration) {
          setEventMessage(championCelebration.winnerName + " 赢得了所有玩家的筹码！");
        } else if (eventType === "join" && changedName) {
          setEventMessage(changedName + " 加入了房间。");
        } else if (eventType === "leave" && changedName) {
          setEventMessage(changedName + " 离开了房间。");
        } else if (eventType === "disconnect" && changedName) {
          setEventMessage(changedName + " 已断线（已自动弃牌/坐出）。");
        } else if (eventType === "reconnect" && changedName) {
          setEventMessage(changedName + " 已重连。");
        } else if (eventType === "start") {
          setEventMessage("房主已开始游戏。");
        } else if (eventType === "action" && changedName) {
          setEventMessage(changedName + " 已行动。");
        } else if (eventType === "restart" && changedName) {
          setEventMessage(changedName + " 已确认重开。");
        } else if (eventType === "restart") {
          setEventMessage("重开确认状态已更新。");
        } else if (eventType === "showdown") {
          setEventMessage("摊牌结果已同步。");
        } else if (eventType === "phase") {
          setEventMessage("牌局阶段已推进。");
        } else {
          setEventMessage("玩家列表已同步。");
        }

        clearError();
      } catch {
        showError("收到的玩家列表数据无效。", {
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
        showError("收到的房间关闭事件数据无效。", {
          category: "transport",
          code: "STREAM_PAYLOAD_INVALID"
        });
      }
    });

    stream.addEventListener("error", () => {
      if (!roomClosed) {
        const safeTransportMessage =
          SAFE_ERROR_MESSAGE_BY_CODE.STREAM_INTERRUPTED ??
          "实时连接已中断，正在等待重连...";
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
        showError("请先输入有效的目标金额。");
        syncActionControls();
        return;
      }
      requestBody.amount = parsedAmount;
    }

    actionInFlight = true;
    clearError();
    syncActionControls();
    syncLifecycleControls();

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
        const fallbackMessage = "无法执行该操作。";
        throw buildSafeServerError(payload, fallbackMessage);
      }

      applyRosterPayload(payload);
      await refreshHandView();
      setEventMessage("已发送操作：" + actionType + "。");
    } catch (error) {
      const message = error instanceof Error ? error.message : "执行操作时发生未知错误。";
      showError(message, {
        category: "game",
        code: readErrorCode(error)
      });
    } finally {
      actionInFlight = false;
      syncActionControls();
      syncLifecycleControls();
    }
  };

  const applyBlindConfig = async () => {
    if (roomClosed || activeRole !== "host") {
      return;
    }

    if (!latestRoster || !isPreHandConfigurableRoster(latestRoster)) {
      showError("盲注只能在手牌开始前修改。", {
        category: "game",
        code: "ROOM_NOT_WAITING"
      });
      syncBlindConfigControls();
      syncPlayerChipsConfigControls();
      return;
    }

    if (typeof playerChipsConfigInFlightPlayerId === "string") {
      showError("正在设置玩家筹码，请稍后再试。", {
        category: "game",
        code: "ROOM_NOT_WAITING"
      });
      syncBlindConfigControls();
      syncPlayerChipsConfigControls();
      return;
    }

    const smallBlind = parseBlindInput(blindSmallInput);
    const bigBlind = parseBlindInput(blindBigInput);

    if (smallBlind === null || bigBlind === null) {
      showError("盲注必须是正整数。", {
        category: "game",
        code: "BLIND_VALUE_INVALID"
      });
      syncBlindConfigControls();
      syncPlayerChipsConfigControls();
      return;
    }

    if (smallBlind > bigBlind) {
      showError("小盲必须小于或等于大盲。", {
        category: "game",
        code: "BLIND_VALUE_INVALID"
      });
      syncBlindConfigControls();
      syncPlayerChipsConfigControls();
      return;
    }

    blindConfigInFlight = true;
    clearError();
    syncBlindConfigControls();
    syncPlayerChipsConfigControls();
    syncLifecycleControls();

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
        const fallbackMessage = "无法更新盲注。";
        throw buildSafeServerError(payload, fallbackMessage);
      }

      applyRosterPayload(payload);
      blindInputsDirty = false;
      setEventMessage("盲注已更新。");
    } catch (error) {
      const message = error instanceof Error ? error.message : "更新盲注时发生未知错误。";
      showError(message, {
        category: "game",
        code: readErrorCode(error)
      });
    } finally {
      blindConfigInFlight = false;
      syncBlindConfigControls();
      syncPlayerChipsConfigControls();
      syncLifecycleControls();
    }
  };

  const applyPlayerChipConfig = async (targetPlayerId, rawChips) => {
    if (roomClosed || activeRole !== "host") {
      return;
    }

    if (typeof targetPlayerId !== "string" || targetPlayerId.length <= 0) {
      showError("目标玩家无效。", {
        category: "game",
        code: "TARGET_PLAYER_NOT_FOUND"
      });
      syncPlayerChipsConfigControls();
      return;
    }

    if (!latestRoster || !isPreHandConfigurableRoster(latestRoster)) {
      showError("筹码只能在开局前调整。", {
        category: "game",
        code: "ROOM_NOT_WAITING"
      });
      syncPlayerChipsConfigControls();
      return;
    }

    const chips = parsePositiveIntegerRaw(rawChips);
    if (chips === null) {
      showError("筹码必须是正整数。", {
        category: "game",
        code: "CHIPS_VALUE_INVALID"
      });
      syncPlayerChipsConfigControls();
      return;
    }

    playerChipsConfigInFlightPlayerId = targetPlayerId;
    clearError();
    syncBlindConfigControls();
    syncPlayerChipsConfigControls();
    syncLifecycleControls();

    try {
      const response = await fetch(apiBaseUrl + "/api/rooms/player-chips", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          roomCode,
          actorPlayerId: activePlayerId,
          targetPlayerId,
          chips
        })
      });

      let payload = {};
      try {
        payload = await response.json();
      } catch {
        payload = {};
      }

      if (!response.ok) {
        const fallbackMessage = "无法更新玩家筹码。";
        throw buildSafeServerError(payload, fallbackMessage);
      }

      applyRosterPayload(payload);
      const updatedPlayer =
        payload &&
        Array.isArray(payload.players)
          ? payload.players.find(
              (entry) =>
                entry &&
                typeof entry === "object" &&
                typeof entry.playerId === "string" &&
                entry.playerId === targetPlayerId
            )
          : null;
      const updatedName =
        updatedPlayer &&
        typeof updatedPlayer.displayName === "string" &&
        updatedPlayer.displayName.trim().length > 0
          ? updatedPlayer.displayName.trim()
          : "玩家";
      setEventMessage(updatedName + " 的筹码已更新。");
    } catch (error) {
      const message = error instanceof Error ? error.message : "更新玩家筹码时发生未知错误。";
      showError(message, {
        category: "game",
        code: readErrorCode(error)
      });
    } finally {
      playerChipsConfigInFlightPlayerId = null;
      syncBlindConfigControls();
      syncPlayerChipsConfigControls();
      syncLifecycleControls();
    }
  };

  if (!/^\\d{6}$/.test(roomCode)) {
    showError("房间码缺失或格式无效。", {
      category: "transport",
      code: "ROOM_CODE_INVALID"
    });
    setControlsDisabled(true);
    return;
  }

  if (!reconnectToken) {
    showError("重连令牌缺失。", {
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
    playerValue.textContent = activeDisplayName || "未知";
  }
  setRoleLabel();
  applyRoleControls();
  setStatus("waiting");
  renderTable();
  syncBlindConfigControls();
  syncPlayerChipsConfigControls();
  syncActionControls();
  syncLifecycleControls();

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

  if (playerChipsList instanceof HTMLElement) {
    playerChipsList.addEventListener("click", async (event) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const button = target.closest("[data-player-chip-apply]");
      if (!(button instanceof HTMLButtonElement)) {
        return;
      }

      const row = button.closest("[data-player-chip-row]");
      if (!(row instanceof HTMLElement)) {
        return;
      }
      const targetPlayerId = row.getAttribute("data-player-chip-row") ?? "";
      const input = row.querySelector("[data-player-chip-input]");
      if (!(input instanceof HTMLInputElement)) {
        return;
      }
      await applyPlayerChipConfig(targetPlayerId, input.value);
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

  const leaveCurrentRoom = async (fromRestartModal = false) => {
    if (roomClosed) {
      return;
    }
    clearError();
    if (leaveButton instanceof HTMLButtonElement) {
      leaveButton.disabled = true;
      leaveButton.textContent = "正在离开...";
    }
    if (restartLeaveButton instanceof HTMLButtonElement) {
      restartLeaveButton.disabled = true;
      restartLeaveButton.textContent = "离开中...";
    }
    if (fromRestartModal) {
      restartDecisionInFlight = true;
      syncRestartPromptModal();
    }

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
        const fallbackMessage = "无法离开房间。";
        throw buildSafeServerError(payload, fallbackMessage);
      }

      applyRosterPayload(payload);
      latestHandView = null;
      setEventMessage("你已离开房间。");
      clearWinnerCelebrationLayer();
      roomClosed = true;

      if (stream) {
        stream.close();
        stream = null;
      }

      setControlsDisabled(true);
      if (leaveButton instanceof HTMLButtonElement) {
        leaveButton.textContent = "已离开";
      }
      if (restartLeaveButton instanceof HTMLButtonElement) {
        restartLeaveButton.textContent = "已离开";
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "离开房间时发生未知错误。";
      showError(message, {
        category: "game",
        code: readErrorCode(error)
      });
      if (leaveButton instanceof HTMLButtonElement) {
        leaveButton.textContent = "离开房间";
      }
      if (restartLeaveButton instanceof HTMLButtonElement) {
        restartLeaveButton.textContent = "离开房间";
      }
      syncLifecycleControls();
      syncRestartPromptModal();
    } finally {
      if (fromRestartModal) {
        restartDecisionInFlight = false;
      }
    }
  };

  const submitRestartDecision = async () => {
    if (roomClosed || !latestRoster) {
      return;
    }

    const restartPrompt = readRestartPrompt(latestRoster);
    if (!restartPrompt || !restartPrompt.requiredPlayerIds.includes(activePlayerId)) {
      syncRestartPromptModal();
      return;
    }

    clearError();
    restartDecisionInFlight = true;
    syncLifecycleControls();
    syncRestartPromptModal();

    try {
      const response = await fetch(apiBaseUrl + "/api/rooms/restart", {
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
        const fallbackMessage = "无法确认重开。";
        throw buildSafeServerError(payload, fallbackMessage);
      }

      applyRosterPayload(payload);
      await refreshHandView();
      const restartApplied = payload && payload.restartApplied === true;
      setEventMessage(restartApplied ? "全员已确认重开，可开始下一手。" : "已确认重开，等待其他玩家。");
    } catch (error) {
      const message = error instanceof Error ? error.message : "确认重开时发生未知错误。";
      showError(message, {
        category: "game",
        code: readErrorCode(error)
      });
    } finally {
      restartDecisionInFlight = false;
      syncLifecycleControls();
      syncRestartPromptModal();
    }
  };

  if (leaveButton instanceof HTMLButtonElement) {
    leaveButton.addEventListener("click", async () => {
      await leaveCurrentRoom(false);
    });
  }

  if (restartLeaveButton instanceof HTMLButtonElement) {
    restartLeaveButton.addEventListener("click", async () => {
      await leaveCurrentRoom(true);
    });
  }

  if (restartConfirmButton instanceof HTMLButtonElement) {
    restartConfirmButton.addEventListener("click", async () => {
      await submitRestartDecision();
    });
  }

  if (startButton instanceof HTMLButtonElement) {
    startButton.addEventListener("click", async () => {
      if (roomClosed) {
        return;
      }

      const startingNextHand =
        !!(latestRoster && latestRoster.roomStatus === "in-hand" && latestRoster.street === "complete");
      clearError();
      startButton.disabled = true;
      startButton.textContent = startingNextHand ? "正在开始下一手..." : "正在开始...";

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
          const fallbackMessage = "无法开始游戏。";
          throw buildSafeServerError(payload, fallbackMessage);
        }

        applyRosterPayload(payload);
        await refreshHandView();
        setEventMessage(startingNextHand ? "房主已开始下一手。" : "房主已开始游戏。");
      } catch (error) {
        const message = error instanceof Error ? error.message : "开始游戏时发生未知错误。";
        showError(message, {
          category: "game",
          code: readErrorCode(error)
        });
      } finally {
        syncLifecycleControls();
      }
    });
  }

  if (resolveShowdownButton instanceof HTMLButtonElement) {
    resolveShowdownButton.addEventListener("click", async () => {
      if (roomClosed) {
        return;
      }

      if (
        !latestRoster ||
        latestRoster.roomStatus !== "in-hand" ||
        latestRoster.street !== "showdown"
      ) {
        syncLifecycleControls();
        return;
      }

      clearError();
      resolveShowdownButton.disabled = true;
      resolveShowdownButton.textContent = "结算中...";

      try {
        const response = await fetch(apiBaseUrl + "/api/rooms/resolve-showdown", {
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
          const fallbackMessage = "无法结算摊牌。";
          throw buildSafeServerError(payload, fallbackMessage);
        }

        applyRosterPayload(payload);
        await refreshHandView();
        setEventMessage("摊牌结果已结算。");
      } catch (error) {
        const message = error instanceof Error ? error.message : "结算摊牌时发生未知错误。";
        showError(message, {
          category: "game",
          code: readErrorCode(error)
        });
      } finally {
        resolveShowdownButton.textContent = "结算摊牌";
        syncLifecycleControls();
      }
    });
  }

  if (completeHandButton instanceof HTMLButtonElement) {
    completeHandButton.addEventListener("click", async () => {
      if (roomClosed) {
        return;
      }

      if (
        !latestRoster ||
        latestRoster.roomStatus !== "in-hand" ||
        latestRoster.street !== "showdown"
      ) {
        syncLifecycleControls();
        return;
      }

      clearError();
      completeHandButton.disabled = true;
      completeHandButton.textContent = "处理中...";

      try {
        const response = await fetch(apiBaseUrl + "/api/rooms/advance-phase", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            roomCode,
            actorPlayerId: activePlayerId,
            expectedCurrentStreet: "showdown"
          })
        });

        let payload = {};
        try {
          payload = await response.json();
        } catch {
          payload = {};
        }

        if (!response.ok) {
          const fallbackMessage = "无法完成本局。";
          throw buildSafeServerError(payload, fallbackMessage);
        }

        applyRosterPayload(payload);
        await refreshHandView();
        setEventMessage("本局已完成，可开始下一手。");
      } catch (error) {
        const message = error instanceof Error ? error.message : "完成本局时发生未知错误。";
        showError(message, {
          category: "game",
          code: readErrorCode(error)
        });
      } finally {
        completeHandButton.textContent = "完成本局";
        syncLifecycleControls();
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
      dissolveButton.textContent = "正在解散...";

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
          const fallbackMessage = "无法解散房间。";
          throw buildSafeServerError(payload, fallbackMessage);
        }

        handleRoomClosed(payload);
        window.setTimeout(() => {
          window.location.assign("/");
        }, 200);
      } catch (error) {
        const message = error instanceof Error ? error.message : "解散房间时发生未知错误。";
        showError(message, {
          category: "game",
          code: readErrorCode(error)
        });
        if (!roomClosed) {
          setControlsDisabled(false);
          dissolveButton.textContent = "解散房间";
          syncBlindConfigControls();
          syncActionControls();
          syncLifecycleControls();
        }
      }
    });
  }

  const initialize = async () => {
    clearError();
    setEventMessage("正在恢复会话...");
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
        setEventMessage("已重连到原有座位。");
      } else {
        setEventMessage("会话已同步。");
      }

      if (!roomClosed) {
        setControlsDisabled(false);
        syncBlindConfigControls();
        syncActionControls();
        syncLifecycleControls();
      }
      openStream();
    } catch (error) {
      const message = error instanceof Error ? error.message : "重连时发生未知错误。";
      showError(message, {
        category: "transport",
        code: readErrorCode(error)
      });
      setEventMessage("重连失败。");
      setControlsDisabled(true);
    }
  };

  initialize();
})();
</script>`;

  return htmlLayout({
    title: "房间等待区",
    route: "room",
    subtitle: "实时同步房间，支持手牌桌面信息与单手操作行动栏。",
    body: `
      <section class="result-card" data-testid="room-live-card">
        <h2>房间状态</h2>
        <div class="result-row"><span>房间码</span> <code data-testid="room-code-value">------</code></div>
        <div class="result-row"><span>当前玩家</span> <strong data-testid="room-player-value">-</strong></div>
        <div class="result-row"><span>身份</span> <strong data-testid="room-role-value">-</strong></div>
        <div class="result-row"><span>房间状态</span> <strong data-testid="room-status-value">等待中</strong></div>
        <div class="result-row"><span>在线人数</span> <strong data-testid="room-player-count">-</strong></div>
        <div class="result-row"><span>最近事件</span> <strong data-testid="room-last-event">等待同步...</strong></div>
        <ul class="roster-list" data-testid="room-live-roster"></ul>
      </section>

      <section class="result-card" data-testid="host-diagnostics-card">
        <h2>房主诊断</h2>
        <p class="tip" data-testid="host-diagnostics-empty">当前房主会话暂无运行时错误。</p>
        <ul class="roster-list" data-testid="host-diagnostics-list"></ul>
      </section>

      <section class="result-card" data-testid="blind-config-card">
        <h2>盲注设置</h2>
        <div class="result-row"><span>当前盲注</span> <strong data-testid="blind-current-value">小盲 10 / 大盲 20</strong></div>
        <div class="action-row">
          <input
            type="number"
            min="1"
            inputmode="numeric"
            placeholder="小盲"
            data-testid="blind-small-input"
          />
          <input
            type="number"
            min="1"
            inputmode="numeric"
            placeholder="大盲"
            data-testid="blind-big-input"
          />
        </div>
        <button class="ghost" type="button" data-testid="blind-apply-submit">应用盲注</button>
        <p class="tip" data-testid="blind-config-help">仅房主可设置：盲注必须为正整数，且小盲 &lt;= 大盲。</p>
      </section>

      <section class="result-card" data-testid="player-chips-card">
        <h2>玩家筹码设置</h2>
        <div class="player-chips-list" data-testid="player-chips-list"></div>
        <p class="tip" data-testid="player-chips-help">仅房主可设置：可在开局前为每位玩家设置筹码。</p>
      </section>

      <section class="table-card" data-testid="inhand-table-card">
        <h2>
          牌桌
          <span class="street-pill" data-testid="table-street-value">大厅</span>
        </h2>
        <div class="table-row table-row--pot">
          <span>底池</span>
          <span class="table-pot-visual">
            <strong data-testid="table-pot-value">0</strong>
            <span class="chip-stack-shell chip-stack-shell--pot" data-testid="table-pot-chips" aria-label="筹码堆（总筹码 0）">
              <span class="chip-stack-empty">无筹码</span>
            </span>
          </span>
        </div>
        <div class="table-row"><span>当前行动玩家</span> <strong data-testid="table-turn-value">等待玩家加入</strong></div>
        <div class="table-row"><span>公共牌</span></div>
        <div class="card-strip" data-testid="table-community-cards"></div>
        <div class="table-row"><span>你的底牌</span></div>
        <div class="card-strip" data-testid="table-hole-cards"></div>
        <div class="seat-grid" data-testid="table-seat-grid"></div>
      </section>

      <section class="action-card" data-testid="action-bar-card">
        <h2>行动栏</h2>
        <p class="action-help" data-testid="action-bar-help">手牌开始后行动栏才会启用。</p>
        <div class="action-row">
          <input
            type="number"
            min="1"
            inputmode="numeric"
            placeholder="下注/加注目标金额"
            data-testid="action-amount-input"
          />
        </div>
        <div class="action-grid">
          <button class="action-btn" type="button" data-testid="action-fold">弃牌</button>
          <button class="action-btn" type="button" data-testid="action-check">过牌</button>
          <button class="action-btn action-btn--primary" type="button" data-testid="action-call">跟注</button>
          <button class="action-btn" type="button" data-testid="action-bet">下注</button>
          <button class="action-btn" type="button" data-testid="action-raise">加注</button>
          <button class="action-btn action-btn--primary" type="button" data-testid="action-all-in">全下</button>
        </div>
      </section>

      <div class="restart-modal" data-testid="restart-decision-modal" hidden>
        <section class="restart-modal__card" role="dialog" aria-modal="true" aria-labelledby="restart-modal-title">
          <span class="restart-modal__badge">牌桌提示</span>
          <h3 class="restart-modal__title" id="restart-modal-title" data-testid="restart-modal-title">本桌已无法继续</h3>
          <p class="restart-modal__copy" data-testid="restart-modal-copy">
            当前牌桌无法继续，请全体在线玩家确认重开或离开。
          </p>
          <p class="restart-modal__meter" data-testid="restart-modal-meter">重开确认进度：0/0</p>
          <div class="restart-modal__actions">
            <button class="restart-modal__btn" type="button" data-testid="restart-modal-leave">离开房间</button>
            <button class="restart-modal__btn restart-modal__btn--primary" type="button" data-testid="restart-modal-confirm">同意重开</button>
          </div>
        </section>
      </div>

      <button class="ghost" type="button" data-testid="start-game-submit">开始游戏</button>
      <button class="ghost" type="button" data-testid="resolve-showdown-submit">结算摊牌</button>
      <button class="ghost" type="button" data-testid="complete-hand-submit">完成本局</button>
      <button class="ghost" type="button" data-testid="dissolve-room-submit">解散房间</button>
      <button class="ghost" type="button" data-testid="leave-room-submit">离开房间</button>
      <p class="inline-error" data-testid="room-live-error" hidden></p>
      <a class="alt-link" href="/" data-testid="back-lobby-link">← 返回大厅</a>
    `,
    script
  });
}

function notFoundPage(): string {
  return htmlLayout({
    title: "页面不存在",
    route: "lobby",
    subtitle: "该路由不在大厅应用范围内。",
    body: `
      <a class="button-link" href="/" data-testid="go-lobby">回到大厅</a>
    `
  });
}

const server = createServer((req, res) => {
  if (!req.url) {
    res.statusCode = 400;
    res.end("请求错误");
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
    res.end("请求方法不允许");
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
