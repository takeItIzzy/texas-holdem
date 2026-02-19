import { createServer } from "node:http";

import { BACKEND_BROADCAST_EVENTS } from "./contracts-consumer.ts";
import { RoomCreationError, RoomJoinError, createRoomStore } from "./room-store.ts";

const host = process.env.HOST ?? "0.0.0.0";
const port = Number(process.env.PORT ?? 4174);
const roomStore = createRoomStore();
const MAX_JSON_BODY_BYTES = 16 * 1024;

function setApiCorsHeaders(res: import("node:http").ServerResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function sendJson(
  res: import("node:http").ServerResponse,
  statusCode: number,
  payload: Record<string, unknown>,
  useCors = false
): void {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (useCors) {
    setApiCorsHeaders(res);
  }
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: import("node:http").IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let body = "";
    let bytes = 0;

    req.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_JSON_BODY_BYTES) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      body += chunk;
    });

    req.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });

    req.on("error", (error) => {
      reject(error);
    });
  });
}

function mapRoomErrorToStatus(error: RoomCreationError | RoomJoinError): number {
  const statusByCode: Record<string, number> = {
    DISPLAY_NAME_REQUIRED: 400,
    DISPLAY_NAME_TOO_LONG: 400,
    ROOM_CODE_INVALID: 400,
    ROOM_NOT_FOUND: 404,
    ROOM_FULL: 409,
    ROOM_CODE_EXHAUSTED: 503
  };

  return statusByCode[error.code] ?? 500;
}

const server = createServer(async (req, res) => {
  if (!req.url) {
    sendJson(res, 400, { error: "bad request" });
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host ?? `${host}:${port}`}`);
  const method = req.method ?? "GET";

  if (url.pathname === "/healthz") {
    sendJson(res, 200, {
      status: "ok",
      transport: "socket.io-ready",
      knownBroadcastEvents: BACKEND_BROADCAST_EVENTS.length,
      activeRooms: roomStore.getRoomCount()
    });
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    if (method === "OPTIONS") {
      res.statusCode = 204;
      setApiCorsHeaders(res);
      res.end();
      return;
    }

    if (method === "POST" && (url.pathname === "/api/rooms" || url.pathname === "/api/rooms/join")) {
      try {
        const body = await readJsonBody(req);
        if (!body || typeof body !== "object") {
          sendJson(res, 400, { error: "Request body must be a JSON object." }, true);
          return;
        }

        if (url.pathname === "/api/rooms") {
          const { displayName } = body as { displayName?: unknown };
          if (typeof displayName !== "string") {
            sendJson(res, 400, { error: "displayName must be a string." }, true);
            return;
          }

          const result = roomStore.createRoom(displayName);
          sendJson(res, 201, result, true);
          return;
        }

        const { displayName, roomCode } = body as {
          displayName?: unknown;
          roomCode?: unknown;
        };

        if (typeof displayName !== "string") {
          sendJson(res, 400, { error: "displayName must be a string." }, true);
          return;
        }

        if (typeof roomCode !== "string") {
          sendJson(res, 400, { error: "roomCode must be a string." }, true);
          return;
        }

        const result = roomStore.joinRoom(displayName, roomCode);
        sendJson(res, 200, result, true);
        return;
      } catch (error) {
        if (error instanceof RoomCreationError || error instanceof RoomJoinError) {
          sendJson(
            res,
            mapRoomErrorToStatus(error),
            { error: error.message, code: error.code },
            true
          );
          return;
        }

        if (error instanceof Error && error.message === "INVALID_JSON") {
          sendJson(res, 400, { error: "Invalid JSON body." }, true);
          return;
        }

        if (error instanceof Error && error.message === "BODY_TOO_LARGE") {
          sendJson(res, 413, { error: "Request body is too large." }, true);
          return;
        }

        sendJson(res, 500, { error: "Unexpected server error while processing room request." }, true);
        return;
      }
    }

    sendJson(res, 404, { error: "API route not found." }, true);
    return;
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end("Texas Holdem backend workspace bootstrap is running.");
});

server.listen(port, host, () => {
  console.log(`backend dev server listening on http://${host}:${port}`);
});
