import { randomInt, randomUUID } from "node:crypto";

import { createEmptyRoomState, type RoomStateSnapshot } from "../../shared/src/contracts.ts";

const ROOM_CODE_MIN = 0;
const ROOM_CODE_MAX_EXCLUSIVE = 1_000_000;
const ROOM_CODE_ATTEMPT_LIMIT = 1_000;
const DISPLAY_NAME_MAX_LENGTH = 24;

export type RoomCreationErrorCode =
  | "DISPLAY_NAME_REQUIRED"
  | "DISPLAY_NAME_TOO_LONG"
  | "ROOM_CODE_EXHAUSTED";

export class RoomCreationError extends Error {
  readonly code: RoomCreationErrorCode;

  constructor(code: RoomCreationErrorCode, message: string) {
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

interface RoomStoreOptions {
  nextRoomCode?: () => string;
  nowMs?: () => number;
  nextHostPlayerId?: () => string;
}

export interface RoomStore {
  createRoom(hostDisplayName: string): CreateRoomResult;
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

export function createRoomStore(options: RoomStoreOptions = {}): RoomStore {
  const nextRoomCode = options.nextRoomCode ?? defaultRoomCodeGenerator;
  const nextHostPlayerId = options.nextHostPlayerId ?? defaultHostIdGenerator;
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

  return {
    createRoom,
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
