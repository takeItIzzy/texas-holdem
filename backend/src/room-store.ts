import { randomInt, randomUUID } from "node:crypto";

import {
  createEmptyRoomState,
  type RoomStateSnapshot,
  type Street
} from "../../shared/src/contracts.ts";

const ROOM_CODE_MIN = 0;
const ROOM_CODE_MAX_EXCLUSIVE = 1_000_000;
const ROOM_CODE_ATTEMPT_LIMIT = 1_000;
const DISPLAY_NAME_MAX_LENGTH = 24;
const MAX_PLAYERS_PER_ROOM = 9;
const MIN_PLAYERS_TO_START = 2;
const PRIVATE_CARDS_PER_PLAYER = 2;
const FLOP_CARD_COUNT = 3;
const TURN_OR_RIVER_CARD_COUNT = 1;
const HAND_STREET_SEQUENCE = ["preflop", "flop", "turn", "river", "showdown", "complete"] as const;
const CARD_RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K", "A"] as const;
const CARD_SUITS = ["c", "d", "h", "s"] as const;
const STANDARD_DECK = CARD_SUITS.flatMap((suit) =>
  CARD_RANKS.map((rank) => `${rank}${suit}`)
);

type HandStreet = (typeof HAND_STREET_SEQUENCE)[number];
type CardCode = (typeof STANDARD_DECK)[number];

export type RoomStatus = "waiting" | "in-hand" | "dissolved";

export type HandExpectedAction =
  | "start_game"
  | "collect_preflop_actions"
  | "advance_to_flop"
  | "collect_flop_actions"
  | "advance_to_turn"
  | "collect_turn_actions"
  | "advance_to_river"
  | "collect_river_actions"
  | "advance_to_showdown"
  | "resolve_showdown"
  | "complete_hand"
  | "start_next_hand";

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

export type RoomHandStateErrorCode =
  | "ROOM_CODE_INVALID"
  | "ROOM_NOT_FOUND"
  | "ACTOR_NOT_FOUND"
  | "HOST_ONLY_ACTION"
  | "ROOM_NOT_IN_HAND"
  | "HAND_NOT_INITIALIZED"
  | "DECK_EXHAUSTED"
  | "EXPECTED_STREET_INVALID"
  | "HAND_PHASE_OUT_OF_ORDER"
  | "HAND_ALREADY_COMPLETE";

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

export class RoomHandStateError extends Error {
  readonly code: RoomHandStateErrorCode;

