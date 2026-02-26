import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";

import { BACKEND_BROADCAST_EVENTS } from "./contracts-consumer.ts";
import {
  RoomActionError,
  RoomBlindConfigError,
  RoomChipConfigError,
  RoomCreationError,
  RoomDisconnectError,
  RoomHandStateError,
  RoomHostControlError,
  RoomJoinError,
  RoomLeaveError,
  RoomRestartDecisionError,
  RoomReconnectError,
  createRoomStore
} from "./room-store.ts";
import { JoinAttemptThrottle } from "./join-attempt-throttle.ts";

const host = process.env.HOST ?? "0.0.0.0";
const port = Number(process.env.PORT ?? 4174);
const roomStore = createRoomStore();
const MAX_JSON_BODY_BYTES = 16 * 1024;
const DEFAULT_ROOM_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const DEFAULT_ROOM_CLEANUP_INTERVAL_MS = 60 * 1000;
const DEFAULT_JOIN_INVALID_ATTEMPT_LIMIT = 5;
const DEFAULT_JOIN_INVALID_WINDOW_MS = 60 * 1000;
const DEFAULT_JOIN_INVALID_BLOCK_MS = 60 * 1000;

const streamSubscribersByRoomCode = new Map<string, Set<ServerResponse>>();
const streamCountByRoomActorKey = new Map<string, number>();
const OBSERVABILITY_LOG_PREFIX = "[backend-observe]";

function logObservability(
  level: "info" | "warn" | "error",
  event: string,
  metadata: Record<string, unknown>
): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...metadata
  };
  const line = `${OBSERVABILITY_LOG_PREFIX} ${JSON.stringify(payload)}`;
  if (level === "error") {
    console.error(line);
    return;
  }
  if (level === "warn") {
    console.warn(line);
    return;
  }
  console.log(line);
}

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

function parseNonNegativeIntegerEnv(name: string, fallbackValue: number): number {
  const rawValue = process.env[name];
  if (!rawValue) {
    return fallbackValue;
  }

  const parsedValue = Number(rawValue);
  if (!Number.isFinite(parsedValue) || parsedValue < 0) {
    return fallbackValue;
  }

  return Math.floor(parsedValue);
}

const roomIdleTimeoutMs = parseNonNegativeIntegerEnv(
  "ROOM_IDLE_TIMEOUT_MS",
  DEFAULT_ROOM_IDLE_TIMEOUT_MS
);
const roomCleanupIntervalMs = parseNonNegativeIntegerEnv(
  "ROOM_CLEANUP_INTERVAL_MS",
  DEFAULT_ROOM_CLEANUP_INTERVAL_MS
);
const joinInvalidAttemptLimit = parseNonNegativeIntegerEnv(
  "JOIN_INVALID_ATTEMPT_LIMIT",
  DEFAULT_JOIN_INVALID_ATTEMPT_LIMIT
);
const joinInvalidWindowMs = parseNonNegativeIntegerEnv(
  "JOIN_INVALID_WINDOW_MS",
  DEFAULT_JOIN_INVALID_WINDOW_MS
);
const joinInvalidBlockMs = parseNonNegativeIntegerEnv(
  "JOIN_INVALID_BLOCK_MS",
  DEFAULT_JOIN_INVALID_BLOCK_MS
);
const joinAttemptThrottle = new JoinAttemptThrottle({
  maxInvalidAttempts: joinInvalidAttemptLimit,
  windowMs: joinInvalidWindowMs,
  blockMs: joinInvalidBlockMs
});

function buildRoomActorKey(roomCode: string, actorPlayerId: string): string {
  return `${roomCode}:${actorPlayerId}`;
}

function incrementStreamCountForActor(roomCode: string, actorPlayerId: string): string {
  const key = buildRoomActorKey(roomCode, actorPlayerId);
  const previous = streamCountByRoomActorKey.get(key) ?? 0;
  streamCountByRoomActorKey.set(key, previous + 1);
  return key;
}

function decrementStreamCountForActor(key: string): number {
  const previous = streamCountByRoomActorKey.get(key) ?? 0;
  if (previous <= 1) {
    streamCountByRoomActorKey.delete(key);
    return 0;
  }

  const next = previous - 1;
  streamCountByRoomActorKey.set(key, next);
  return next;
}

