import {
  CLIENT_EVENTS,
  SERVER_EVENTS,
  type RoomStateSnapshot,
  type ServerEventName
} from "../../shared/src/contracts.ts";

export const FRONTEND_OUTBOUND_EVENTS = [
  CLIENT_EVENTS.createRoom,
  CLIENT_EVENTS.joinRoom,
  CLIENT_EVENTS.leaveRoom,
  CLIENT_EVENTS.startGame,
  CLIENT_EVENTS.performAction
] as const;

export const FRONTEND_INBOUND_EVENTS: readonly ServerEventName[] = [
  SERVER_EVENTS.roomSnapshot,
  SERVER_EVENTS.handStateUpdated,
  SERVER_EVENTS.actionRejected,
  SERVER_EVENTS.roomClosed,
  SERVER_EVENTS.systemError
] as const;

export function formatLobbyHeadline(snapshot: RoomStateSnapshot): string {
  return `Room ${snapshot.roomCode} | ${snapshot.players.length} players`;
}
