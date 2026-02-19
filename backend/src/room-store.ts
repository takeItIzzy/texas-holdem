import { randomInt, randomUUID } from "node:crypto";

import { createEmptyRoomState, type RoomStateSnapshot } from "../../shared/src/contracts.ts";

const ROOM_CODE_MIN = 0;
const ROOM_CODE_MAX_EXCLUSIVE = 1_000_000;
const ROOM_CODE_ATTEMPT_LIMIT = 1_000;
const DISPLAY_NAME_MAX_LENGTH = 24;
const MAX_PLAYERS_PER_ROOM = 9;
const MIN_PLAYERS_TO_START = 2;

export type RoomStatus = "waiting" | "in-hand" | "dissolved";

export type RoomCreationErrorCode =
  | "DISPLAY_NAME_REQUIRED"
  | "DISPLAY_NAME_TOO_LONG"
  | "ROOM_CODE_EXHAUSTED";

export type RoomJoinErrorCode =
  | "DISPLAY_NAME_REQUIRED"
  | "DISPLAY_NAME_TOO_LONG"
  | "ROOM_CODE_INVALID"
  | "ROOM_NOT_FOUND"
  | "ROOM_FULL"
  | "ROOM_NOT_JOINABLE";

export type RoomLeaveErrorCode =
  | "ROOM_CODE_INVALID"
  | "ROOM_NOT_FOUND"
  | "PLAYER_NOT_FOUND"
  | "HOST_LEAVE_NOT_ALLOWED"
  | "ROOM_NOT_WAITING";

export type RoomHostControlErrorCode =
  | "ROOM_CODE_INVALID"
  | "ROOM_NOT_FOUND"
  | "ACTOR_NOT_FOUND"
  | "HOST_ONLY_ACTION"
  | "INVALID_PLAYER_COUNT_TO_START"
  | "ROOM_NOT_WAITING";

export class RoomCreationError extends Error {
  readonly code: RoomCreationErrorCode;

