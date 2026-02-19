import { randomInt, randomUUID } from "node:crypto";

import { createEmptyRoomState, type RoomStateSnapshot } from "../../shared/src/contracts.ts";

const ROOM_CODE_MIN = 0;
const ROOM_CODE_MAX_EXCLUSIVE = 1_000_000;
const ROOM_CODE_ATTEMPT_LIMIT = 1_000;
const DISPLAY_NAME_MAX_LENGTH = 24;
const MAX_PLAYERS_PER_ROOM = 9;

export type RoomCreationErrorCode =
  | "DISPLAY_NAME_REQUIRED"
  | "DISPLAY_NAME_TOO_LONG"
  | "ROOM_CODE_EXHAUSTED";

export type RoomJoinErrorCode =
  | "DISPLAY_NAME_REQUIRED"
  | "DISPLAY_NAME_TOO_LONG"
  | "ROOM_CODE_INVALID"
  | "ROOM_NOT_FOUND"
  | "ROOM_FULL";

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

export interface RoomRecord {
  roomCode: string;
  hostPlayerId: string;
  hostDisplayName: string;
  createdAtMs: number;
  state: RoomStateSnapshot;
}

export interface CreateRoomResult {
  roomCode: string;
  hostPlayerId: string;
  hostDisplayName: string;
  role: "host";
  playerCount: number;
}

export interface JoinRoomResult {
  roomCode: string;
  joinedPlayerId: string;
  joinedDisplayName: string;
  role: "player";
  roomStatus: "waiting";
  playerCount: number;
  players: Array<{
    playerId: string;
    displayName: string;
    seatIndex: number;
    isHost: boolean;
  }>;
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

function normalizeRoomCode(rawRoomCode: string): string {
  const roomCode = rawRoomCode.trim();
  if (!/^\d{6}$/.test(roomCode)) {
    throw new RoomJoinError("ROOM_CODE_INVALID", "Room key must be exactly six numeric digits.");
  }
  return roomCode;
}

export function createRoomStore(options: RoomStoreOptions = {}): RoomStore {
  const nextRoomCode = options.nextRoomCode ?? defaultRoomCodeGenerator;
  const nextHostPlayerId = options.nextHostPlayerId ?? defaultHostIdGenerator;
  const nextPlayerId = options.nextPlayerId ?? defaultPlayerIdGenerator;
  const nowMs = options.nowMs ?? (() => Date.now());

  const roomsByCode = new Map<string, RoomRecord>();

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
      state
    };

    roomsByCode.set(roomCode, record);

    return {
      roomCode,
      hostPlayerId,
      hostDisplayName: normalizedDisplayName,
      role: "host",
      playerCount: record.state.players.length
    };
  }

  function joinRoom(playerDisplayName: string, roomCode: string): JoinRoomResult {
    const normalizedDisplayName = normalizeDisplayNameForJoin(playerDisplayName);
    const normalizedRoomCode = normalizeRoomCode(roomCode);

    const room = roomsByCode.get(normalizedRoomCode);
    if (!room) {
      throw new RoomJoinError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    if (room.state.players.length >= MAX_PLAYERS_PER_ROOM) {
      throw new RoomJoinError("ROOM_FULL", "Room is full (max 9 players).");
    }

    const seatIndex = room.state.players.length;
    const joinedPlayerId = nextPlayerId();

    room.state.players.push({
      playerId: joinedPlayerId,
      displayName: normalizedDisplayName,
      seatIndex,
      chips: room.state.players[0]?.chips ?? 1000,
      hasFolded: false,
      isAllIn: false,
      isConnected: true
    });

    return {
      roomCode: normalizedRoomCode,
      joinedPlayerId,
      joinedDisplayName: normalizedDisplayName,
      role: "player",
      roomStatus: "waiting",
      playerCount: room.state.players.length,
      players: room.state.players.map((player) => ({
        playerId: player.playerId,
        displayName: player.displayName,
        seatIndex: player.seatIndex,
        isHost: player.playerId === room.hostPlayerId
      }))
    };
  }

  return {
    createRoom,
    joinRoom,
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
