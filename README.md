# Texas Holdem Party Local Web App

## Local-only mode

This project is intentionally local-only and not deployment-oriented. Run it on a host machine for a temporary party session on the same LAN. Do not treat this repository as a production deployment target.

## Host setup

1. Install dependencies:

```bash
npm install
```

2. Start frontend and backend together:

```bash
npm run dev
```

3. Confirm local health endpoints:

```bash
curl -fsS http://127.0.0.1:4174/healthz
curl -fsS http://127.0.0.1:5173/healthz
```

## Guest join on LAN

1. Keep `npm run dev` running on the host.
2. Share the frontend LAN URL printed at startup (for example `http://192.168.x.x:5173`).
3. Guests open that URL in a mobile browser.
4. Host creates a room and shares the six-digit room key.
5. Guests join with the room key.

## Required open ports

- `5173/tcp`: frontend URL used by host and guests.
- `4174/tcp`: backend API used by frontend clients.

If guests cannot connect, allow inbound TCP traffic to both ports on the host firewall.

## Stop commands

Use `Ctrl+C` in the terminal where `npm run dev` is running. The orchestrator traps `SIGINT` and shuts down both frontend and backend child processes.

## Deterministic verification

Run this shell-based check to verify the operator runbook and startup behavior:

```bash
npm run verify:f020
```