function setApiCorsHeaders(res: ServerResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function sendJson(
  res: ServerResponse,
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

function sendCodeError(
  res: ServerResponse,
  statusCode: number,
  code: string,
  message: string,
  options: {
    useCors?: boolean;
    retryAfterSeconds?: number;
  } = {}
): void {
  if (typeof options.retryAfterSeconds === "number") {
    const retryAfterSeconds = Math.max(1, Math.floor(options.retryAfterSeconds));
    res.setHeader("Retry-After", String(retryAfterSeconds));
  }

  sendJson(
    res,
    statusCode,
    {
      error: message,
      code
    },
    options.useCors ?? false
  );
}

function extractClientSessionKey(req: IncomingMessage): string {
  const forwarded = req.headers["x-forwarded-for"];
  const forwardedValue = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const forwardedAddress =
    typeof forwardedValue === "string" ? forwardedValue.split(",")[0]?.trim() ?? "" : "";
  const realIpHeader = req.headers["x-real-ip"];
  const realIpValue =
    typeof realIpHeader === "string"
      ? realIpHeader.trim()
      : Array.isArray(realIpHeader)
        ? (realIpHeader[0] ?? "").trim()
        : "";
  const remoteAddress = req.socket.remoteAddress?.trim() ?? "";
  const userAgentHeader = req.headers["user-agent"];
  const userAgent =
    typeof userAgentHeader === "string"
      ? userAgentHeader.trim().slice(0, 120)
      : Array.isArray(userAgentHeader)
        ? (userAgentHeader[0] ?? "").trim().slice(0, 120)
        : "";
  const baseAddress = forwardedAddress || realIpValue || remoteAddress || "unknown-address";
  const baseAgent = userAgent || "unknown-agent";
  return `${baseAddress}|${baseAgent}`;
}

function shouldCountJoinInvalidAttempt(errorCode: string): boolean {
  return [
    "DISPLAY_NAME_REQUIRED",
    "DISPLAY_NAME_TOO_LONG",
    "DISPLAY_NAME_INVALID_CHARACTERS",
    "ROOM_CODE_INVALID",
    "ROOM_NOT_FOUND"
  ].includes(errorCode);
}

function sendSseEvent(res: ServerResponse, eventName: string, payload: Record<string, unknown>): void {
  res.write(`event: ${eventName}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function publishRosterEvent(params: {
  roomCode: string;
  requestId?: string;
  eventType:
    | "sync"
    | "join"
    | "leave"
    | "disconnect"
    | "reconnect"
    | "start"
    | "phase"
    | "action"
    | "showdown"
    | "restart";
  changedPlayerId?: string;
  changedDisplayName?: string;
  actionType?: string;
  amountCommitted?: number;
}): void {
  const subscribers = streamSubscribersByRoomCode.get(params.roomCode) ?? new Set<ServerResponse>();

  logObservability("info", "room_roster_event", {
    requestId: params.requestId ?? null,
    roomCode: params.roomCode,
    eventType: params.eventType,
    changedPlayerId: params.changedPlayerId ?? null,
    subscriberCount: subscribers.size
  });

  if (subscribers.size === 0) {
    return;
  }

  let roster;
  try {
    roster = roomStore.getRoster(params.roomCode);
  } catch {
    return;
  }

  const payload = {
    ...roster,
    eventType: params.eventType,
    changedPlayerId: params.changedPlayerId ?? null,
    changedDisplayName: params.changedDisplayName ?? null,
    actionType: params.actionType ?? null,
    amountCommitted:
      typeof params.amountCommitted === "number" ? params.amountCommitted : null,
    occurredAtMs: Date.now()
  };

  for (const subscriber of subscribers) {
    sendSseEvent(subscriber, "roster", payload);
  }
}

function publishRoomClosedEvent(params: {
  roomCode: string;
  requestId?: string;
  dissolvedByPlayerId: string;
  dissolvedByDisplayName: string;
  playerCount: number;
  players: unknown[];
  roomStatus: string;
}): void {
  const subscribers = streamSubscribersByRoomCode.get(params.roomCode) ?? new Set<ServerResponse>();

  const payload = {
    roomCode: params.roomCode,
    roomStatus: params.roomStatus,
    playerCount: params.playerCount,
    players: params.players,
    eventType: "dissolved",
    changedPlayerId: params.dissolvedByPlayerId,
    changedDisplayName: params.dissolvedByDisplayName,
    occurredAtMs: Date.now()
  };

  logObservability("info", "room_closed_event", {
    requestId: params.requestId ?? null,
    roomCode: params.roomCode,
    dissolvedByPlayerId: params.dissolvedByPlayerId,
    playerCount: params.playerCount,
    subscriberCount: subscribers.size
  });

  if (subscribers.size === 0) {
    return;
  }

  for (const subscriber of subscribers) {
    sendSseEvent(subscriber, "room_closed", payload);
    subscriber.end();
  }

  streamSubscribersByRoomCode.delete(params.roomCode);
}

function removeSubscriber(roomCode: string, res: ServerResponse): void {
  const subscribers = streamSubscribersByRoomCode.get(roomCode);
  if (!subscribers) {
    return;
  }

  subscribers.delete(res);
  if (subscribers.size === 0) {
    streamSubscribersByRoomCode.delete(roomCode);
  }
}

function removeAllActorStreamCounts(roomCode: string): void {
  for (const key of streamCountByRoomActorKey.keys()) {
    if (key.startsWith(`${roomCode}:`)) {
      streamCountByRoomActorKey.delete(key);
    }
  }
}

function closeRoomSubscribers(roomCode: string): void {
  const subscribers = streamSubscribersByRoomCode.get(roomCode);
  if (!subscribers) {
    removeAllActorStreamCounts(roomCode);
    return;
  }

  for (const subscriber of subscribers) {
    if (!subscriber.writableEnded) {
      subscriber.end();
    }
  }

  streamSubscribersByRoomCode.delete(roomCode);
  removeAllActorStreamCounts(roomCode);
}

function mapRoomErrorToStatus(
  error:
    | RoomCreationError
    | RoomActionError
    | RoomBlindConfigError
    | RoomChipConfigError
    | RoomDisconnectError
    | RoomJoinError
    | RoomLeaveError
    | RoomRestartDecisionError
    | RoomReconnectError
    | RoomHostControlError
    | RoomHandStateError
): number {
  const statusByCode: Record<string, number> = {
    DISPLAY_NAME_REQUIRED: 400,
    DISPLAY_NAME_TOO_LONG: 400,
    DISPLAY_NAME_INVALID_CHARACTERS: 400,
    ROOM_CODE_INVALID: 400,
    ROOM_NOT_FOUND: 404,
    PLAYER_NOT_FOUND: 404,
    ACTOR_NOT_FOUND: 404,
    TARGET_PLAYER_NOT_FOUND: 404,
    ROOM_FULL: 409,
    ROOM_NOT_JOINABLE: 409,
    ROOM_NOT_WAITING: 409,
    ROOM_NOT_IN_HAND: 409,
    RESTART_DECISION_REQUIRED: 409,
    RESTART_NOT_REQUIRED: 409,
    RESTART_ALREADY_CONFIRMED: 409,
    HAND_NOT_INITIALIZED: 409,
    DECK_EXHAUSTED: 500,
    HOST_LEAVE_NOT_ALLOWED: 409,
    INVALID_PLAYER_COUNT_TO_START: 409,
    HOST_ONLY_ACTION: 403,
    EXPECTED_STREET_INVALID: 400,
    HAND_PHASE_OUT_OF_ORDER: 409,
    HAND_ALREADY_COMPLETE: 409,
    BLIND_VALUE_INVALID: 400,
    CHIPS_VALUE_INVALID: 400,
    NOT_ACTOR_TURN: 409,
    ACTION_NOT_ALLOWED: 409,
    CHECK_NOT_ALLOWED: 409,
    CALL_NOT_ALLOWED: 409,
    BET_NOT_ALLOWED_WHEN_HIGH_BET_EXISTS: 409,
    INVALID_BET_AMOUNT: 400,
    INVALID_RAISE_AMOUNT: 400,
    INSUFFICIENT_CHIPS: 409,
    ACTION_SEQUENCE_INVALID: 400,
    RECONNECT_TOKEN_INVALID: 400,
    DISPLAY_NAME_MISMATCH: 409,
    ROOM_CODE_EXHAUSTED: 503
  };

  return statusByCode[error.code] ?? 500;
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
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

const server = createServer(async (req, res) => {
  if (!req.url) {
    sendJson(res, 400, { error: "bad request" });
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host ?? `${host}:${port}`}`);
  const method = req.method ?? "GET";
  const requestId = randomUUID().slice(0, 8);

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
    logObservability("info", "api_request_received", {
      requestId,
      method,
      path: url.pathname,
      clientSessionKey: extractClientSessionKey(req)
    });

    if (method === "OPTIONS") {
      res.statusCode = 204;
      setApiCorsHeaders(res);
      res.end();
      return;
    }

    if (method === "GET" && url.pathname === "/api/rooms/stream") {
      const roomCode = url.searchParams.get("roomCode") ?? "";
      const actorPlayerId = (url.searchParams.get("actorPlayerId") ?? "").trim();

      try {
        const roster = roomStore.getRoster(roomCode);

        res.statusCode = 200;
        setApiCorsHeaders(res);
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");

        sendSseEvent(res, "roster", {
          ...roster,
          eventType: "sync",
          changedPlayerId: null,
          changedDisplayName: null,
          occurredAtMs: Date.now()
        });

        const subscribers = streamSubscribersByRoomCode.get(roster.roomCode) ?? new Set<ServerResponse>();
        subscribers.add(res);
        streamSubscribersByRoomCode.set(roster.roomCode, subscribers);
        const actorStreamKey = actorPlayerId
          ? incrementStreamCountForActor(roster.roomCode, actorPlayerId)
          : null;
        logObservability("info", "room_stream_opened", {
          requestId,
          roomCode: roster.roomCode,
          actorPlayerId: actorPlayerId || null,
          subscriberCount: subscribers.size
        });

        const heartbeat = setInterval(() => {
          if (!res.writableEnded) {
            sendSseEvent(res, "ping", { time: Date.now() });
          }
        }, 15_000);

        req.on("close", () => {
          clearInterval(heartbeat);
          removeSubscriber(roster.roomCode, res);
          logObservability("info", "room_stream_closed", {
            requestId,
            roomCode: roster.roomCode,
            actorPlayerId: actorPlayerId || null
          });
          if (!actorPlayerId) {
            return;
          }
          if (actorStreamKey && decrementStreamCountForActor(actorStreamKey) > 0) {
            return;
          }

          try {
            const disconnected = roomStore.disconnectPlayer(actorPlayerId, roster.roomCode);
            if (disconnected.changedConnectionState || disconnected.autoFoldApplied) {
              publishRosterEvent({
                requestId,
                roomCode: disconnected.roomCode,
                eventType: "disconnect",
                changedPlayerId: disconnected.disconnectedPlayerId,
                changedDisplayName: disconnected.disconnectedDisplayName
              });
            }
          } catch {
            // Ignore transient disconnect cleanup failures after stream closure.
          }
        });
        return;
      } catch (error) {
        logObservability("warn", "room_stream_open_failed", {
          requestId,
          roomCode,
          actorPlayerId: actorPlayerId || null
        });
        if (error instanceof RoomJoinError) {
          sendJson(res, mapRoomErrorToStatus(error), { error: error.message, code: error.code }, true);
          return;
        }
        sendJson(res, 500, { error: "Unable to open room stream." }, true);
        return;
      }
    }

    if (method === "GET" && url.pathname === "/api/rooms/hand-view") {
      const roomCode = url.searchParams.get("roomCode");
      const actorPlayerId = url.searchParams.get("actorPlayerId");

      if (!roomCode) {
        sendJson(res, 400, { error: "roomCode query param is required." }, true);
        return;
      }

      if (!actorPlayerId) {
        sendJson(res, 400, { error: "actorPlayerId query param is required." }, true);
        return;
      }

      try {
        const snapshot = roomStore.getPlayerHandView(actorPlayerId, roomCode);
        sendJson(res, 200, { ...snapshot }, true);
        return;
      } catch (error) {
        if (error instanceof RoomHandStateError || error instanceof RoomJoinError) {
          sendJson(res, mapRoomErrorToStatus(error), { error: error.message, code: error.code }, true);
          return;
        }
        sendJson(res, 500, { error: "Unable to load hand view." }, true);
        return;
      }
    }

    if (
      method === "POST" &&
      [
        "/api/rooms",
        "/api/rooms/join",
        "/api/rooms/reconnect",
        "/api/rooms/leave",
        "/api/rooms/disconnect",
        "/api/rooms/blinds",
        "/api/rooms/player-chips",
        "/api/rooms/start",
        "/api/rooms/action",
        "/api/rooms/advance-phase",
        "/api/rooms/resolve-showdown",
        "/api/rooms/restart",
        "/api/rooms/dissolve"
      ].includes(url.pathname)
    ) {
      try {
        const body = await readJsonBody(req);
        if (!body || typeof body !== "object") {
          sendCodeError(
            res,
            400,
            "REQUEST_BODY_INVALID",
            "Request body must be a JSON object.",
            { useCors: true }
          );
          return;
        }

        if (url.pathname === "/api/rooms") {
          const { displayName } = body as { displayName?: unknown };
          if (typeof displayName !== "string") {
            sendCodeError(
              res,
              400,
              "DISPLAY_NAME_TYPE_INVALID",
              "displayName must be a string.",
              { useCors: true }
            );
            return;
          }

          const result = roomStore.createRoom(displayName);
          sendJson(res, 201, result, true);
          logObservability("info", "room_created", {
            requestId,
            roomCode: result.roomCode,
            actorPlayerId: result.hostPlayerId,
            playerCount: result.playerCount
          });
          return;
        }

        if (url.pathname === "/api/rooms/join") {
          const clientSessionKey = extractClientSessionKey(req);
          const joinGate = joinAttemptThrottle.check(clientSessionKey);
          if (!joinGate.allowed) {
            logObservability("warn", "join_rate_limited_preflight", {
              requestId,
              path: url.pathname,
              retryAfterMs: joinGate.retryAfterMs
            });
            sendCodeError(
              res,
              429,
              "JOIN_RATE_LIMITED",
              "Too many invalid join attempts. Please wait and try again.",
              {
                useCors: true,
                retryAfterSeconds: Math.ceil(joinGate.retryAfterMs / 1000)
              }
            );
            return;
          }

          const { displayName, roomCode } = body as {
            displayName?: unknown;
            roomCode?: unknown;
          };

          if (typeof displayName !== "string") {
            const decision = joinAttemptThrottle.recordInvalid(clientSessionKey);
            if (!decision.allowed) {
              logObservability("warn", "join_rate_limited_payload", {
                requestId,
                path: url.pathname,
                retryAfterMs: decision.retryAfterMs
              });
              sendCodeError(
                res,
                429,
                "JOIN_RATE_LIMITED",
                "Too many invalid join attempts. Please wait and try again.",
                {
                  useCors: true,
                  retryAfterSeconds: Math.ceil(decision.retryAfterMs / 1000)
                }
              );
              return;
            }
            sendCodeError(
              res,
              400,
              "DISPLAY_NAME_TYPE_INVALID",
              "displayName must be a string.",
              { useCors: true }
            );
            return;
          }

          if (typeof roomCode !== "string") {
            const decision = joinAttemptThrottle.recordInvalid(clientSessionKey);
            if (!decision.allowed) {
              logObservability("warn", "join_rate_limited_payload", {
                requestId,
                path: url.pathname,
                retryAfterMs: decision.retryAfterMs
              });
              sendCodeError(
                res,
                429,
                "JOIN_RATE_LIMITED",
                "Too many invalid join attempts. Please wait and try again.",
                {
                  useCors: true,
                  retryAfterSeconds: Math.ceil(decision.retryAfterMs / 1000)
                }
              );
              return;
            }
            sendCodeError(
              res,
              400,
              "ROOM_CODE_TYPE_INVALID",
              "roomCode must be a string.",
              { useCors: true }
            );
            return;
          }

          try {
            const result = roomStore.joinRoom(displayName, roomCode);
            joinAttemptThrottle.recordSuccess(clientSessionKey);
            sendJson(res, 200, result, true);
            logObservability("info", "room_joined", {
              requestId,
              roomCode: result.roomCode,
              actorPlayerId: result.joinedPlayerId,
              playerCount: result.playerCount
            });
            publishRosterEvent({
              requestId,
              roomCode: result.roomCode,
              eventType: "join",
              changedPlayerId: result.joinedPlayerId,
              changedDisplayName: result.joinedDisplayName
            });
            return;
          } catch (error) {
            if (error instanceof RoomJoinError && shouldCountJoinInvalidAttempt(error.code)) {
              const decision = joinAttemptThrottle.recordInvalid(clientSessionKey);
              if (!decision.allowed) {
                logObservability("warn", "join_rate_limited_error", {
                  requestId,
                  path: url.pathname,
                  retryAfterMs: decision.retryAfterMs,
                  roomErrorCode: error.code
                });
                sendCodeError(
                  res,
                  429,
                  "JOIN_RATE_LIMITED",
                  "Too many invalid join attempts. Please wait and try again.",
                  {
                    useCors: true,
                    retryAfterSeconds: Math.ceil(decision.retryAfterMs / 1000)
                  }
                );
                return;
              }
            }
            throw error;
          }
        }

        if (url.pathname === "/api/rooms/reconnect") {
          const { reconnectToken, roomCode, displayName } = body as {
            reconnectToken?: unknown;
            roomCode?: unknown;
            displayName?: unknown;
          };

          if (typeof reconnectToken !== "string") {
            sendJson(res, 400, { error: "reconnectToken must be a string." }, true);
            return;
          }

          if (typeof roomCode !== "string") {
            sendJson(res, 400, { error: "roomCode must be a string." }, true);
            return;
          }

          if (displayName !== undefined && typeof displayName !== "string") {
            sendJson(res, 400, { error: "displayName must be a string when provided." }, true);
            return;
          }

          const result = roomStore.reconnectPlayer(reconnectToken, roomCode, displayName);
          sendJson(res, 200, result, true);
          logObservability("info", "room_reconnected", {
            requestId,
            roomCode: result.roomCode,
            actorPlayerId: result.reconnectedPlayerId,
            changedConnectionState: result.changedConnectionState
          });
          if (result.changedConnectionState) {
            publishRosterEvent({
              requestId,
              roomCode: result.roomCode,
              eventType: "reconnect",
              changedPlayerId: result.reconnectedPlayerId,
              changedDisplayName: result.reconnectedDisplayName
            });
          }
          return;
        }

        if (url.pathname === "/api/rooms/leave") {
          const { playerId, roomCode } = body as {
            playerId?: unknown;
            roomCode?: unknown;
          };

          if (typeof playerId !== "string") {
            sendJson(res, 400, { error: "playerId must be a string." }, true);
            return;
          }

          if (typeof roomCode !== "string") {
            sendJson(res, 400, { error: "roomCode must be a string." }, true);
            return;
          }

          const result = roomStore.leaveRoom(playerId, roomCode);
          sendJson(res, 200, result, true);
          publishRosterEvent({
            requestId,
            roomCode: result.roomCode,
            eventType: "leave",
            changedPlayerId: result.leftPlayerId,
            changedDisplayName: result.leftDisplayName
          });
          return;
        }

        if (url.pathname === "/api/rooms/disconnect") {
          const { playerId, roomCode } = body as {
            playerId?: unknown;
            roomCode?: unknown;
          };

          if (typeof playerId !== "string") {
            sendJson(res, 400, { error: "playerId must be a string." }, true);
            return;
          }

          if (typeof roomCode !== "string") {
            sendJson(res, 400, { error: "roomCode must be a string." }, true);
            return;
          }

          const result = roomStore.disconnectPlayer(playerId, roomCode);
          sendJson(res, 200, result, true);
          if (result.changedConnectionState || result.autoFoldApplied) {
            publishRosterEvent({
              requestId,
              roomCode: result.roomCode,
              eventType: "disconnect",
              changedPlayerId: result.disconnectedPlayerId,
              changedDisplayName: result.disconnectedDisplayName
            });
          }
          return;
        }

        if (url.pathname === "/api/rooms/blinds") {
          const { actorPlayerId, roomCode, smallBlind, bigBlind } = body as {
            actorPlayerId?: unknown;
            roomCode?: unknown;
            smallBlind?: unknown;
            bigBlind?: unknown;
          };

          if (typeof actorPlayerId !== "string") {
            sendJson(res, 400, { error: "actorPlayerId must be a string." }, true);
            return;
          }

          if (typeof roomCode !== "string") {
            sendJson(res, 400, { error: "roomCode must be a string." }, true);
            return;
          }

          if (typeof smallBlind !== "number" || typeof bigBlind !== "number") {
            sendJson(res, 400, { error: "smallBlind and bigBlind must be numbers." }, true);
            return;
          }

          const result = roomStore.setBlindConfig(actorPlayerId, roomCode, smallBlind, bigBlind);
          sendJson(res, 200, result, true);
          publishRosterEvent({
            requestId,
            roomCode: result.roomCode,
            eventType: "sync",
            changedPlayerId: actorPlayerId
          });
          return;
        }

        if (url.pathname === "/api/rooms/player-chips") {
          const { actorPlayerId, roomCode, targetPlayerId, chips } = body as {
            actorPlayerId?: unknown;
            roomCode?: unknown;
            targetPlayerId?: unknown;
            chips?: unknown;
          };

          if (typeof actorPlayerId !== "string") {
            sendJson(res, 400, { error: "actorPlayerId must be a string." }, true);
            return;
          }

          if (typeof roomCode !== "string") {
            sendJson(res, 400, { error: "roomCode must be a string." }, true);
            return;
          }

          if (typeof targetPlayerId !== "string") {
            sendJson(res, 400, { error: "targetPlayerId must be a string." }, true);
            return;
          }

          if (typeof chips !== "number") {
            sendJson(res, 400, { error: "chips must be a number." }, true);
            return;
          }

          const result = roomStore.setPlayerChips(actorPlayerId, roomCode, targetPlayerId, chips);
          sendJson(res, 200, result, true);
          const changedPlayer = result.players.find((player) => player.playerId === targetPlayerId);
          publishRosterEvent({
            requestId,
            roomCode: result.roomCode,
            eventType: "sync",
            changedPlayerId: targetPlayerId,
            changedDisplayName:
              changedPlayer && typeof changedPlayer.displayName === "string"
                ? changedPlayer.displayName
                : undefined
          });
          return;
        }

        if (url.pathname === "/api/rooms/start") {
          const { actorPlayerId, roomCode } = body as {
            actorPlayerId?: unknown;
            roomCode?: unknown;
          };

          if (typeof actorPlayerId !== "string") {
            sendJson(res, 400, { error: "actorPlayerId must be a string." }, true);
            return;
          }

          if (typeof roomCode !== "string") {
            sendJson(res, 400, { error: "roomCode must be a string." }, true);
            return;
          }

          const result = roomStore.startGame(actorPlayerId, roomCode);
          sendJson(res, 200, result, true);
          publishRosterEvent({
            requestId,
            roomCode: result.roomCode,
            eventType: "start",
            changedPlayerId: result.startedByPlayerId,
            changedDisplayName: result.startedByDisplayName
          });
          return;
        }

        if (url.pathname === "/api/rooms/action") {
          const { actorPlayerId, roomCode, actionType, amount, actionSequence } = body as {
            actorPlayerId?: unknown;
            roomCode?: unknown;
            actionType?: unknown;
            amount?: unknown;
            actionSequence?: unknown;
          };

          if (typeof actorPlayerId !== "string") {
            sendJson(res, 400, { error: "actorPlayerId must be a string." }, true);
            return;
          }

          if (typeof roomCode !== "string") {
            sendJson(res, 400, { error: "roomCode must be a string." }, true);
            return;
          }

          if (typeof actionType !== "string") {
            sendJson(res, 400, { error: "actionType must be a string." }, true);
            return;
          }

          const action: { type: string; amount?: number } = { type: actionType };
          if (amount !== undefined) {
            if (typeof amount !== "number") {
              sendJson(res, 400, { error: "amount must be a number when provided." }, true);
              return;
            }
            action.amount = amount;
          }

          if (actionSequence !== undefined && typeof actionSequence !== "number") {
            sendJson(res, 400, { error: "actionSequence must be a number when provided." }, true);
            return;
          }

          const result = roomStore.performAction(actorPlayerId, roomCode, action, actionSequence);
          sendJson(res, 200, result, true);
          publishRosterEvent({
            requestId,
            roomCode: result.roomCode,
            eventType: result.actionSequenceStatus === "applied" ? "action" : "sync",
            changedPlayerId: result.actedByPlayerId,
            changedDisplayName: result.actedByDisplayName,
            actionType: result.actionType,
            amountCommitted: result.amountCommitted
          });
          return;
        }

        if (url.pathname === "/api/rooms/advance-phase") {
          const { actorPlayerId, roomCode, expectedCurrentStreet } = body as {
            actorPlayerId?: unknown;
            roomCode?: unknown;
            expectedCurrentStreet?: unknown;
          };

          if (typeof actorPlayerId !== "string") {
            sendJson(res, 400, { error: "actorPlayerId must be a string." }, true);
            return;
          }

          if (typeof roomCode !== "string") {
            sendJson(res, 400, { error: "roomCode must be a string." }, true);
            return;
          }

          if (typeof expectedCurrentStreet !== "string") {
            sendJson(res, 400, { error: "expectedCurrentStreet must be a string." }, true);
            return;
          }

          const result = roomStore.advanceHandPhase(actorPlayerId, roomCode, expectedCurrentStreet);
          sendJson(res, 200, result, true);
          publishRosterEvent({
            requestId,
            roomCode: result.roomCode,
            eventType: "phase",
            changedPlayerId: result.advancedByPlayerId,
            changedDisplayName: result.advancedByDisplayName
          });
          return;
        }

        if (url.pathname === "/api/rooms/resolve-showdown") {
          const { actorPlayerId, roomCode } = body as {
            actorPlayerId?: unknown;
            roomCode?: unknown;
          };

          if (typeof actorPlayerId !== "string") {
            sendJson(res, 400, { error: "actorPlayerId must be a string." }, true);
            return;
          }

          if (typeof roomCode !== "string") {
            sendJson(res, 400, { error: "roomCode must be a string." }, true);
            return;
          }

          const result = roomStore.resolveShowdown(actorPlayerId, roomCode);
          sendJson(res, 200, result, true);
          publishRosterEvent({
            requestId,
            roomCode: result.roomCode,
            eventType: "showdown",
            changedPlayerId: result.resolvedByPlayerId,
            changedDisplayName: result.resolvedByDisplayName
          });
          return;
        }

        if (url.pathname === "/api/rooms/restart") {
          const { actorPlayerId, roomCode } = body as {
            actorPlayerId?: unknown;
            roomCode?: unknown;
          };

          if (typeof actorPlayerId !== "string") {
            sendJson(res, 400, { error: "actorPlayerId must be a string." }, true);
            return;
          }

          if (typeof roomCode !== "string") {
            sendJson(res, 400, { error: "roomCode must be a string." }, true);
            return;
          }

          const result = roomStore.submitRestartDecision(actorPlayerId, roomCode);
          sendJson(res, 200, result, true);
          publishRosterEvent({
            requestId,
            roomCode: result.roomCode,
            eventType: "restart",
            changedPlayerId: result.restartedByPlayerId,
            changedDisplayName: result.restartedByDisplayName
          });
          return;
        }

        const { actorPlayerId, roomCode } = body as {
          actorPlayerId?: unknown;
          roomCode?: unknown;
        };

        if (typeof actorPlayerId !== "string") {
          sendJson(res, 400, { error: "actorPlayerId must be a string." }, true);
          return;
        }

        if (typeof roomCode !== "string") {
          sendJson(res, 400, { error: "roomCode must be a string." }, true);
          return;
        }

        const result = roomStore.dissolveRoom(actorPlayerId, roomCode);
        sendJson(res, 200, result, true);
        publishRoomClosedEvent({
          requestId,
          roomCode: result.roomCode,
          dissolvedByPlayerId: result.dissolvedByPlayerId,
          dissolvedByDisplayName: result.dissolvedByDisplayName,
          playerCount: result.playerCount,
          players: result.players,
          roomStatus: result.roomStatus
        });
        return;
      } catch (error) {
        if (
          error instanceof RoomCreationError ||
          error instanceof RoomActionError ||
          error instanceof RoomBlindConfigError ||
          error instanceof RoomChipConfigError ||
          error instanceof RoomDisconnectError ||
          error instanceof RoomJoinError ||
          error instanceof RoomLeaveError ||
          error instanceof RoomRestartDecisionError ||
          error instanceof RoomReconnectError ||
          error instanceof RoomHostControlError ||
          error instanceof RoomHandStateError
        ) {
          const statusCode = mapRoomErrorToStatus(error);
          logObservability("warn", "room_request_rejected", {
            requestId,
            path: url.pathname,
            errorCode: error.code,
            statusCode
          });
          sendJson(
            res,
            statusCode,
            { error: error.message, code: error.code },
            true
          );
          return;
        }

        if (error instanceof Error && error.message === "INVALID_JSON") {
          logObservability("warn", "room_request_invalid_json", {
            requestId,
            path: url.pathname
          });
          sendCodeError(res, 400, "REQUEST_JSON_INVALID", "Invalid JSON body.", { useCors: true });
          return;
        }

        if (error instanceof Error && error.message === "BODY_TOO_LARGE") {
          logObservability("warn", "room_request_body_too_large", {
            requestId,
            path: url.pathname
          });
          sendCodeError(res, 413, "REQUEST_BODY_TOO_LARGE", "Request body is too large.", {
            useCors: true
          });
          return;
        }

        logObservability("error", "room_request_unhandled_error", {
          requestId,
          path: url.pathname,
          message: error instanceof Error ? error.message : "unknown"
        });

        sendCodeError(
          res,
          500,
          "ROOM_REQUEST_FAILED",
          "Unexpected server error while processing room request.",
          { useCors: true }
        );
        return;
      }
    }

    logObservability("warn", "api_route_not_found", {
      requestId,
      method,
      path: url.pathname
    });
    sendCodeError(res, 404, "API_ROUTE_NOT_FOUND", "API route not found.", { useCors: true });
    return;
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end("Texas Holdem backend workspace bootstrap is running.");
});

if (roomCleanupIntervalMs > 0) {
  const idleRoomCleanupTimer = setInterval(() => {
    const deletedRoomCodes = roomStore.cleanupIdleRooms(roomIdleTimeoutMs);
    for (const roomCode of deletedRoomCodes) {
      closeRoomSubscribers(roomCode);
    }
    if (deletedRoomCodes.length > 0) {
      logObservability("info", "room_cleanup_deleted", {
        deletedRoomCodes,
        deletedRoomCount: deletedRoomCodes.length
      });
    }
  }, roomCleanupIntervalMs);
  idleRoomCleanupTimer.unref();
}

server.listen(port, host, () => {
  const accessibleHosts = getAccessibleHosts(host);
  console.log(`backend dev server listening on http://${host}:${port}`);
  for (const reachableHost of accessibleHosts) {
    console.log(`backend reachable at http://${reachableHost}:${port}`);
  }
  logObservability("info", "backend_server_ready", {
    bindHost: host,
    port,
    accessibleHosts,
    roomIdleTimeoutMs,
    roomCleanupIntervalMs
  });
});
