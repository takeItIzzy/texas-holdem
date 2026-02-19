export const CLIENT_EVENTS = {
  createRoom: "room:create",
  joinRoom: "room:join",
  leaveRoom: "room:leave",
  startGame: "game:start",
  performAction: "hand:action"
} as const;

export const SERVER_EVENTS = {
  roomSnapshot: "room:snapshot",
  roomClosed: "room:closed",
  actionRejected: "hand:action-rejected",
  handStateUpdated: "hand:state-updated",
  systemError: "system:error"
} as const;

export type ClientEventName = (typeof CLIENT_EVENTS)[keyof typeof CLIENT_EVENTS];
export type ServerEventName = (typeof SERVER_EVENTS)[keyof typeof SERVER_EVENTS];

export type Street = "lobby" | "preflop" | "flop" | "turn" | "river" | "showdown" | "complete";

export interface BlindConfig {
  smallBlind: number;
  bigBlind: number;
}

export interface PlayerSnapshot {
  playerId: string;
  displayName: string;
  seatIndex: number;
  chips: number;
  hasFolded: boolean;
  isAllIn: boolean;
  isConnected: boolean;
}

export interface RoomStateSnapshot {
  roomCode: string;
  hostPlayerId: string;
  handNumber: number;
  street: Street;
  pot: number;
  highestBet: number;
  actingPlayerId: string | null;
  blindConfig: BlindConfig;
  players: PlayerSnapshot[];
  communityCards: string[];
}

export function createEmptyRoomState(params: {
  roomCode: string;
  hostPlayerId: string;
  hostDisplayName: string;
  buyInChips?: number;
  blindConfig?: BlindConfig;
}): RoomStateSnapshot {
  const buyInChips = params.buyInChips ?? 1000;
  const blindConfig = params.blindConfig ?? { smallBlind: 10, bigBlind: 20 };

  return {
    roomCode: params.roomCode,
    hostPlayerId: params.hostPlayerId,
    handNumber: 0,
    street: "lobby",
    pot: 0,
    highestBet: 0,
    actingPlayerId: null,
    blindConfig,
    players: [
      {
        playerId: params.hostPlayerId,
        displayName: params.hostDisplayName,
        seatIndex: 0,
        chips: buyInChips,
        hasFolded: false,
        isAllIn: false,
        isConnected: true
      }
    ],
    communityCards: []
  };
}
