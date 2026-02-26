import { randomInt, randomUUID } from "node:crypto";
import { createRequire } from "node:module";

import {
  type BlindConfig,
  createEmptyRoomState,
  type RoomStateSnapshot,
  type Street
} from "../../shared/src/contracts.ts";

const ROOM_CODE_MIN = 0;
const ROOM_CODE_MAX_EXCLUSIVE = 1_000_000;
const ROOM_CODE_ATTEMPT_LIMIT = 1_000;
const RECONNECT_TOKEN_ATTEMPT_LIMIT = 64;
const DISPLAY_NAME_MAX_LENGTH = 24;
const DISPLAY_NAME_ALLOWED_PATTERN = /^[\p{L}\p{N} ._'-]+$/u;
const MAX_PLAYERS_PER_ROOM = 9;
const MIN_PLAYERS_TO_START = 2;
const MIN_BLIND_VALUE = 1;
const DEFAULT_BUY_IN_CHIPS = 1000;
const PRIVATE_CARDS_PER_PLAYER = 2;
const FLOP_CARD_COUNT = 3;
const TURN_OR_RIVER_CARD_COUNT = 1;
const HAND_STREET_SEQUENCE = ["preflop", "flop", "turn", "river", "showdown", "complete"] as const;
const CARD_RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "T", "J", "Q", "K", "A"] as const;
const CARD_SUITS = ["c", "d", "h", "s"] as const;
const STANDARD_DECK = CARD_SUITS.flatMap((suit) =>
  CARD_RANKS.map((rank) => `${rank}${suit}`)
);
const STANDARD_DECK_SET = new Set<string>(STANDARD_DECK);

type HandStreet = (typeof HAND_STREET_SEQUENCE)[number];
type CardCode = (typeof STANDARD_DECK)[number];
type CardSuit = (typeof CARD_SUITS)[number];

interface PokerSolverSolvedHand {
  name: string;
  descr: string;
  cards: Array<string | { toString(): string }>;
}

interface PokerSolverHandApi {
  solve(cards: string[]): PokerSolverSolvedHand;
  winners(hands: PokerSolverSolvedHand[]): PokerSolverSolvedHand[];
}

const require = createRequire(import.meta.url);
const { Hand: PokerSolverHand } = require("pokersolver") as { Hand: PokerSolverHandApi };

interface EvaluatedHand {
  label: string;
  bestFiveCards: CardCode[];
  solvedHand: PokerSolverSolvedHand;
}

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
  | "DISPLAY_NAME_INVALID_CHARACTERS"
  | "ROOM_CODE_EXHAUSTED";

export type RoomJoinErrorCode =
  | "DISPLAY_NAME_REQUIRED"
  | "DISPLAY_NAME_TOO_LONG"
  | "DISPLAY_NAME_INVALID_CHARACTERS"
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
  | "RESTART_DECISION_REQUIRED"
  | "ROOM_NOT_WAITING";

export type RoomBlindConfigErrorCode =
  | "ROOM_CODE_INVALID"
  | "ROOM_NOT_FOUND"
  | "ACTOR_NOT_FOUND"
  | "HOST_ONLY_ACTION"
  | "ROOM_NOT_WAITING"
  | "BLIND_VALUE_INVALID";

export type RoomChipConfigErrorCode =
  | "ROOM_CODE_INVALID"
  | "ROOM_NOT_FOUND"
  | "ACTOR_NOT_FOUND"
  | "HOST_ONLY_ACTION"
  | "ROOM_NOT_WAITING"
  | "TARGET_PLAYER_NOT_FOUND"
  | "CHIPS_VALUE_INVALID";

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

export type PlayerActionType = "fold" | "check" | "call" | "bet" | "raise" | "all-in";

export interface PlayerActionInput {
  type: PlayerActionType;
  amount?: number;
}

export type RoomActionErrorCode =
  | "ROOM_CODE_INVALID"
  | "ROOM_NOT_FOUND"
  | "ACTOR_NOT_FOUND"
  | "ROOM_NOT_IN_HAND"
  | "ACTION_SEQUENCE_INVALID"
  | "NOT_ACTOR_TURN"
  | "ACTION_NOT_ALLOWED"
  | "CHECK_NOT_ALLOWED"
  | "CALL_NOT_ALLOWED"
  | "BET_NOT_ALLOWED_WHEN_HIGH_BET_EXISTS"
  | "INVALID_BET_AMOUNT"
  | "INVALID_RAISE_AMOUNT"
  | "INSUFFICIENT_CHIPS";

export type RoomDisconnectErrorCode =
  | "ROOM_CODE_INVALID"
  | "ROOM_NOT_FOUND"
  | "PLAYER_NOT_FOUND";

export type RoomReconnectErrorCode =
  | "ROOM_CODE_INVALID"
  | "ROOM_NOT_FOUND"
  | "RECONNECT_TOKEN_INVALID"
  | "PLAYER_NOT_FOUND"
  | "DISPLAY_NAME_REQUIRED"
  | "DISPLAY_NAME_TOO_LONG"
  | "DISPLAY_NAME_INVALID_CHARACTERS"
  | "DISPLAY_NAME_MISMATCH";

export type RoomRestartDecisionErrorCode =
  | "ROOM_CODE_INVALID"
  | "ROOM_NOT_FOUND"
  | "ACTOR_NOT_FOUND"
  | "ROOM_NOT_IN_HAND"
  | "RESTART_NOT_REQUIRED"
  | "RESTART_ALREADY_CONFIRMED";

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

export class RoomBlindConfigError extends Error {
  readonly code: RoomBlindConfigErrorCode;

