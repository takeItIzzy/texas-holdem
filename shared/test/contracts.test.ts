import assert from "node:assert/strict";
import test from "node:test";

import { CLIENT_EVENTS, SERVER_EVENTS, createEmptyRoomState } from "../src/contracts.ts";

test("shared contracts expose core client/server events", () => {
  assert.equal(CLIENT_EVENTS.createRoom, "room:create");
  assert.equal(CLIENT_EVENTS.joinRoom, "room:join");
  assert.equal(SERVER_EVENTS.roomSnapshot, "room:snapshot");
  assert.equal(SERVER_EVENTS.handStateUpdated, "hand:state-updated");
});

test("shared room-state factory creates deterministic lobby defaults", () => {
  const snapshot = createEmptyRoomState({
    roomCode: "123456",
    hostPlayerId: "host-1",
    hostDisplayName: "Host"
  });

  assert.equal(snapshot.roomCode, "123456");
  assert.equal(snapshot.street, "lobby");
  assert.equal(snapshot.players.length, 1);
  assert.equal(snapshot.players[0]?.displayName, "Host");
  assert.equal(snapshot.blindConfig.smallBlind, 10);
  assert.equal(snapshot.blindConfig.bigBlind, 20);
});