  constructor(code: RoomCreationErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export class RoomJoinError extends Error {
  readonly code: RoomJoinErrorCode;

  constructor(code: RoomJoinErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export class RoomLeaveError extends Error {
  readonly code: RoomLeaveErrorCode;

  constructor(code: RoomLeaveErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export class RoomHostControlError extends Error {
  readonly code: RoomHostControlErrorCode;

  constructor(code: RoomHostControlErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface RoomRosterPlayer {
  playerId: string;
  displayName: string;
  seatIndex: number;
  isHost: boolean;
  isConnected: boolean;
}

export interface RoomRosterSnapshot {
  roomCode: string;
  roomStatus: RoomStatus;
  playerCount: number;
  players: RoomRosterPlayer[];
}

export interface RoomRecord {
  roomCode: string;
  hostPlayerId: string;
  hostDisplayName: string;
  createdAtMs: number;
  status: RoomStatus;
  state: RoomStateSnapshot;
}

export interface CreateRoomResult {
  roomCode: string;
  hostPlayerId: string;
  hostDisplayName: string;
  role: "host";
  playerCount: number;
}

export interface JoinRoomResult extends RoomRosterSnapshot {
  joinedPlayerId: string;
  joinedDisplayName: string;
  role: "player";
}

export interface LeaveRoomResult extends RoomRosterSnapshot {
  leftPlayerId: string;
  leftDisplayName: string;
}

export interface StartGameResult extends RoomRosterSnapshot {
  startedByPlayerId: string;
  startedByDisplayName: string;
}

export interface DissolveRoomResult extends RoomRosterSnapshot {
  dissolvedByPlayerId: string;
  dissolvedByDisplayName: string;
}

interface RoomStoreOptions {
  nextRoomCode?: () => string;
  nowMs?: () => number;
  nextHostPlayerId?: () => string;
  nextPlayerId?: () => string;
}

export interface RoomStore {
  createRoom(hostDisplayName: string): CreateRoomResult;
  joinRoom(playerDisplayName: string, roomCode: string): JoinRoomResult;
  leaveRoom(playerId: string, roomCode: string): LeaveRoomResult;
  startGame(actorPlayerId: string, roomCode: string): StartGameResult;
  dissolveRoom(actorPlayerId: string, roomCode: string): DissolveRoomResult;
  getRoster(roomCode: string): RoomRosterSnapshot;
  hasRoom(roomCode: string): boolean;
  getRoom(roomCode: string): RoomRecord | undefined;
  getRoomCount(): number;
}

function defaultRoomCodeGenerator(): string {
  return String(randomInt(ROOM_CODE_MIN, ROOM_CODE_MAX_EXCLUSIVE)).padStart(6, "0");
}

function defaultHostIdGenerator(): string {
  return `host-${randomUUID().slice(0, 8)}`;
}

function defaultPlayerIdGenerator(): string {
  return `player-${randomUUID().slice(0, 8)}`;
}

function normalizeDisplayName(rawDisplayName: string): string {
  const displayName = rawDisplayName.trim();

  if (displayName.length === 0) {
    throw new RoomCreationError("DISPLAY_NAME_REQUIRED", "Display name is required.");
  }

  if (displayName.length > DISPLAY_NAME_MAX_LENGTH) {
    throw new RoomCreationError(
      "DISPLAY_NAME_TOO_LONG",
      `Display name must be ${DISPLAY_NAME_MAX_LENGTH} characters or fewer.`
    );
  }

  return displayName;
}

function normalizeDisplayNameForJoin(rawDisplayName: string): string {
  try {
    return normalizeDisplayName(rawDisplayName);
  } catch (error) {
    if (error instanceof RoomCreationError) {
      throw new RoomJoinError(error.code, error.message);
    }
    throw error;
  }
}

function normalizeRoomCodeForJoin(rawRoomCode: string): string {
  const roomCode = rawRoomCode.trim();
  if (!/^\d{6}$/.test(roomCode)) {
    throw new RoomJoinError("ROOM_CODE_INVALID", "Room key must be exactly six numeric digits.");
  }
  return roomCode;
}

function normalizeRoomCodeForLeave(rawRoomCode: string): string {
  const roomCode = rawRoomCode.trim();
  if (!/^\d{6}$/.test(roomCode)) {
    throw new RoomLeaveError("ROOM_CODE_INVALID", "Room key must be exactly six numeric digits.");
  }
  return roomCode;
}

function normalizeRoomCodeForHostAction(rawRoomCode: string): string {
  const roomCode = rawRoomCode.trim();
  if (!/^\d{6}$/.test(roomCode)) {
    throw new RoomHostControlError("ROOM_CODE_INVALID", "Room key must be exactly six numeric digits.");
  }
  return roomCode;
}

export function createRoomStore(options: RoomStoreOptions = {}): RoomStore {
  const nextRoomCode = options.nextRoomCode ?? defaultRoomCodeGenerator;
  const nextHostPlayerId = options.nextHostPlayerId ?? defaultHostIdGenerator;
  const nextPlayerId = options.nextPlayerId ?? defaultPlayerIdGenerator;
  const nowMs = options.nowMs ?? (() => Date.now());

  const roomsByCode = new Map<string, RoomRecord>();

  function buildRosterSnapshot(room: RoomRecord): RoomRosterSnapshot {
    return {
      roomCode: room.roomCode,
      roomStatus: room.status,
      playerCount: room.state.players.filter((player) => player.isConnected).length,
      players: room.state.players.map((player) => ({
        playerId: player.playerId,
        displayName: player.displayName,
        seatIndex: player.seatIndex,
        isHost: player.playerId === room.hostPlayerId,
        isConnected: player.isConnected
      }))
    };
  }

  function allocateRoomCode(): string {
    for (let attempts = 0; attempts < ROOM_CODE_ATTEMPT_LIMIT; attempts += 1) {
      const candidate = nextRoomCode();
      if (/^\d{6}$/.test(candidate) && !roomsByCode.has(candidate)) {
        return candidate;
      }
    }

    throw new RoomCreationError(
      "ROOM_CODE_EXHAUSTED",
      "Unable to allocate unique six-digit room code."
    );
  }

  function createRoom(hostDisplayName: string): CreateRoomResult {
    const normalizedDisplayName = normalizeDisplayName(hostDisplayName);
    const roomCode = allocateRoomCode();
    const hostPlayerId = nextHostPlayerId();

    const state = createEmptyRoomState({
      roomCode,
      hostPlayerId,
      hostDisplayName: normalizedDisplayName
    });

    const record: RoomRecord = {
      roomCode,
      hostPlayerId,
      hostDisplayName: normalizedDisplayName,
      createdAtMs: nowMs(),
      status: "waiting",
      state
    };

    roomsByCode.set(roomCode, record);

    return {
      roomCode,
      hostPlayerId,
      hostDisplayName: normalizedDisplayName,
      role: "host",
      playerCount: 1
    };
  }

  function joinRoom(playerDisplayName: string, roomCode: string): JoinRoomResult {
    const normalizedDisplayName = normalizeDisplayNameForJoin(playerDisplayName);
    const normalizedRoomCode = normalizeRoomCodeForJoin(roomCode);

    const room = roomsByCode.get(normalizedRoomCode);
    if (!room) {
      throw new RoomJoinError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    if (room.status !== "waiting") {
      throw new RoomJoinError("ROOM_NOT_JOINABLE", "Room is not accepting joins right now.");
    }

    const connectedCount = room.state.players.filter((player) => player.isConnected).length;
    if (connectedCount >= MAX_PLAYERS_PER_ROOM) {
      throw new RoomJoinError("ROOM_FULL", "Room is full (max 9 players).");
    }

    let joinedPlayerId = "";
    const reusableSeat = room.state.players.find((player) => !player.isConnected);

    if (reusableSeat) {
      joinedPlayerId = nextPlayerId();
      reusableSeat.playerId = joinedPlayerId;
      reusableSeat.displayName = normalizedDisplayName;
      reusableSeat.chips = room.state.players[0]?.chips ?? 1000;
      reusableSeat.hasFolded = false;
      reusableSeat.isAllIn = false;
      reusableSeat.isConnected = true;
    } else {
      joinedPlayerId = nextPlayerId();
      room.state.players.push({
        playerId: joinedPlayerId,
        displayName: normalizedDisplayName,
        seatIndex: room.state.players.length,
        chips: room.state.players[0]?.chips ?? 1000,
        hasFolded: false,
        isAllIn: false,
        isConnected: true
      });
    }

    const roster = buildRosterSnapshot(room);
    return {
      ...roster,
      joinedPlayerId,
      joinedDisplayName: normalizedDisplayName,
      role: "player"
    };
  }

  function leaveRoom(playerId: string, roomCode: string): LeaveRoomResult {
    const normalizedRoomCode = normalizeRoomCodeForLeave(roomCode);

    const room = roomsByCode.get(normalizedRoomCode);
    if (!room) {
      throw new RoomLeaveError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    if (room.status !== "waiting") {
      throw new RoomLeaveError("ROOM_NOT_WAITING", "Cannot leave room after game has started.");
    }

    const player = room.state.players.find((entry) => entry.playerId === playerId && entry.isConnected);
    if (!player) {
      throw new RoomLeaveError("PLAYER_NOT_FOUND", "Player is not active in this room.");
    }

    if (player.playerId === room.hostPlayerId) {
      throw new RoomLeaveError("HOST_LEAVE_NOT_ALLOWED", "Host cannot leave room in waiting state.");
    }

    player.isConnected = false;

    const roster = buildRosterSnapshot(room);

    return {
      ...roster,
      leftPlayerId: player.playerId,
      leftDisplayName: player.displayName
    };
  }

  function startGame(actorPlayerId: string, roomCode: string): StartGameResult {
    const normalizedRoomCode = normalizeRoomCodeForHostAction(roomCode);
    const room = roomsByCode.get(normalizedRoomCode);

    if (!room) {
      throw new RoomHostControlError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    const actor = room.state.players.find((player) => player.playerId === actorPlayerId && player.isConnected);
    if (!actor) {
      throw new RoomHostControlError("ACTOR_NOT_FOUND", "Acting player is not active in this room.");
    }

    if (actor.playerId !== room.hostPlayerId) {
      throw new RoomHostControlError("HOST_ONLY_ACTION", "Only host may start game.");
    }

    if (room.status !== "waiting") {
      throw new RoomHostControlError("ROOM_NOT_WAITING", "Game is already started or room is closed.");
    }

    const connectedCount = room.state.players.filter((player) => player.isConnected).length;
    if (connectedCount < MIN_PLAYERS_TO_START || connectedCount > MAX_PLAYERS_PER_ROOM) {
      throw new RoomHostControlError(
        "INVALID_PLAYER_COUNT_TO_START",
        "Game can start only when connected players are between 2 and 9."
      );
    }

    room.status = "in-hand";

    const roster = buildRosterSnapshot(room);

    return {
      ...roster,
      startedByPlayerId: actor.playerId,
      startedByDisplayName: actor.displayName
    };
  }

  function dissolveRoom(actorPlayerId: string, roomCode: string): DissolveRoomResult {
    const normalizedRoomCode = normalizeRoomCodeForHostAction(roomCode);
    const room = roomsByCode.get(normalizedRoomCode);

    if (!room) {
      throw new RoomHostControlError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    const actor = room.state.players.find((player) => player.playerId === actorPlayerId && player.isConnected);
    if (!actor) {
      throw new RoomHostControlError("ACTOR_NOT_FOUND", "Acting player is not active in this room.");
    }

    if (actor.playerId !== room.hostPlayerId) {
      throw new RoomHostControlError("HOST_ONLY_ACTION", "Only host may dissolve room.");
    }

    room.status = "dissolved";

    for (const player of room.state.players) {
      player.isConnected = false;
    }

    const roster = buildRosterSnapshot(room);
    roomsByCode.delete(normalizedRoomCode);

    return {
      ...roster,
      dissolvedByPlayerId: actor.playerId,
      dissolvedByDisplayName: actor.displayName
    };
  }

  function getRoster(roomCode: string): RoomRosterSnapshot {
    const normalizedRoomCode = normalizeRoomCodeForJoin(roomCode);
    const room = roomsByCode.get(normalizedRoomCode);

    if (!room) {
      throw new RoomJoinError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    return buildRosterSnapshot(room);
  }

  return {
    createRoom,
    joinRoom,
    leaveRoom,
    startGame,
    dissolveRoom,
    getRoster,
    hasRoom(roomCode: string): boolean {
      return roomsByCode.has(roomCode);
    },
    getRoom(roomCode: string): RoomRecord | undefined {
      return roomsByCode.get(roomCode);
    },
    getRoomCount(): number {
      return roomsByCode.size;
    }
  };
}