  constructor(code: RoomBlindConfigErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export class RoomChipConfigError extends Error {
  readonly code: RoomChipConfigErrorCode;

  constructor(code: RoomChipConfigErrorCode, message: string) {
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

export class RoomActionError extends Error {
  readonly code: RoomActionErrorCode;

  constructor(code: RoomActionErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export class RoomDisconnectError extends Error {
  readonly code: RoomDisconnectErrorCode;

  constructor(code: RoomDisconnectErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export class RoomReconnectError extends Error {
  readonly code: RoomReconnectErrorCode;

  constructor(code: RoomReconnectErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export class RoomRestartDecisionError extends Error {
  readonly code: RoomRestartDecisionErrorCode;

  constructor(code: RoomRestartDecisionErrorCode, message: string) {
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
  chips: number;
  hasFolded: boolean;
  isAllIn: boolean;
  currentBet: number;
  totalContribution: number;
}

export interface PotBreakdown {
  potIndex: number;
  kind: "main" | "side";
  amount: number;
  contributionCap: number;
  contributorPlayerIds: string[];
  eligiblePlayerIds: string[];
}

export interface ShowdownPlayerResult {
  playerId: string;
  displayName: string;
  seatIndex: number;
  bestHandLabel: string | null;
  bestFiveCards: CardCode[] | null;
}

export interface ShowdownPotResult {
  potIndex: number;
  kind: "main" | "side";
  amount: number;
  eligiblePlayerIds: string[];
  winnerPlayerIds: string[];
  winnerHandLabel: string | null;
  payoutByPlayerId: Record<string, number>;
}

export interface ShowdownSummary {
  resolvedAtStreet: "showdown";
  communityCards: CardCode[];
  playerResults: ShowdownPlayerResult[];
  potResults: ShowdownPotResult[];
  totalPayoutByPlayerId: Record<string, number>;
}

export type RestartReason = "cannot_continue";

export interface RestartPromptSnapshot {
  reason: RestartReason;
  message: string;
  requiredPlayerIds: string[];
  readyPlayerIds: string[];
}

export interface RoomRosterSnapshot {
  roomCode: string;
  roomStatus: RoomStatus;
  handNumber: number;
  street: Street;
  pot: number;
  highestBet: number;
  actingPlayerId: string | null;
  communityCards: CardCode[];
  blindConfig: BlindConfig;
  lockedBlindConfig: BlindConfig | null;
  dealerButtonSeatIndex: number | null;
  smallBlindPlayerId: string | null;
  bigBlindPlayerId: string | null;
  smallBlindAmountPosted: number;
  bigBlindAmountPosted: number;
  minimumRaiseAmount: number;
  currentBetByPlayerId: Record<string, number>;
  totalContributionByPlayerId: Record<string, number>;
  pendingActionPlayerIds: string[];
  pots: PotBreakdown[];
  showdownSummary: ShowdownSummary | null;
  restartPrompt: RestartPromptSnapshot | null;
  expectedNextActions: HandExpectedAction[];
  playerCount: number;
  players: RoomRosterPlayer[];
}

export interface PlayerHandViewPlayer {
  playerId: string;
  displayName: string;
  seatIndex: number;
  isConnected: boolean;
  chips: number;
  hasFolded: boolean;
  isAllIn: boolean;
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
  dealerButtonSeatIndex: number;
  smallBlindPlayerId: string;
  bigBlindPlayerId: string;
  smallBlindAmountPosted: number;
  bigBlindAmountPosted: number;
  lockedBlindConfig: BlindConfig;
  minimumRaiseAmount: number;
  currentBetByPlayerId: Map<string, number>;
  totalContributionByPlayerId: Map<string, number>;
  pendingActionPlayerIds: Set<string>;
  pots: PotBreakdown[];
  showdownSummary: ShowdownSummary | null;
}

interface RestartPromptState {
  reason: RestartReason;
  requiredPlayerIds: Set<string>;
  readyPlayerIds: Set<string>;
}

export interface RoomRecord {
  roomCode: string;
  hostPlayerId: string;
  hostDisplayName: string;
  buyInChips: number;
  createdAtMs: number;
  lastActivityAtMs: number;
  lastEmptyAtMs: number | null;
  activeConnectionCount: number;
  status: RoomStatus;
  state: RoomStateSnapshot;
  handRuntime: HandRuntime | null;
  dealerButtonSeatIndex: number | null;
  restartPrompt: RestartPromptState | null;
  reconnectTokenByPlayerId: Map<string, string>;
  playerIdByReconnectToken: Map<string, string>;
  lastAppliedActionSequenceByPlayerId: Map<string, number>;
}

export interface CreateRoomResult {
  roomCode: string;
  hostPlayerId: string;
  hostDisplayName: string;
  reconnectToken: string;
  role: "host";
  playerCount: number;
}

export interface JoinRoomResult extends RoomRosterSnapshot {
  joinedPlayerId: string;
  joinedDisplayName: string;
  reconnectToken: string;
  role: "player";
}

export interface ReconnectRoomResult extends RoomRosterSnapshot {
  reconnectedPlayerId: string;
  reconnectedDisplayName: string;
  reconnectToken: string;
  role: "host" | "player";
  changedConnectionState: boolean;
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

export interface ResolveShowdownResult extends RoomRosterSnapshot {
  resolvedByPlayerId: string;
  resolvedByDisplayName: string;
}

export interface PerformActionResult extends RoomRosterSnapshot {
  actedByPlayerId: string;
  actedByDisplayName: string;
  actionType: PlayerActionType;
  amountCommitted: number;
  totalContribution: number;
  actionSequenceMarker: number | null;
  actionSequenceStatus: "applied" | "replayed" | "stale";
}

export interface DisconnectPlayerResult extends RoomRosterSnapshot {
  disconnectedPlayerId: string;
  disconnectedDisplayName: string;
  disconnectedAtStreet: Street;
  autoFoldApplied: boolean;
  changedConnectionState: boolean;
}

export interface RestartDecisionResult extends RoomRosterSnapshot {
  restartedByPlayerId: string;
  restartedByDisplayName: string;
  restartApplied: boolean;
}

interface RoomStoreOptions {
  nextRoomCode?: () => string;
  nowMs?: () => number;
  nextHostPlayerId?: () => string;
  nextPlayerId?: () => string;
  nextReconnectToken?: () => string;
}

export interface RoomStore {
  createRoom(hostDisplayName: string): CreateRoomResult;
  joinRoom(playerDisplayName: string, roomCode: string): JoinRoomResult;
  reconnectPlayer(
    reconnectToken: string,
    roomCode: string,
    playerDisplayName?: string
  ): ReconnectRoomResult;
  leaveRoom(playerId: string, roomCode: string): LeaveRoomResult;
  disconnectPlayer(playerId: string, roomCode: string): DisconnectPlayerResult;
  setBlindConfig(
    actorPlayerId: string,
    roomCode: string,
    smallBlind: number,
    bigBlind: number
  ): RoomRosterSnapshot;
  setPlayerChips(
    actorPlayerId: string,
    roomCode: string,
    targetPlayerId: string,
    chips: number
  ): RoomRosterSnapshot;
  startGame(actorPlayerId: string, roomCode: string): StartGameResult;
  performAction(
    actorPlayerId: string,
    roomCode: string,
    action: PlayerActionInput,
    actionSequenceMarker?: number
  ): PerformActionResult;
  advanceHandPhase(
    actorPlayerId: string,
    roomCode: string,
    expectedCurrentStreet: string
  ): AdvanceHandPhaseResult;
  resolveShowdown(actorPlayerId: string, roomCode: string): ResolveShowdownResult;
  submitRestartDecision(actorPlayerId: string, roomCode: string): RestartDecisionResult;
  getPlayerHandView(actorPlayerId: string, roomCode: string): PlayerHandViewSnapshot;
  dissolveRoom(actorPlayerId: string, roomCode: string): DissolveRoomResult;
  cleanupIdleRooms(idleTimeoutMs: number): string[];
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

function defaultReconnectTokenGenerator(): string {
  return randomUUID().replaceAll("-", "");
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

  if (!DISPLAY_NAME_ALLOWED_PATTERN.test(displayName)) {
    throw new RoomCreationError(
      "DISPLAY_NAME_INVALID_CHARACTERS",
      "Display name may only include letters, numbers, spaces, periods, apostrophes, underscores, and hyphens."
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

function normalizeDisplayNameForReconnect(rawDisplayName: string): string {
  try {
    return normalizeDisplayName(rawDisplayName);
  } catch (error) {
    if (error instanceof RoomCreationError) {
      throw new RoomReconnectError(error.code, error.message);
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

function normalizeRoomCodeForDisconnect(rawRoomCode: string): string {
  const roomCode = rawRoomCode.trim();
  if (!/^\d{6}$/.test(roomCode)) {
    throw new RoomDisconnectError("ROOM_CODE_INVALID", "Room key must be exactly six numeric digits.");
  }
  return roomCode;
}

function normalizeRoomCodeForReconnect(rawRoomCode: string): string {
  const roomCode = rawRoomCode.trim();
  if (!/^\d{6}$/.test(roomCode)) {
    throw new RoomReconnectError("ROOM_CODE_INVALID", "Room key must be exactly six numeric digits.");
  }
  return roomCode;
}

function normalizeReconnectToken(rawReconnectToken: string): string {
  const reconnectToken = rawReconnectToken.trim();
  if (reconnectToken.length === 0) {
    throw new RoomReconnectError("RECONNECT_TOKEN_INVALID", "Reconnect token is required.");
  }
  return reconnectToken;
}

function normalizeRoomCodeForHostAction(rawRoomCode: string): string {
  const roomCode = rawRoomCode.trim();
  if (!/^\d{6}$/.test(roomCode)) {
    throw new RoomHostControlError("ROOM_CODE_INVALID", "Room key must be exactly six numeric digits.");
  }
  return roomCode;
}

function normalizeRoomCodeForBlindAction(rawRoomCode: string): string {
  const roomCode = rawRoomCode.trim();
  if (!/^\d{6}$/.test(roomCode)) {
    throw new RoomBlindConfigError("ROOM_CODE_INVALID", "Room key must be exactly six numeric digits.");
  }
  return roomCode;
}

function normalizeRoomCodeForChipAction(rawRoomCode: string): string {
  const roomCode = rawRoomCode.trim();
  if (!/^\d{6}$/.test(roomCode)) {
    throw new RoomChipConfigError("ROOM_CODE_INVALID", "Room key must be exactly six numeric digits.");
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

function normalizeRoomCodeForAction(rawRoomCode: string): string {
  const roomCode = rawRoomCode.trim();
  if (!/^\d{6}$/.test(roomCode)) {
    throw new RoomActionError("ROOM_CODE_INVALID", "Room key must be exactly six numeric digits.");
  }
  return roomCode;
}

function normalizeRoomCodeForRestartDecision(rawRoomCode: string): string {
  const roomCode = rawRoomCode.trim();
  if (!/^\d{6}$/.test(roomCode)) {
    throw new RoomRestartDecisionError("ROOM_CODE_INVALID", "Room key must be exactly six numeric digits.");
  }
  return roomCode;
}

function normalizeActionSequenceMarker(actionSequenceMarker: number): number {
  if (!Number.isInteger(actionSequenceMarker) || actionSequenceMarker <= 0) {
    throw new RoomActionError(
      "ACTION_SEQUENCE_INVALID",
      "actionSequence marker must be a positive integer when provided."
    );
  }
  return actionSequenceMarker;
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

function copyBlindConfig(blindConfig: BlindConfig): BlindConfig {
  return {
    smallBlind: blindConfig.smallBlind,
    bigBlind: blindConfig.bigBlind
  };
}

function normalizeBlindConfig(smallBlind: number, bigBlind: number): BlindConfig {
  if (!Number.isInteger(smallBlind) || !Number.isInteger(bigBlind)) {
    throw new RoomBlindConfigError(
      "BLIND_VALUE_INVALID",
      "Blind values must be positive integers."
    );
  }

  if (smallBlind < MIN_BLIND_VALUE || bigBlind < MIN_BLIND_VALUE) {
    throw new RoomBlindConfigError(
      "BLIND_VALUE_INVALID",
      "Blind values must be at least 1 chip."
    );
  }

  if (smallBlind > bigBlind) {
    throw new RoomBlindConfigError(
      "BLIND_VALUE_INVALID",
      "Small blind must be less than or equal to big blind."
    );
  }

  return { smallBlind, bigBlind };
}

function normalizePlayerChipAmount(chips: number): number {
  if (!Number.isInteger(chips) || chips <= 0) {
    throw new RoomChipConfigError(
      "CHIPS_VALUE_INVALID",
      "Player chips must be a positive integer."
    );
  }

  return chips;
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

function normalizeSolverCardCode(rawCard: string): CardCode {
  const normalized = rawCard.trim();
  const parsed = /^(10|[2-9TJQKA])([cdhs])$/i.exec(normalized);

  if (!parsed) {
    throw new RoomHandStateError("HAND_PHASE_OUT_OF_ORDER", `Invalid solver card ${rawCard}.`);
  }

  const rank = parsed[1]!.toUpperCase();
  const suit = parsed[2]!.toLowerCase() as CardSuit;
  const rankCode = rank === "10" ? "T" : rank;
  const cardCode = `${rankCode}${suit}`;

  if (!STANDARD_DECK_SET.has(cardCode)) {
    throw new RoomHandStateError("HAND_PHASE_OUT_OF_ORDER", `Invalid solver card ${rawCard}.`);
  }

  return cardCode as CardCode;
}

function normalizeSolverCards(cards: Array<string | { toString(): string }>): CardCode[] {
  return cards.map((card) => normalizeSolverCardCode(typeof card === "string" ? card : card.toString()));
}

function evaluateBestHandFromCards(cards: CardCode[]): EvaluatedHand {
  if (cards.length < 5) {
    throw new RoomHandStateError("HAND_PHASE_OUT_OF_ORDER", "Need at least five cards to evaluate showdown.");
  }

  try {
    const solvedHand = PokerSolverHand.solve(cards);
    return {
      label: solvedHand.name,
      bestFiveCards: normalizeSolverCards(solvedHand.cards),
      solvedHand
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to evaluate hand.";
    throw new RoomHandStateError("HAND_PHASE_OUT_OF_ORDER", message);
  }
}

export function createRoomStore(options: RoomStoreOptions = {}): RoomStore {
  const nextRoomCode = options.nextRoomCode ?? defaultRoomCodeGenerator;
  const nextHostPlayerId = options.nextHostPlayerId ?? defaultHostIdGenerator;
  const nextPlayerId = options.nextPlayerId ?? defaultPlayerIdGenerator;
  const nextReconnectToken = options.nextReconnectToken ?? defaultReconnectTokenGenerator;
  const nowMs = options.nowMs ?? (() => Date.now());

  const roomsByCode = new Map<string, RoomRecord>();

  function calculateActiveConnectionCount(room: RoomRecord): number {
    return room.state.players.filter((player) => player.isConnected).length;
  }

  function refreshRoomLifecycle(room: RoomRecord, touchActivity: boolean): void {
    const timestamp = nowMs();
    const activeConnectionCount = calculateActiveConnectionCount(room);
    room.activeConnectionCount = activeConnectionCount;

    if (activeConnectionCount === 0) {
      if (room.lastEmptyAtMs === null) {
        room.lastEmptyAtMs = timestamp;
      }
    } else {
      room.lastEmptyAtMs = null;
    }

    if (touchActivity) {
      room.lastActivityAtMs = timestamp;
    }
  }

  function buildRestartPromptSnapshot(room: RoomRecord): RestartPromptSnapshot | null {
    const prompt = room.restartPrompt;
    if (!prompt) {
      return null;
    }

    const requiredPlayerIds = room.state.players
      .filter((player) => player.isConnected && prompt.requiredPlayerIds.has(player.playerId))
      .slice()
      .sort((left, right) => left.seatIndex - right.seatIndex)
      .map((player) => player.playerId);
    const requiredSet = new Set(requiredPlayerIds);
    const readyPlayerIds = room.state.players
      .filter((player) => requiredSet.has(player.playerId) && prompt.readyPlayerIds.has(player.playerId))
      .slice()
      .sort((left, right) => left.seatIndex - right.seatIndex)
      .map((player) => player.playerId);

    if (requiredPlayerIds.length === 0) {
      return null;
    }

    const reasonMessageByReason: Record<RestartReason, string> = {
      cannot_continue: "Current table cannot continue with remaining stacks. All players must confirm restart."
    };

    return {
      reason: prompt.reason,
      message: reasonMessageByReason[prompt.reason],
      requiredPlayerIds,
      readyPlayerIds
    };
  }

  function pruneRestartPromptState(room: RoomRecord): void {
    const prompt = room.restartPrompt;
    if (!prompt) {
      return;
    }

    const connectedPlayerIdSet = new Set(
      room.state.players.filter((player) => player.isConnected).map((player) => player.playerId)
    );
    for (const playerId of [...prompt.requiredPlayerIds]) {
      if (!connectedPlayerIdSet.has(playerId)) {
        prompt.requiredPlayerIds.delete(playerId);
      }
    }
    for (const playerId of [...prompt.readyPlayerIds]) {
      if (!prompt.requiredPlayerIds.has(playerId)) {
        prompt.readyPlayerIds.delete(playerId);
      }
    }

    if (prompt.requiredPlayerIds.size === 0) {
      room.restartPrompt = null;
    }
  }

  function getConnectedPlayersWithChips(room: RoomRecord): RoomStateSnapshot["players"] {
    return room.state.players
      .filter((player) => player.isConnected && player.chips > 0)
      .slice()
      .sort((left, right) => left.seatIndex - right.seatIndex);
  }

  function canConfigurePreHand(room: RoomRecord): boolean {
    return (
      room.status === "waiting" ||
      (room.status === "in-hand" && room.state.street === "complete" && !room.restartPrompt)
    );
  }

  function shouldRequireRestartPromptAfterSettlement(
    room: RoomRecord,
    connectedBeforeSettlement: Set<string>
  ): boolean {
    const connectedParticipants = room.state.players.filter((player) =>
      connectedBeforeSettlement.has(player.playerId)
    );
    if (connectedParticipants.length < 2) {
      return false;
    }
    const participantsWithChips = connectedParticipants.filter((player) => player.chips > 0);
    return participantsWithChips.length <= 1;
  }

  function maybeApplyRestartWhenReady(room: RoomRecord): boolean {
    const prompt = room.restartPrompt;
    if (!prompt) {
      return false;
    }

    pruneRestartPromptState(room);
    if (!room.restartPrompt) {
      return false;
    }

    if (room.restartPrompt.requiredPlayerIds.size < 2) {
      return false;
    }

    for (const playerId of room.restartPrompt.requiredPlayerIds) {
      if (!room.restartPrompt.readyPlayerIds.has(playerId)) {
        return false;
      }
    }

    for (const player of room.state.players) {
      if (!room.restartPrompt.requiredPlayerIds.has(player.playerId)) {
        continue;
      }
      player.chips = room.buyInChips;
      player.hasFolded = false;
      player.isAllIn = false;
      player.isConnected = true;
    }

    room.state.pot = 0;
    room.state.highestBet = 0;
    room.state.actingPlayerId = null;
    room.state.communityCards = [];
    room.state.street = "complete";
    room.handRuntime = null;
    room.lastAppliedActionSequenceByPlayerId.clear();
    room.restartPrompt = null;
    return true;
  }

  function buildRosterSnapshot(room: RoomRecord): RoomRosterSnapshot {
    const runtime = room.handRuntime;
    const currentBetByPlayerId: Record<string, number> = {};
    const totalContributionByPlayerId: Record<string, number> = {};
    const pendingActionPlayerIds: string[] = [];
    const pots: PotBreakdown[] = [];
    let showdownSummary: ShowdownSummary | null = null;
    if (runtime) {
      for (const [playerId, amount] of runtime.currentBetByPlayerId.entries()) {
        currentBetByPlayerId[playerId] = amount;
      }
      for (const [playerId, amount] of runtime.totalContributionByPlayerId.entries()) {
        totalContributionByPlayerId[playerId] = amount;
      }
      for (const player of room.state.players.slice().sort((left, right) => left.seatIndex - right.seatIndex)) {
        if (runtime.pendingActionPlayerIds.has(player.playerId)) {
          pendingActionPlayerIds.push(player.playerId);
        }
      }
      for (const pot of runtime.pots) {
        pots.push({
          potIndex: pot.potIndex,
          kind: pot.kind,
          amount: pot.amount,
          contributionCap: pot.contributionCap,
          contributorPlayerIds: [...pot.contributorPlayerIds],
          eligiblePlayerIds: [...pot.eligiblePlayerIds]
        });
      }
      if (runtime.showdownSummary) {
        showdownSummary = {
          resolvedAtStreet: runtime.showdownSummary.resolvedAtStreet,
          communityCards: [...runtime.showdownSummary.communityCards],
          playerResults: runtime.showdownSummary.playerResults.map((player) => ({
            playerId: player.playerId,
            displayName: player.displayName,
            seatIndex: player.seatIndex,
            bestHandLabel: player.bestHandLabel,
            bestFiveCards: player.bestFiveCards ? [...player.bestFiveCards] : null
          })),
          potResults: runtime.showdownSummary.potResults.map((potResult) => ({
            potIndex: potResult.potIndex,
            kind: potResult.kind,
            amount: potResult.amount,
            eligiblePlayerIds: [...potResult.eligiblePlayerIds],
            winnerPlayerIds: [...potResult.winnerPlayerIds],
            winnerHandLabel: potResult.winnerHandLabel,
            payoutByPlayerId: { ...potResult.payoutByPlayerId }
          })),
          totalPayoutByPlayerId: { ...runtime.showdownSummary.totalPayoutByPlayerId }
        };
      }
    }

    return {
      roomCode: room.roomCode,
      roomStatus: room.status,
      handNumber: room.state.handNumber,
      street: room.state.street,
      pot: room.state.pot,
      highestBet: room.state.highestBet,
      actingPlayerId: room.state.actingPlayerId,
      communityCards: room.state.communityCards.map((card) => card as CardCode),
      blindConfig: copyBlindConfig(room.state.blindConfig),
      lockedBlindConfig: runtime ? copyBlindConfig(runtime.lockedBlindConfig) : null,
      dealerButtonSeatIndex: room.dealerButtonSeatIndex,
      smallBlindPlayerId: runtime?.smallBlindPlayerId ?? null,
      bigBlindPlayerId: runtime?.bigBlindPlayerId ?? null,
      smallBlindAmountPosted: runtime?.smallBlindAmountPosted ?? 0,
      bigBlindAmountPosted: runtime?.bigBlindAmountPosted ?? 0,
      minimumRaiseAmount: runtime?.minimumRaiseAmount ?? 0,
      currentBetByPlayerId,
      totalContributionByPlayerId,
      pendingActionPlayerIds,
      pots,
      showdownSummary,
      restartPrompt: buildRestartPromptSnapshot(room),
      expectedNextActions: getExpectedNextActions(room.state.street, room.status),
      playerCount: room.state.players.filter((player) => player.isConnected).length,
      players: room.state.players.map((player) => ({
        playerId: player.playerId,
        displayName: player.displayName,
        seatIndex: player.seatIndex,
        isHost: player.playerId === room.hostPlayerId,
        isConnected: player.isConnected,
        chips: player.chips,
        hasFolded: player.hasFolded,
        isAllIn: player.isAllIn,
        currentBet: currentBetByPlayerId[player.playerId] ?? 0,
        totalContribution: totalContributionByPlayerId[player.playerId] ?? 0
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

  function issueReconnectToken(room: RoomRecord): string {
    for (let attempts = 0; attempts < RECONNECT_TOKEN_ATTEMPT_LIMIT; attempts += 1) {
      const candidate = nextReconnectToken().trim();
      if (candidate.length > 0 && !room.playerIdByReconnectToken.has(candidate)) {
        return candidate;
      }
    }

    throw new RoomCreationError(
      "ROOM_CODE_EXHAUSTED",
      "Unable to allocate reconnect token for room participant."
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

    const createdAtMs = nowMs();
    const record: RoomRecord = {
      roomCode,
      hostPlayerId,
      hostDisplayName: normalizedDisplayName,
      buyInChips: state.players[0]?.chips ?? DEFAULT_BUY_IN_CHIPS,
      createdAtMs,
      lastActivityAtMs: createdAtMs,
      lastEmptyAtMs: null,
      activeConnectionCount: 1,
      status: "waiting",
      state,
      handRuntime: null,
      dealerButtonSeatIndex: null,
      restartPrompt: null,
      reconnectTokenByPlayerId: new Map<string, string>(),
      playerIdByReconnectToken: new Map<string, string>(),
      lastAppliedActionSequenceByPlayerId: new Map<string, number>()
    };
    const reconnectToken = issueReconnectToken(record);
    record.reconnectTokenByPlayerId.set(hostPlayerId, reconnectToken);
    record.playerIdByReconnectToken.set(reconnectToken, hostPlayerId);

    roomsByCode.set(roomCode, record);

    return {
      roomCode,
      hostPlayerId,
      hostDisplayName: normalizedDisplayName,
      reconnectToken,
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
    let reconnectToken = "";
    const reusableSeat = room.state.players.find((player) => !player.isConnected);

    if (reusableSeat) {
      const previousPlayerId = reusableSeat.playerId;
      const previousReconnectToken = room.reconnectTokenByPlayerId.get(previousPlayerId);
      if (previousReconnectToken) {
        room.playerIdByReconnectToken.delete(previousReconnectToken);
      }
      room.reconnectTokenByPlayerId.delete(previousPlayerId);
      room.lastAppliedActionSequenceByPlayerId.delete(previousPlayerId);

      joinedPlayerId = nextPlayerId();
      reusableSeat.playerId = joinedPlayerId;
      reusableSeat.displayName = normalizedDisplayName;
      reusableSeat.chips = room.buyInChips;
      reusableSeat.hasFolded = false;
      reusableSeat.isAllIn = false;
      reusableSeat.isConnected = true;
      reconnectToken = issueReconnectToken(room);
    } else {
      joinedPlayerId = nextPlayerId();
      room.state.players.push({
        playerId: joinedPlayerId,
        displayName: normalizedDisplayName,
        seatIndex: room.state.players.length,
        chips: room.buyInChips,
        hasFolded: false,
        isAllIn: false,
        isConnected: true
      });
      reconnectToken = issueReconnectToken(room);
    }
    room.reconnectTokenByPlayerId.set(joinedPlayerId, reconnectToken);
    room.playerIdByReconnectToken.set(reconnectToken, joinedPlayerId);
    ensureConnectedHost(room);
    refreshRoomLifecycle(room, true);

    const roster = buildRosterSnapshot(room);
    return {
      ...roster,
      joinedPlayerId,
      joinedDisplayName: normalizedDisplayName,
      reconnectToken,
      role: "player"
    };
  }

  function reconnectPlayer(
    reconnectToken: string,
    roomCode: string,
    playerDisplayName?: string
  ): ReconnectRoomResult {
    const normalizedRoomCode = normalizeRoomCodeForReconnect(roomCode);
    const normalizedReconnectToken = normalizeReconnectToken(reconnectToken);
    const room = roomsByCode.get(normalizedRoomCode);

    if (!room) {
      throw new RoomReconnectError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    const playerId = room.playerIdByReconnectToken.get(normalizedReconnectToken);
    if (!playerId) {
      throw new RoomReconnectError("RECONNECT_TOKEN_INVALID", "Reconnect token is invalid for this room.");
    }

    const player = room.state.players.find((entry) => entry.playerId === playerId);
    if (!player) {
      room.playerIdByReconnectToken.delete(normalizedReconnectToken);
      throw new RoomReconnectError("PLAYER_NOT_FOUND", "Reconnect player session no longer exists.");
    }

    if (typeof playerDisplayName === "string") {
      const normalizedDisplayName = normalizeDisplayNameForReconnect(playerDisplayName);
      if (normalizedDisplayName !== player.displayName) {
        throw new RoomReconnectError(
          "DISPLAY_NAME_MISMATCH",
          "Reconnect display name does not match the original session."
        );
      }
    }

    const changedConnectionState = !player.isConnected;
    if (changedConnectionState) {
      player.isConnected = true;
    }
    ensureConnectedHost(room);
    refreshRoomLifecycle(room, true);

    const roster = buildRosterSnapshot(room);
    return {
      ...roster,
      reconnectedPlayerId: player.playerId,
      reconnectedDisplayName: player.displayName,
      reconnectToken: normalizedReconnectToken,
      role: player.playerId === room.hostPlayerId ? "host" : "player",
      changedConnectionState
    };
  }

  function leaveRoom(playerId: string, roomCode: string): LeaveRoomResult {
    const normalizedRoomCode = normalizeRoomCodeForLeave(roomCode);

    const room = roomsByCode.get(normalizedRoomCode);
    if (!room) {
      throw new RoomLeaveError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    const canLeaveDuringRestartPrompt =
      room.status === "in-hand" && room.state.street === "complete" && !!room.restartPrompt;
    if (room.status !== "waiting" && !canLeaveDuringRestartPrompt) {
      throw new RoomLeaveError("ROOM_NOT_WAITING", "Cannot leave room after game has started.");
    }

    const player = room.state.players.find((entry) => entry.playerId === playerId && entry.isConnected);
    if (!player) {
      throw new RoomLeaveError("PLAYER_NOT_FOUND", "Player is not active in this room.");
    }

    if (player.playerId === room.hostPlayerId && room.status === "waiting") {
      throw new RoomLeaveError("HOST_LEAVE_NOT_ALLOWED", "Host cannot leave room in waiting state.");
    }

    player.isConnected = false;
    if (room.restartPrompt) {
      room.restartPrompt.requiredPlayerIds.delete(player.playerId);
      room.restartPrompt.readyPlayerIds.delete(player.playerId);
      pruneRestartPromptState(room);
      maybeApplyRestartWhenReady(room);
    }
    ensureConnectedHost(room);
    refreshRoomLifecycle(room, true);

    const roster = buildRosterSnapshot(room);

    return {
      ...roster,
      leftPlayerId: player.playerId,
      leftDisplayName: player.displayName
    };
  }

  function disconnectPlayer(playerId: string, roomCode: string): DisconnectPlayerResult {
    const normalizedRoomCode = normalizeRoomCodeForDisconnect(roomCode);
    const room = roomsByCode.get(normalizedRoomCode);

    if (!room) {
      throw new RoomDisconnectError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    const player = room.state.players.find((entry) => entry.playerId === playerId);
    if (!player) {
      throw new RoomDisconnectError("PLAYER_NOT_FOUND", "Player is not registered in this room.");
    }

    const disconnectedAtStreet = room.state.street;
    let autoFoldApplied = false;
    const changedConnectionState = player.isConnected;
    if (changedConnectionState) {
      player.isConnected = false;
    }

    if (room.status === "in-hand" && room.handRuntime) {
      const runtime = requireHandRuntime(room);
      if (!player.hasFolded && !player.isAllIn && player.chips > 0) {
        player.hasFolded = true;
        autoFoldApplied = true;
      }

      runtime.pendingActionPlayerIds.delete(player.playerId);
      const wasActing = room.state.actingPlayerId === player.playerId;
      const streetBefore = room.state.street;
      maybeAdvanceStreetAfterAction(room, runtime);
      if (wasActing && room.state.street === streetBefore) {
        room.state.actingPlayerId = selectNextPendingActionPlayer(room, runtime, player.seatIndex);
      }

      recomputePotBreakdown(room, runtime);
    }
    if (room.restartPrompt) {
      room.restartPrompt.requiredPlayerIds.delete(player.playerId);
      room.restartPrompt.readyPlayerIds.delete(player.playerId);
      pruneRestartPromptState(room);
      maybeApplyRestartWhenReady(room);
    }
    ensureConnectedHost(room);
    refreshRoomLifecycle(room, true);

    const roster = buildRosterSnapshot(room);
    return {
      ...roster,
      disconnectedPlayerId: player.playerId,
      disconnectedDisplayName: player.displayName,
      disconnectedAtStreet,
      autoFoldApplied,
      changedConnectionState
    };
  }

  function getConnectedPlayersSorted(room: RoomRecord): RoomStateSnapshot["players"] {
    return room.state.players
      .filter((player) => player.isConnected)
      .slice()
      .sort((left, right) => left.seatIndex - right.seatIndex);
  }

  function selectNextConnectedPlayerAfterSeat(
    connected: RoomStateSnapshot["players"],
    seatIndex: number
  ): RoomStateSnapshot["players"][number] | null {
    const next = connected.find((player) => player.seatIndex > seatIndex);
    return next ?? connected[0] ?? null;
  }

  function determineDealerSeatIndex(
    room: RoomRecord,
    connected: RoomStateSnapshot["players"]
  ): number {
    if (connected.length === 0) {
      throw new RoomHostControlError("INVALID_PLAYER_COUNT_TO_START", "No connected players for dealer selection.");
    }

    if (room.dealerButtonSeatIndex === null) {
      return connected[0]!.seatIndex;
    }

    const nextDealer = selectNextConnectedPlayerAfterSeat(connected, room.dealerButtonSeatIndex);
    return nextDealer?.seatIndex ?? connected[0]!.seatIndex;
  }

  function getBlindPlayersForHand(
    connected: RoomStateSnapshot["players"],
    dealerSeatIndex: number
  ): {
    smallBlindPlayer: RoomStateSnapshot["players"][number];
    bigBlindPlayer: RoomStateSnapshot["players"][number];
  } {
    const dealerIndex = connected.findIndex((player) => player.seatIndex === dealerSeatIndex);
    if (dealerIndex < 0) {
      throw new RoomHostControlError("INVALID_PLAYER_COUNT_TO_START", "Dealer seat is not active.");
    }

    if (connected.length === 2) {
      return {
        smallBlindPlayer: connected[dealerIndex]!,
        bigBlindPlayer: connected[(dealerIndex + 1) % 2]!
      };
    }

    return {
      smallBlindPlayer: connected[(dealerIndex + 1) % connected.length]!,
      bigBlindPlayer: connected[(dealerIndex + 2) % connected.length]!
    };
  }

  function postBlind(player: RoomStateSnapshot["players"][number], requestedAmount: number): number {
    const postedAmount = Math.min(player.chips, requestedAmount);
    player.chips -= postedAmount;
    if (player.chips === 0) {
      player.isAllIn = true;
    }
    return postedAmount;
  }

  function initializeHandRuntime(
    room: RoomRecord,
    params: {
      dealerButtonSeatIndex: number;
      smallBlindPlayerId: string;
      bigBlindPlayerId: string;
      smallBlindAmountPosted: number;
      bigBlindAmountPosted: number;
      lockedBlindConfig: BlindConfig;
    }
  ): void {
    const connected = getConnectedPlayersSorted(room);
    const deck = createShuffledDeck();
    const holeCardsByPlayerId = new Map<string, CardCode[]>();
    const currentBetByPlayerId = new Map<string, number>();
    const totalContributionByPlayerId = new Map<string, number>();

    for (const player of connected) {
      holeCardsByPlayerId.set(player.playerId, []);
      currentBetByPlayerId.set(player.playerId, 0);
      totalContributionByPlayerId.set(player.playerId, 0);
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
      holeCardsByPlayerId,
      dealerButtonSeatIndex: params.dealerButtonSeatIndex,
      smallBlindPlayerId: params.smallBlindPlayerId,
      bigBlindPlayerId: params.bigBlindPlayerId,
      smallBlindAmountPosted: params.smallBlindAmountPosted,
      bigBlindAmountPosted: params.bigBlindAmountPosted,
      lockedBlindConfig: copyBlindConfig(params.lockedBlindConfig),
      minimumRaiseAmount: params.lockedBlindConfig.bigBlind,
      currentBetByPlayerId,
      totalContributionByPlayerId,
      pendingActionPlayerIds: new Set<string>(),
      pots: [],
      showdownSummary: null
    };

    currentBetByPlayerId.set(params.smallBlindPlayerId, params.smallBlindAmountPosted);
    currentBetByPlayerId.set(params.bigBlindPlayerId, params.bigBlindAmountPosted);
    totalContributionByPlayerId.set(params.smallBlindPlayerId, params.smallBlindAmountPosted);
    totalContributionByPlayerId.set(params.bigBlindPlayerId, params.bigBlindAmountPosted);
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

  function isPlayerActionable(player: RoomStateSnapshot["players"][number]): boolean {
    return player.isConnected && !player.hasFolded && !player.isAllIn && player.chips > 0;
  }

  function getActionablePlayersSorted(room: RoomRecord): RoomStateSnapshot["players"] {
    return room.state.players
      .filter((player) => isPlayerActionable(player))
      .slice()
      .sort((left, right) => left.seatIndex - right.seatIndex);
  }

  function getActiveNonFoldedPlayersSorted(room: RoomRecord): RoomStateSnapshot["players"] {
    return room.state.players
      .filter((player) => player.isConnected && !player.hasFolded)
      .slice()
      .sort((left, right) => left.seatIndex - right.seatIndex);
  }

  function selectFirstPostflopActor(room: RoomRecord): string | null {
    const actionable = getActionablePlayersSorted(room);
    if (actionable.length === 0) {
      return null;
    }

    const dealerSeatIndex = room.handRuntime?.dealerButtonSeatIndex ?? room.dealerButtonSeatIndex;
    if (dealerSeatIndex === null) {
      return actionable[0]?.playerId ?? null;
    }

    const next = selectNextConnectedPlayerAfterSeat(actionable, dealerSeatIndex);
    return next?.playerId ?? actionable[0]?.playerId ?? null;
  }

  function setPendingActionPlayersForRound(
    room: RoomRecord,
    runtime: HandRuntime,
    actingPlayerId: string | null
  ): void {
    runtime.pendingActionPlayerIds.clear();
    const actionable = getActionablePlayersSorted(room);
    if (!actingPlayerId || actionable.length === 0) {
      return;
    }

    const firstIndex = actionable.findIndex((player) => player.playerId === actingPlayerId);
    if (firstIndex < 0) {
      for (const player of actionable) {
        runtime.pendingActionPlayerIds.add(player.playerId);
      }
      return;
    }

    for (let offset = 0; offset < actionable.length; offset += 1) {
      const current = actionable[(firstIndex + offset) % actionable.length];
      if (current) {
        runtime.pendingActionPlayerIds.add(current.playerId);
      }
    }
  }

  function prunePendingActionPlayers(room: RoomRecord, runtime: HandRuntime): void {
    for (const playerId of [...runtime.pendingActionPlayerIds]) {
      const player = room.state.players.find((entry) => entry.playerId === playerId);
      if (!player || !isPlayerActionable(player)) {
        runtime.pendingActionPlayerIds.delete(playerId);
      }
    }
  }

  function resetPendingActionPlayersAfterBetIncrease(
    room: RoomRecord,
    runtime: HandRuntime,
    actorPlayerId: string
  ): void {
    runtime.pendingActionPlayerIds.clear();
    const actionable = getActionablePlayersSorted(room);
    for (const player of actionable) {
      if (player.playerId !== actorPlayerId) {
        runtime.pendingActionPlayerIds.add(player.playerId);
      }
    }
  }

  function resetRoundBets(room: RoomRecord, runtime: HandRuntime): void {
    room.state.highestBet = 0;
    runtime.minimumRaiseAmount = runtime.lockedBlindConfig.bigBlind;
    for (const [playerId] of runtime.currentBetByPlayerId.entries()) {
      runtime.currentBetByPlayerId.set(playerId, 0);
    }
  }

  function recomputePotBreakdown(room: RoomRecord, runtime: HandRuntime): void {
    const contributionEntries = room.state.players
      .map((player) => ({
        player,
        contribution: runtime.totalContributionByPlayerId.get(player.playerId) ?? 0
      }))
      .filter((entry) => entry.contribution > 0)
      .sort((left, right) => {
        if (left.contribution !== right.contribution) {
          return left.contribution - right.contribution;
        }
        return left.player.seatIndex - right.player.seatIndex;
      });

    if (contributionEntries.length === 0) {
      runtime.pots = [];
      return;
    }

    let previousLevel = 0;
    const pots: PotBreakdown[] = [];
    const distinctLevels = [...new Set(contributionEntries.map((entry) => entry.contribution))];

    for (const level of distinctLevels) {
      const increment = level - previousLevel;
      if (increment <= 0) {
        continue;
      }

      const participants = contributionEntries
        .filter((entry) => entry.contribution >= level)
        .map((entry) => entry.player)
        .sort((left, right) => left.seatIndex - right.seatIndex);

      const contributorPlayerIds = participants.map((player) => player.playerId);
      const eligiblePlayerIds = participants
        .filter((player) => !player.hasFolded)
        .map((player) => player.playerId);
      const amount = increment * participants.length;

      pots.push({
        potIndex: pots.length,
        kind: pots.length === 0 ? "main" : "side",
        amount,
        contributionCap: level,
        contributorPlayerIds,
        eligiblePlayerIds
      });

      previousLevel = level;
    }

    runtime.pots = pots;
  }

  function buildShowdownSummary(room: RoomRecord, runtime: HandRuntime): ShowdownSummary {
    if (room.state.communityCards.length < 5) {
      throw new RoomHandStateError("HAND_PHASE_OUT_OF_ORDER", "Showdown requires five community cards.");
    }

    const playersById = new Map(room.state.players.map((player) => [player.playerId, player] as const));
    const communityCards = room.state.communityCards.map((card) => card as CardCode);
    const evaluationByPlayerId = new Map<string, EvaluatedHand>();
    const playerResults: ShowdownPlayerResult[] = [];

    for (const player of room.state.players.slice().sort((left, right) => left.seatIndex - right.seatIndex)) {
      const holeCards = runtime.holeCardsByPlayerId.get(player.playerId) ?? [];
      const eligibleForAnyPot = runtime.pots.some((pot) => pot.eligiblePlayerIds.includes(player.playerId));

      if (!eligibleForAnyPot || holeCards.length < 2) {
        playerResults.push({
          playerId: player.playerId,
          displayName: player.displayName,
          seatIndex: player.seatIndex,
          bestHandLabel: null,
          bestFiveCards: null
        });
        continue;
      }

      const evaluated = evaluateBestHandFromCards([...holeCards, ...communityCards]);
      evaluationByPlayerId.set(player.playerId, evaluated);
      playerResults.push({
        playerId: player.playerId,
        displayName: player.displayName,
        seatIndex: player.seatIndex,
        bestHandLabel: evaluated.label,
        bestFiveCards: [...evaluated.bestFiveCards]
      });
    }

    const totalPayoutByPlayerId: Record<string, number> = {};
    const potResults: ShowdownPotResult[] = [];

    for (const pot of runtime.pots) {
      const eligiblePlayerIds = pot.eligiblePlayerIds.filter((playerId) => evaluationByPlayerId.has(playerId));
      const eligibleEvaluations = eligiblePlayerIds
        .map((playerId) => ({
          playerId,
          evaluated: evaluationByPlayerId.get(playerId)!
        }))
        .sort((left, right) => {
          const leftSeat = playersById.get(left.playerId)?.seatIndex ?? 0;
          const rightSeat = playersById.get(right.playerId)?.seatIndex ?? 0;
          return leftSeat - rightSeat;
        });

      if (eligibleEvaluations.length === 0) {
        potResults.push({
          potIndex: pot.potIndex,
          kind: pot.kind,
          amount: pot.amount,
          eligiblePlayerIds,
          winnerPlayerIds: [],
          winnerHandLabel: null,
          payoutByPlayerId: {}
        });
        continue;
      }

      let winningHands: PokerSolverSolvedHand[];
      try {
        winningHands = PokerSolverHand.winners(
          eligibleEvaluations.map((contender) => contender.evaluated.solvedHand)
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to compare showdown hands.";
        throw new RoomHandStateError("HAND_PHASE_OUT_OF_ORDER", message);
      }
      const winningHandSet = new Set(winningHands);
      const winnerPlayerIds = eligibleEvaluations
        .filter((contender) => winningHandSet.has(contender.evaluated.solvedHand))
        .map((contender) => contender.playerId);

      if (winnerPlayerIds.length === 0) {
        potResults.push({
          potIndex: pot.potIndex,
          kind: pot.kind,
          amount: pot.amount,
          eligiblePlayerIds,
          winnerPlayerIds: [],
          winnerHandLabel: null,
          payoutByPlayerId: {}
        });
        continue;
      }

      const payoutByPlayerId: Record<string, number> = {};
      const equalShare = Math.floor(pot.amount / winnerPlayerIds.length);
      const remainder = pot.amount % winnerPlayerIds.length;

      for (let index = 0; index < winnerPlayerIds.length; index += 1) {
        const winnerId = winnerPlayerIds[index]!;
        const awarded = equalShare + (index < remainder ? 1 : 0);
        payoutByPlayerId[winnerId] = awarded;
        totalPayoutByPlayerId[winnerId] = (totalPayoutByPlayerId[winnerId] ?? 0) + awarded;
      }

      potResults.push({
        potIndex: pot.potIndex,
        kind: pot.kind,
        amount: pot.amount,
        eligiblePlayerIds,
        winnerPlayerIds,
        winnerHandLabel: winningHands[0]?.name ?? null,
        payoutByPlayerId
      });
    }

    return {
      resolvedAtStreet: "showdown",
      communityCards: [...communityCards],
      playerResults,
      potResults,
      totalPayoutByPlayerId
    };
  }

  function ensureConnectedHost(room: RoomRecord): void {
    const hostStillConnected = room.state.players.some(
      (player) => player.playerId === room.hostPlayerId && player.isConnected
    );
    if (hostStillConnected) {
      return;
    }

    const nextHost = room.state.players
      .filter((player) => player.isConnected)
      .slice()
      .sort((left, right) => left.seatIndex - right.seatIndex)[0];

    if (!nextHost) {
      return;
    }

    room.hostPlayerId = nextHost.playerId;
    room.hostDisplayName = nextHost.displayName;
    room.state.hostPlayerId = nextHost.playerId;
  }

  function settleShowdownForHandCompletion(room: RoomRecord, runtime: HandRuntime): void {
    const showdownSummary = runtime.showdownSummary;
    if (!showdownSummary) {
      throw new RoomHandStateError(
        "HAND_PHASE_OUT_OF_ORDER",
        "Showdown must be resolved before completing the hand."
      );
    }

    const connectedBeforeSettlement = new Set(
      room.state.players.filter((player) => player.isConnected).map((player) => player.playerId)
    );

    for (const player of room.state.players) {
      const payout = showdownSummary.totalPayoutByPlayerId[player.playerId] ?? 0;
      player.chips += payout;
      if (player.chips <= 0) {
        player.chips = 0;
      }
    }

    const requiresRestartPrompt = shouldRequireRestartPromptAfterSettlement(room, connectedBeforeSettlement);

    for (const player of room.state.players) {
      if (player.chips <= 0) {
        const preserveConnectionForRestart =
          requiresRestartPrompt && connectedBeforeSettlement.has(player.playerId);
        player.isConnected = preserveConnectionForRestart ? true : false;
        player.hasFolded = true;
        player.isAllIn = true;
        continue;
      }

      player.hasFolded = false;
      player.isAllIn = false;
    }

    if (requiresRestartPrompt) {
      const requiredPlayerIds = room.state.players
        .filter((player) => player.isConnected && connectedBeforeSettlement.has(player.playerId))
        .map((player) => player.playerId);
      room.restartPrompt = {
        reason: "cannot_continue",
        requiredPlayerIds: new Set(requiredPlayerIds),
        readyPlayerIds: new Set<string>()
      };
      pruneRestartPromptState(room);
    } else {
      room.restartPrompt = null;
    }

    ensureConnectedHost(room);
  }

  function revealCardsForStreet(room: RoomRecord, street: HandStreet): void {
    if (street === "flop") {
      room.state.communityCards.push(...drawCards(room, FLOP_CARD_COUNT));
      return;
    }

    if (street === "turn" || street === "river") {
      room.state.communityCards.push(...drawCards(room, TURN_OR_RIVER_CARD_COUNT));
    }
  }

  function revealRemainingCommunityCardsForShowdown(room: RoomRecord): void {
    const remaining = Math.max(0, 5 - room.state.communityCards.length);
    if (remaining > 0) {
      room.state.communityCards.push(...drawCards(room, remaining));
    }
  }

  function shouldShortCircuitToShowdown(room: RoomRecord, runtime: HandRuntime): boolean {
    const activePlayers = getActiveNonFoldedPlayersSorted(room);
    if (activePlayers.length <= 1) {
      return true;
    }

    if (runtime.pendingActionPlayerIds.size > 0) {
      return false;
    }

    const actionable = getActionablePlayersSorted(room);
    return actionable.length <= 1;
  }

  function maybeAdvanceStreetAfterAction(room: RoomRecord, runtime: HandRuntime): void {
    prunePendingActionPlayers(room, runtime);
    const currentStreet = room.state.street;
    if (!isHandStreet(currentStreet)) {
      return;
    }

    if (currentStreet === "showdown" || currentStreet === "complete") {
      room.state.actingPlayerId = null;
      runtime.pendingActionPlayerIds.clear();
      return;
    }

    if (shouldShortCircuitToShowdown(room, runtime)) {
      revealRemainingCommunityCardsForShowdown(room);
      room.state.street = "showdown";
      room.state.actingPlayerId = null;
      runtime.pendingActionPlayerIds.clear();
      runtime.showdownSummary = null;
      return;
    }

    const settled = runtime.pendingActionPlayerIds.size === 0;
    if (!settled) {
      return;
    }

    const nextStreet = NEXT_STREET_BY_CURRENT[currentStreet];
    if (!nextStreet) {
      room.state.actingPlayerId = null;
      runtime.pendingActionPlayerIds.clear();
      return;
    }

    if (nextStreet === "showdown") {
      revealRemainingCommunityCardsForShowdown(room);
      room.state.street = "showdown";
      room.state.actingPlayerId = null;
      runtime.pendingActionPlayerIds.clear();
      runtime.showdownSummary = null;
      return;
    }

    room.state.street = nextStreet;
    runtime.showdownSummary = null;
    revealCardsForStreet(room, nextStreet);
    resetRoundBets(room, runtime);
    const nextActor = selectFirstPostflopActor(room);
    room.state.actingPlayerId = nextActor;
    setPendingActionPlayersForRound(room, runtime, nextActor);
    prunePendingActionPlayers(room, runtime);
    if (runtime.pendingActionPlayerIds.size === 0 && shouldShortCircuitToShowdown(room, runtime)) {
      revealRemainingCommunityCardsForShowdown(room);
      room.state.street = "showdown";
      room.state.actingPlayerId = null;
      runtime.pendingActionPlayerIds.clear();
      runtime.showdownSummary = null;
    }
  }

  function selectNextPendingActionPlayer(
    room: RoomRecord,
    runtime: HandRuntime,
    currentSeatIndex: number
  ): string | null {
    const candidates = getActionablePlayersSorted(room).filter((player) =>
      runtime.pendingActionPlayerIds.has(player.playerId)
    );
    if (candidates.length === 0) {
      return null;
    }

    const next = selectNextConnectedPlayerAfterSeat(candidates, currentSeatIndex);
    return next?.playerId ?? candidates[0]?.playerId ?? null;
  }

  function setBlindConfig(
    actorPlayerId: string,
    roomCode: string,
    smallBlind: number,
    bigBlind: number
  ): RoomRosterSnapshot {
    const normalizedRoomCode = normalizeRoomCodeForBlindAction(roomCode);
    const normalizedBlindConfig = normalizeBlindConfig(smallBlind, bigBlind);

    const room = roomsByCode.get(normalizedRoomCode);
    if (!room) {
      throw new RoomBlindConfigError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    const actor = room.state.players.find((player) => player.playerId === actorPlayerId && player.isConnected);
    if (!actor) {
      throw new RoomBlindConfigError("ACTOR_NOT_FOUND", "Acting player is not active in this room.");
    }

    if (actor.playerId !== room.hostPlayerId) {
      throw new RoomBlindConfigError("HOST_ONLY_ACTION", "Only host may configure blind values.");
    }

    if (!canConfigurePreHand(room)) {
      throw new RoomBlindConfigError(
        "ROOM_NOT_WAITING",
        "Blind values can only be configured before the next hand starts."
      );
    }

    room.state.blindConfig = normalizedBlindConfig;
    refreshRoomLifecycle(room, true);
    return buildRosterSnapshot(room);
  }

  function setPlayerChips(
    actorPlayerId: string,
    roomCode: string,
    targetPlayerId: string,
    chips: number
  ): RoomRosterSnapshot {
    const normalizedRoomCode = normalizeRoomCodeForChipAction(roomCode);
    const normalizedChips = normalizePlayerChipAmount(chips);

    const room = roomsByCode.get(normalizedRoomCode);
    if (!room) {
      throw new RoomChipConfigError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    const actor = room.state.players.find((player) => player.playerId === actorPlayerId && player.isConnected);
    if (!actor) {
      throw new RoomChipConfigError("ACTOR_NOT_FOUND", "Acting player is not active in this room.");
    }

    if (actor.playerId !== room.hostPlayerId) {
      throw new RoomChipConfigError("HOST_ONLY_ACTION", "Only host may configure player chips.");
    }

    if (!canConfigurePreHand(room)) {
      throw new RoomChipConfigError(
        "ROOM_NOT_WAITING",
        "Player chips can only be configured before the next hand starts."
      );
    }

    const target = room.state.players.find(
      (player) => player.playerId === targetPlayerId && player.isConnected
    );
    if (!target) {
      throw new RoomChipConfigError(
        "TARGET_PLAYER_NOT_FOUND",
        "Target player is not active in this room."
      );
    }

    target.chips = normalizedChips;
    target.hasFolded = false;
    target.isAllIn = false;
    refreshRoomLifecycle(room, true);
    return buildRosterSnapshot(room);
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

    const canStartFromWaiting = room.status === "waiting";
    const canStartFromComplete = room.status === "in-hand" && room.state.street === "complete";
    if (!canStartFromWaiting && !canStartFromComplete) {
      throw new RoomHostControlError(
        "ROOM_NOT_WAITING",
        "Game can only start from waiting lobby or completed hand state."
      );
    }

    if (canStartFromComplete && room.restartPrompt) {
      throw new RoomHostControlError(
        "RESTART_DECISION_REQUIRED",
        "All connected players must choose restart or leave before starting next hand."
      );
    }

    const connectedPlayers = getConnectedPlayersWithChips(room);
    const connectedCount = connectedPlayers.length;
    if (connectedCount < MIN_PLAYERS_TO_START || connectedCount > MAX_PLAYERS_PER_ROOM) {
      throw new RoomHostControlError(
        "INVALID_PLAYER_COUNT_TO_START",
        "Game can start only when connected players with chips are between 2 and 9."
      );
    }

    room.status = "in-hand";
    room.state.handNumber += 1;
    room.state.street = "preflop";
    room.state.communityCards = [];
    room.handRuntime = null;
    room.restartPrompt = null;
    const canReuseDealerButton =
      canStartFromComplete &&
      room.dealerButtonSeatIndex !== null &&
      connectedPlayers.some((player) => player.seatIndex === room.dealerButtonSeatIndex);
    const dealerButtonSeatIndex = canReuseDealerButton
      ? room.dealerButtonSeatIndex!
      : determineDealerSeatIndex(room, connectedPlayers);
    room.dealerButtonSeatIndex = dealerButtonSeatIndex;

    for (const player of connectedPlayers) {
      player.hasFolded = false;
      player.isAllIn = false;
    }

    const { smallBlindPlayer, bigBlindPlayer } = getBlindPlayersForHand(connectedPlayers, dealerButtonSeatIndex);
    const lockedBlindConfig = copyBlindConfig(room.state.blindConfig);
    const smallBlindAmountPosted = postBlind(smallBlindPlayer, lockedBlindConfig.smallBlind);
    const bigBlindAmountPosted = postBlind(bigBlindPlayer, lockedBlindConfig.bigBlind);

    room.state.pot = smallBlindAmountPosted + bigBlindAmountPosted;
    room.state.highestBet = Math.max(smallBlindAmountPosted, bigBlindAmountPosted);

    initializeHandRuntime(room, {
      dealerButtonSeatIndex,
      smallBlindPlayerId: smallBlindPlayer.playerId,
      bigBlindPlayerId: bigBlindPlayer.playerId,
      smallBlindAmountPosted,
      bigBlindAmountPosted,
      lockedBlindConfig
    });

    if (connectedPlayers.length === 2) {
      room.state.actingPlayerId = smallBlindPlayer.playerId;
    } else {
      const nextActor = selectNextConnectedPlayerAfterSeat(connectedPlayers, bigBlindPlayer.seatIndex);
      room.state.actingPlayerId = nextActor?.playerId ?? null;
    }
    const runtime = requireHandRuntime(room);
    setPendingActionPlayersForRound(room, runtime, room.state.actingPlayerId);
    prunePendingActionPlayers(room, runtime);
    recomputePotBreakdown(room, runtime);
    refreshRoomLifecycle(room, true);

    const roster = buildRosterSnapshot(room);

    return {
      ...roster,
      startedByPlayerId: actor.playerId,
      startedByDisplayName: actor.displayName
    };
  }

  function performAction(
    actorPlayerId: string,
    roomCode: string,
    action: PlayerActionInput,
    actionSequenceMarker?: number
  ): PerformActionResult {
    const normalizedRoomCode = normalizeRoomCodeForAction(roomCode);
    const room = roomsByCode.get(normalizedRoomCode);

    if (!room) {
      throw new RoomActionError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    if (room.status !== "in-hand") {
      throw new RoomActionError("ROOM_NOT_IN_HAND", "Room is not currently running an active hand.");
    }

    const runtime = requireHandRuntime(room);
    const actor = room.state.players.find((player) => player.playerId === actorPlayerId && player.isConnected);
    if (!actor) {
      throw new RoomActionError("ACTOR_NOT_FOUND", "Acting player is not active in this room.");
    }

    const normalizedActionSequenceMarker =
      actionSequenceMarker === undefined
        ? null
        : normalizeActionSequenceMarker(actionSequenceMarker);
    if (normalizedActionSequenceMarker !== null) {
      const lastApplied = room.lastAppliedActionSequenceByPlayerId.get(actorPlayerId);
      if (lastApplied !== undefined && normalizedActionSequenceMarker <= lastApplied) {
        refreshRoomLifecycle(room, true);
        const roster = buildRosterSnapshot(room);
        return {
          ...roster,
          actedByPlayerId: actor.playerId,
          actedByDisplayName: actor.displayName,
          actionType: action.type,
          amountCommitted: 0,
          totalContribution: runtime.currentBetByPlayerId.get(actorPlayerId) ?? 0,
          actionSequenceMarker: normalizedActionSequenceMarker,
          actionSequenceStatus:
            normalizedActionSequenceMarker === lastApplied ? "replayed" : "stale"
        };
      }
    }

    if (room.state.actingPlayerId !== actorPlayerId) {
      throw new RoomActionError("NOT_ACTOR_TURN", "It is not this player's turn.");
    }

    if (actor.hasFolded || actor.isAllIn) {
      throw new RoomActionError("ACTION_NOT_ALLOWED", "Player cannot act in current state.");
    }

    const actorContribution = runtime.currentBetByPlayerId.get(actorPlayerId) ?? 0;
    const toCall = Math.max(0, room.state.highestBet - actorContribution);
    let amountCommitted = 0;
    let totalContribution = actorContribution;
    let increasedHighestBet = false;

    switch (action.type) {
      case "fold": {
        actor.hasFolded = true;
        break;
      }
      case "check": {
        if (toCall > 0) {
          throw new RoomActionError("CHECK_NOT_ALLOWED", "Cannot check when facing a bet.");
        }
        break;
      }
      case "call": {
        if (toCall <= 0) {
          throw new RoomActionError("CALL_NOT_ALLOWED", "Call is not required when already matched.");
        }
        amountCommitted = Math.min(actor.chips, toCall);
        if (amountCommitted <= 0) {
          throw new RoomActionError("INSUFFICIENT_CHIPS", "Player has no chips to call.");
        }
        actor.chips -= amountCommitted;
        totalContribution = actorContribution + amountCommitted;
        runtime.currentBetByPlayerId.set(actorPlayerId, totalContribution);
        const previousTotal = runtime.totalContributionByPlayerId.get(actorPlayerId) ?? 0;
        runtime.totalContributionByPlayerId.set(actorPlayerId, previousTotal + amountCommitted);
        room.state.pot += amountCommitted;
        if (actor.chips === 0) {
          actor.isAllIn = true;
        }
        break;
      }
      case "bet": {
        if (room.state.highestBet > 0) {
          throw new RoomActionError(
            "BET_NOT_ALLOWED_WHEN_HIGH_BET_EXISTS",
            "Cannot bet when a highest bet already exists; use raise or call."
          );
        }

        const target = action.amount;
        if (!Number.isInteger(target) || target <= 0) {
          throw new RoomActionError("INVALID_BET_AMOUNT", "Bet amount must be a positive integer.");
        }

        if (target < runtime.minimumRaiseAmount) {
          throw new RoomActionError(
            "INVALID_BET_AMOUNT",
            `Bet must be at least ${runtime.minimumRaiseAmount}.`
          );
        }

        amountCommitted = target - actorContribution;
        if (amountCommitted <= 0) {
          throw new RoomActionError("INVALID_BET_AMOUNT", "Bet must increase current contribution.");
        }

        if (amountCommitted > actor.chips) {
          throw new RoomActionError("INSUFFICIENT_CHIPS", "Bet exceeds available chips.");
        }

        actor.chips -= amountCommitted;
        totalContribution = target;
        runtime.currentBetByPlayerId.set(actorPlayerId, totalContribution);
        const previousTotal = runtime.totalContributionByPlayerId.get(actorPlayerId) ?? 0;
        runtime.totalContributionByPlayerId.set(actorPlayerId, previousTotal + amountCommitted);
        room.state.pot += amountCommitted;
        const previousHighest = room.state.highestBet;
        room.state.highestBet = totalContribution;
        increasedHighestBet = totalContribution > previousHighest;
        runtime.minimumRaiseAmount = totalContribution;
        if (actor.chips === 0) {
          actor.isAllIn = true;
        }
        break;
      }
      case "raise": {
        if (room.state.highestBet <= 0) {
          throw new RoomActionError("ACTION_NOT_ALLOWED", "Cannot raise when no outstanding bet exists.");
        }

        const target = action.amount;
        if (!Number.isInteger(target) || target <= room.state.highestBet) {
          throw new RoomActionError(
            "INVALID_RAISE_AMOUNT",
            "Raise amount must be a positive integer greater than current highest bet."
          );
        }

        const minimumTarget = room.state.highestBet + runtime.minimumRaiseAmount;
        if (target < minimumTarget) {
          throw new RoomActionError(
            "INVALID_RAISE_AMOUNT",
            `Raise target must be at least ${minimumTarget}.`
          );
        }

        amountCommitted = target - actorContribution;
        if (amountCommitted <= 0) {
          throw new RoomActionError("INVALID_RAISE_AMOUNT", "Raise must increase current contribution.");
        }

        if (amountCommitted > actor.chips) {
          throw new RoomActionError("INSUFFICIENT_CHIPS", "Raise exceeds available chips.");
        }

        const previousHighest = room.state.highestBet;
        actor.chips -= amountCommitted;
        totalContribution = target;
        runtime.currentBetByPlayerId.set(actorPlayerId, totalContribution);
        const previousTotal = runtime.totalContributionByPlayerId.get(actorPlayerId) ?? 0;
        runtime.totalContributionByPlayerId.set(actorPlayerId, previousTotal + amountCommitted);
        room.state.pot += amountCommitted;
        room.state.highestBet = totalContribution;
        increasedHighestBet = true;
        runtime.minimumRaiseAmount = totalContribution - previousHighest;
        if (actor.chips === 0) {
          actor.isAllIn = true;
        }
        break;
      }
      case "all-in": {
        amountCommitted = actor.chips;
        if (amountCommitted <= 0) {
          throw new RoomActionError("INSUFFICIENT_CHIPS", "Player has no chips to go all-in.");
        }

        const previousHighest = room.state.highestBet;
        actor.chips = 0;
        actor.isAllIn = true;
        totalContribution = actorContribution + amountCommitted;
        runtime.currentBetByPlayerId.set(actorPlayerId, totalContribution);
        const previousTotal = runtime.totalContributionByPlayerId.get(actorPlayerId) ?? 0;
        runtime.totalContributionByPlayerId.set(actorPlayerId, previousTotal + amountCommitted);
        room.state.pot += amountCommitted;
        if (totalContribution > previousHighest) {
          const raiseAmount = totalContribution - previousHighest;
          room.state.highestBet = totalContribution;
          increasedHighestBet = true;
          if (raiseAmount >= runtime.minimumRaiseAmount) {
            runtime.minimumRaiseAmount = raiseAmount;
          }
        }
        break;
      }
      default: {
        throw new RoomActionError("ACTION_NOT_ALLOWED", "Unknown action type.");
      }
    }

    runtime.pendingActionPlayerIds.delete(actor.playerId);
    if (increasedHighestBet) {
      resetPendingActionPlayersAfterBetIncrease(room, runtime, actor.playerId);
    }
    prunePendingActionPlayers(room, runtime);

    const streetBeforeResolution = room.state.street;
    maybeAdvanceStreetAfterAction(room, runtime);
    if (room.state.street === streetBeforeResolution) {
      room.state.actingPlayerId = selectNextPendingActionPlayer(room, runtime, actor.seatIndex);
    }
    recomputePotBreakdown(room, runtime);
    if (normalizedActionSequenceMarker !== null) {
      room.lastAppliedActionSequenceByPlayerId.set(actorPlayerId, normalizedActionSequenceMarker);
    }
    refreshRoomLifecycle(room, true);

    const roster = buildRosterSnapshot(room);

    return {
      ...roster,
      actedByPlayerId: actor.playerId,
      actedByDisplayName: actor.displayName,
      actionType: action.type,
      amountCommitted,
      totalContribution,
      actionSequenceMarker: normalizedActionSequenceMarker,
      actionSequenceStatus: "applied"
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

    const runtime = requireHandRuntime(room);
    if (nextStreet === "complete" && !runtime.showdownSummary) {
      throw new RoomHandStateError(
        "HAND_PHASE_OUT_OF_ORDER",
        "Showdown must be resolved before completing the hand."
      );
    }

    room.state.street = nextStreet;
    if (nextStreet === "flop" || nextStreet === "turn" || nextStreet === "river") {
      runtime.showdownSummary = null;
      revealCardsForStreet(room, nextStreet);
      resetRoundBets(room, runtime);
      const nextActor = selectFirstPostflopActor(room);
      room.state.actingPlayerId = nextActor;
      setPendingActionPlayersForRound(room, runtime, nextActor);
      prunePendingActionPlayers(room, runtime);
    } else if (nextStreet === "showdown") {
      runtime.showdownSummary = null;
      revealRemainingCommunityCardsForShowdown(room);
      room.state.actingPlayerId = null;
      runtime.pendingActionPlayerIds.clear();
    } else {
      room.state.actingPlayerId = null;
      runtime.pendingActionPlayerIds.clear();
    }

    if (nextStreet === "complete") {
      settleShowdownForHandCompletion(room, runtime);
    }

    if (nextStreet === "complete" && room.dealerButtonSeatIndex !== null) {
      const connectedPlayers = getConnectedPlayersSorted(room);
      const rotatedDealer = selectNextConnectedPlayerAfterSeat(connectedPlayers, room.dealerButtonSeatIndex);
      if (rotatedDealer) {
        room.dealerButtonSeatIndex = rotatedDealer.seatIndex;
      }
    }

    recomputePotBreakdown(room, runtime);
    refreshRoomLifecycle(room, true);
    const roster = buildRosterSnapshot(room);

    return {
      ...roster,
      advancedByPlayerId: actor.playerId,
      advancedByDisplayName: actor.displayName,
      previousStreet: currentStreet
    };
  }

  function resolveShowdown(actorPlayerId: string, roomCode: string): ResolveShowdownResult {
    const normalizedRoomCode = normalizeRoomCodeForHandAction(roomCode);
    const room = roomsByCode.get(normalizedRoomCode);

    if (!room) {
      throw new RoomHandStateError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    const actor = room.state.players.find((player) => player.playerId === actorPlayerId && player.isConnected);
    if (!actor) {
      throw new RoomHandStateError("ACTOR_NOT_FOUND", "Acting player is not active in this room.");
    }

    if (actor.playerId !== room.hostPlayerId) {
      throw new RoomHandStateError("HOST_ONLY_ACTION", "Only host may resolve showdown.");
    }

    if (room.status !== "in-hand") {
      throw new RoomHandStateError("ROOM_NOT_IN_HAND", "Room is not currently running an active hand.");
    }

    if (room.state.street !== "showdown") {
      throw new RoomHandStateError("HAND_PHASE_OUT_OF_ORDER", "Showdown can only be resolved on showdown street.");
    }

    const runtime = requireHandRuntime(room);
    if (!runtime.showdownSummary) {
      runtime.showdownSummary = buildShowdownSummary(room, runtime);
    }
    refreshRoomLifecycle(room, true);

    const roster = buildRosterSnapshot(room);
    return {
      ...roster,
      resolvedByPlayerId: actor.playerId,
      resolvedByDisplayName: actor.displayName
    };
  }

  function submitRestartDecision(actorPlayerId: string, roomCode: string): RestartDecisionResult {
    const normalizedRoomCode = normalizeRoomCodeForRestartDecision(roomCode);
    const room = roomsByCode.get(normalizedRoomCode);

    if (!room) {
      throw new RoomRestartDecisionError("ROOM_NOT_FOUND", "Room key does not exist or room is closed.");
    }

    const actor = room.state.players.find((player) => player.playerId === actorPlayerId && player.isConnected);
    if (!actor) {
      throw new RoomRestartDecisionError("ACTOR_NOT_FOUND", "Acting player is not active in this room.");
    }

    if (room.status !== "in-hand" || room.state.street !== "complete") {
      throw new RoomRestartDecisionError(
        "ROOM_NOT_IN_HAND",
        "Restart confirmation is only available after a completed hand."
      );
    }

    if (!room.restartPrompt) {
      throw new RoomRestartDecisionError(
        "RESTART_NOT_REQUIRED",
        "Restart confirmation is not required for this table state."
      );
    }

    pruneRestartPromptState(room);
    if (!room.restartPrompt) {
      throw new RoomRestartDecisionError(
        "RESTART_NOT_REQUIRED",
        "Restart confirmation is not required for this table state."
      );
    }

    if (!room.restartPrompt.requiredPlayerIds.has(actor.playerId)) {
      throw new RoomRestartDecisionError(
        "RESTART_NOT_REQUIRED",
        "This player is not required for restart confirmation."
      );
    }

    if (room.restartPrompt.readyPlayerIds.has(actor.playerId)) {
      throw new RoomRestartDecisionError(
        "RESTART_ALREADY_CONFIRMED",
        "Player already confirmed restart for this table."
      );
    }

    room.restartPrompt.readyPlayerIds.add(actor.playerId);
    const restartApplied = maybeApplyRestartWhenReady(room);
    refreshRoomLifecycle(room, true);

    const roster = buildRosterSnapshot(room);
    return {
      ...roster,
      restartedByPlayerId: actor.playerId,
      restartedByDisplayName: actor.displayName,
      restartApplied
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
            chips: player.chips,
            hasFolded: player.hasFolded,
            isAllIn: player.isAllIn,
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
            chips: player.chips,
            hasFolded: player.hasFolded,
            isAllIn: player.isAllIn,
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
          chips: player.chips,
          hasFolded: player.hasFolded,
          isAllIn: player.isAllIn,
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

  function cleanupIdleRooms(idleTimeoutMs: number): string[] {
    if (!Number.isFinite(idleTimeoutMs) || idleTimeoutMs < 0) {
      throw new RangeError("idleTimeoutMs must be a non-negative finite number.");
    }

    const timeoutMs = Math.floor(idleTimeoutMs);
    const currentTimeMs = nowMs();
    const deletedRoomCodes: string[] = [];

    for (const [roomCode, room] of roomsByCode.entries()) {
      refreshRoomLifecycle(room, false);
      if (room.activeConnectionCount > 0) {
        continue;
      }

      const idleSinceMs = room.lastEmptyAtMs ?? room.lastActivityAtMs;
      if (currentTimeMs - idleSinceMs < timeoutMs) {
        continue;
      }

      roomsByCode.delete(roomCode);
      deletedRoomCodes.push(roomCode);
    }

    return deletedRoomCodes;
  }

  return {
    createRoom,
    joinRoom,
    reconnectPlayer,
    leaveRoom,
    disconnectPlayer,
    setBlindConfig,
    setPlayerChips,
    startGame,
    performAction,
    advanceHandPhase,
    resolveShowdown,
    submitRestartDecision,
    getPlayerHandView,
    dissolveRoom,
    cleanupIdleRooms,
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
