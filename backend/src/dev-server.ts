import { createServer } from "node:http";

import { BACKEND_BROADCAST_EVENTS } from "./contracts-consumer.ts";

const host = process.env.HOST ?? "0.0.0.0";
const port = Number(process.env.PORT ?? 4174);

const server = createServer((req, res) => {
  if (!req.url) {
    res.statusCode = 400;
    res.end("bad request");
    return;
  }

  if (req.url === "/healthz") {
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(
      JSON.stringify({
        status: "ok",
        transport: "socket.io-ready",
        knownBroadcastEvents: BACKEND_BROADCAST_EVENTS.length
      })
    );
    return;
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end("Texas Holdem backend workspace bootstrap is running.");
});

server.listen(port, host, () => {
  console.log(`backend dev server listening on http://${host}:${port}`);
});
