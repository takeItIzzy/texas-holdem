import {
  CLIENT_EVENTS,
  SERVER_EVENTS,
  type ClientEventName,
  type RoomStateSnapshot
} from "../../shared/src/contracts.ts";

export const BACKEND_SUPPORTED_CLIENT_EVENTS = new Set<ClientEventName>([
  CLIENT_EVENTS.createRoom,
  CLIENT_EVENTS.joinRoom,
  CLIENT_EVENTS.leaveRoom,
  CLIENT_EVENTS.startGame,
  CLIENT_EVENTS.performAction
]);

export const BACKEND_BROADCAST_EVENTS = [
  SERVER_EVENTS.roomSnapshot,
  SERVER_EVENTS.handStateUpdated,
  SERVER_EVENTS.actionRejected,
  SERVER_EVENTS.roomClosed
] as const;

export function isSupportedClientEvent(eventName: string): eventName is ClientEventName {
  return BACKEND_SUPPORTED_CLIENT_EVENTS.has(eventName as ClientEventName);
}

export function buildSnapshotDigest(snapshot: RoomStateSnapshot): string {
  return [
    snapshot.roomCode,
    snapshot.street,
    String(snapshot.players.length),
    String(snapshot.pot)
  ].join(":");
}