  constructor(code: RoomHandStateErrorCode, message: string) {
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
  handNumber: number;
  street: Street;
  actingPlayerId: string | null;
  communityCards: CardCode[];
  expectedNextActions: HandExpectedAction[];
  playerCount: number;
  players: RoomRosterPlayer[];
}

export interface PlayerHandViewPlayer {
  playerId: string;
  displayName: string;
  seatIndex: number;
  isConnected: boolean;
  isSelf: boolean;
  holeCards: CardCode[] | null;
  hiddenHoleCardCount: number;
}

export interface PlayerHandViewSnapshot {
  roomCode: string;
  roomStatus: RoomStatus;
  handNumber: number;
  street: Street;
  communityCards: CardCode[];
  expectedNextActions: HandExpectedAction[];
  actingPlayerId: string | null;
  holeCards: CardCode[];
  players: PlayerHandViewPlayer[];
}

interface HandRuntime {
  deck: CardCode[];
  holeCardsByPlayerId: Map<string, CardCode[]>;
}

export interface RoomRecord {
  roomCode: string;
  hostPlayerId: string;
  hostDisplayName: string;
  createdAtMs: number;
  status: RoomStatus;
  state: RoomStateSnapshot;
  handRuntime: HandRuntime | null;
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

export interface AdvanceHandPhaseResult extends RoomRosterSnapshot {
  advancedByPlayerId: string;
  advancedByDisplayName: string;
  previousStreet: HandStreet;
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
  advanceHandPhase(
    actorPlayerId: string,
    roomCode: string,
    expectedCurrentStreet: string
  ): AdvanceHandPhaseResult;
  getPlayerHandView(actorPlayerId: string, roomCode: string): PlayerHandViewSnapshot;
  dissolveRoom(actorPlayerId: string, roomCode: string): DissolveRoomResult;
  getRoster(roomCode: string): RoomRosterSnapshot;
  hasRoom(roomCode: string): boolean;
  getRoom(roomCode: string): RoomRecord | undefined;
  getRoomCount(): number;
}

const NEXT_STREET_BY_CURRENT: Record<HandStreet, HandStreet | null> = {
  preflop: "flop",
  flop: "turn",
  turn: "river",
  river: "showdown",
  showdown: "complete",
  complete: null
};

function createShuffledDeck(): CardCode[] {
  const deck = [...STANDARD_DECK];

  for (let index = deck.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(0, index + 1);
    const current = deck[index]!;
    deck[index] = deck[swapIndex]!;
    deck[swapIndex] = current;
  }

  return deck;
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

function normalizeRoomCodeForHandAction(rawRoomCode: string): string {
  const roomCode = rawRoomCode.trim();
  if (!/^\d{6}$/.test(roomCode)) {
    throw new RoomHandStateError("ROOM_CODE_INVALID", "Room key must be exactly six numeric digits.");
  }
  return roomCode;
}

function isHandStreet(street: Street): street is HandStreet {
  return HAND_STREET_SEQUENCE.includes(street as HandStreet);
}

function normalizeExpectedStreet(rawStreet: string): HandStreet {
  const street = rawStreet.trim() as Street;
  if (!isHandStreet(street)) {
    throw new RoomHandStateError(
      "EXPECTED_STREET_INVALID",
      "expectedCurrentStreet must be one of preflop/flop/turn/river/showdown/complete."
    );
  }

  return street;
}

function getExpectedNextActions(street: Street, roomStatus: RoomStatus): HandExpectedAction[] {
  if (roomStatus === "dissolved") {
    return [];
  }

  switch (street) {
    case "lobby":
      return ["start_game"];
    case "preflop":
      return ["collect_preflop_actions", "advance_to_flop"];
    case "flop":
      return ["collect_flop_actions", "advance_to_turn"];
    case "turn":
      return ["collect_turn_actions", "advance_to_river"];
    case "river":
      return ["collect_river_actions", "advance_to_showdown"];
    case "showdown":
      return ["resolve_showdown", "complete_hand"];
    case "complete":
      return ["start_next_hand"];
    default:
      return [];
  }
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
      handNumber: room.state.handNumber,
      street: room.state.street,
      actingPlayerId: room.state.actingPlayerId,
      communityCards: room.state.communityCards.map((card) => card as CardCode),
      expectedNextActions: getExpectedNextActions(room.state.street, room.status),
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
      state,
      handRuntime: null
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

  function getConnectedPlayersSorted(room: RoomRecord): RoomStateSnapshot["players"] {
    return room.state.players
      .filter((player) => player.isConnected)
      .slice()
      .sort((left, right) => left.seatIndex - right.seatIndex);
  }

  function selectActingPlayerId(room: RoomRecord): string | null {
    const connected = getConnectedPlayersSorted(room);

    return connected[0]?.playerId ?? null;
  }

  function initializeHandRuntime(room: RoomRecord): void {
    const connected = getConnectedPlayersSorted(room);
    const deck = createShuffledDeck();
    const holeCardsByPlayerId = new Map<string, CardCode[]>();

    for (const player of connected) {
      holeCardsByPlayerId.set(player.playerId, []);
    }

    for (let dealRound = 0; dealRound < PRIVATE_CARDS_PER_PLAYER; dealRound += 1) {
      for (const player of connected) {
        const card = deck.pop();
        if (!card) {
          throw new RoomHandStateError("DECK_EXHAUSTED", "Deck exhausted while dealing private cards.");
        }
        holeCardsByPlayerId.get(player.playerId)?.push(card);
      }
    }

    room.handRuntime = {
      deck,
      holeCardsByPlayerId
    };
  }

  function requireHandRuntime(room: RoomRecord): HandRuntime {
    if (!room.handRuntime) {
      throw new RoomHandStateError("HAND_NOT_INITIALIZED", "Hand has not been initialized with shuffled cards.");
    }

    return room.handRuntime;
  }

  function drawCards(room: RoomRecord, count: number): CardCode[] {
    const runtime = requireHandRuntime(room);
    const cards: CardCode[] = [];

    for (let drawIndex = 0; drawIndex < count; drawIndex += 1) {
      const card = runtime.deck.pop();
      if (!card) {
        throw new RoomHandStateError("DECK_EXHAUSTED", "Deck exhausted while drawing cards.");
      }
      cards.push(card);
    }

    return cards;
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
    room.state.handNumber += 1;
    room.state.street = "preflop";
    room.state.pot = 0;
    room.state.highestBet = 0;
    room.state.communityCards = [];
    room.handRuntime = null;
    for (const player of room.state.players) {
      player.hasFolded = false;
      player.isAllIn = false;
    }
    initializeHandRuntime(room);
    room.state.actingPlayerId = selectActingPlayerId(room);

    const roster = buildRosterSnapshot(room);

    return {
      ...roster,
      startedByPlayerId: actor.playerId,
      startedByDisplayName: actor.displayName
    };
  }

  function advanceHandPhase(
    actorPlayerId: string,
    roomCode: string,
    expectedCurrentStreet: string
  ): AdvanceHandPhaseResult {
    const normalizedRoomCode = normalizeRoomCodeForHandAction(roomCode);
    const expectedStreet = normalizeExpectedStreet(expectedCurrentStreet);
    const room = roomsByCode.get(normalizedRoomCode);

    if (!room) {
      throw new RoomHandStateError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    const actor = room.state.players.find((player) => player.playerId === actorPlayerId && player.isConnected);
    if (!actor) {
      throw new RoomHandStateError("ACTOR_NOT_FOUND", "Acting player is not active in this room.");
    }

    if (actor.playerId !== room.hostPlayerId) {
      throw new RoomHandStateError("HOST_ONLY_ACTION", "Only host may advance hand phase.");
    }

    if (room.status !== "in-hand") {
      throw new RoomHandStateError("ROOM_NOT_IN_HAND", "Room is not currently running an active hand.");
    }

    const currentStreet = room.state.street;
    if (!isHandStreet(currentStreet)) {
      throw new RoomHandStateError(
        "HAND_PHASE_OUT_OF_ORDER",
        `Current room street ${currentStreet} is not in active-hand sequence.`
      );
    }

    if (currentStreet !== expectedStreet) {
      throw new RoomHandStateError(
        "HAND_PHASE_OUT_OF_ORDER",
        `Expected ${expectedStreet} but current street is ${currentStreet}.`
      );
    }

    const nextStreet = NEXT_STREET_BY_CURRENT[currentStreet];
    if (!nextStreet) {
      throw new RoomHandStateError("HAND_ALREADY_COMPLETE", "Hand is already complete.");
    }

    if (currentStreet === "preflop") {
      room.state.communityCards.push(...drawCards(room, FLOP_CARD_COUNT));
    } else if (currentStreet === "flop" || currentStreet === "turn") {
      room.state.communityCards.push(...drawCards(room, TURN_OR_RIVER_CARD_COUNT));
    }

    room.state.street = nextStreet;
    room.state.actingPlayerId =
      nextStreet === "showdown" || nextStreet === "complete" ? null : selectActingPlayerId(room);

    const roster = buildRosterSnapshot(room);

    return {
      ...roster,
      advancedByPlayerId: actor.playerId,
      advancedByDisplayName: actor.displayName,
      previousStreet: currentStreet
    };
  }

  function getPlayerHandView(actorPlayerId: string, roomCode: string): PlayerHandViewSnapshot {
    const normalizedRoomCode = normalizeRoomCodeForHandAction(roomCode);
    const room = roomsByCode.get(normalizedRoomCode);

    if (!room) {
      throw new RoomHandStateError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    const actor = room.state.players.find((player) => player.playerId === actorPlayerId && player.isConnected);
    if (!actor) {
      throw new RoomHandStateError("ACTOR_NOT_FOUND", "Acting player is not active in this room.");
    }

    const revealAllHoleCards = room.state.street === "showdown" || room.state.street === "complete";
    const runtime = room.handRuntime;
    const actorHoleCards = runtime?.holeCardsByPlayerId.get(actorPlayerId) ?? [];

    const players = room.state.players
      .slice()
      .sort((left, right) => left.seatIndex - right.seatIndex)
      .map((player) => {
        const playerCards = runtime?.holeCardsByPlayerId.get(player.playerId) ?? [];
        const isSelf = player.playerId === actorPlayerId;

        if (isSelf) {
          return {
            playerId: player.playerId,
            displayName: player.displayName,
            seatIndex: player.seatIndex,
            isConnected: player.isConnected,
            isSelf: true,
            holeCards: [...playerCards],
            hiddenHoleCardCount: 0
          };
        }

        if (revealAllHoleCards) {
          return {
            playerId: player.playerId,
            displayName: player.displayName,
            seatIndex: player.seatIndex,
            isConnected: player.isConnected,
            isSelf: false,
            holeCards: [...playerCards],
            hiddenHoleCardCount: 0
          };
        }

        return {
          playerId: player.playerId,
          displayName: player.displayName,
          seatIndex: player.seatIndex,
          isConnected: player.isConnected,
          isSelf: false,
          holeCards: null,
          hiddenHoleCardCount: playerCards.length
        };
      });

    return {
      roomCode: room.roomCode,
      roomStatus: room.status,
      handNumber: room.state.handNumber,
      street: room.state.street,
      communityCards: room.state.communityCards.map((card) => card as CardCode),
      expectedNextActions: getExpectedNextActions(room.state.street, room.status),
      actingPlayerId: room.state.actingPlayerId,
      holeCards: [...actorHoleCards],
      players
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
    advanceHandPhase,
    getPlayerHandView,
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
