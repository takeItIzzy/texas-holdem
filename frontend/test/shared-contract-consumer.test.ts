import assert from "node:assert/strict";
import test from "node:test";

import { createEmptyRoomState } from "../../shared/src/contracts.ts";
import {
  FRONTEND_INBOUND_EVENTS,
  FRONTEND_OUTBOUND_EVENTS,
  formatLobbyHeadline
} from "../src/contracts-consumer.ts";

test("frontend imports shared outbound event contracts", () => {
  assert.equal(FRONTEND_OUTBOUND_EVENTS.includes("room:create"), true);
  assert.equal(FRONTEND_OUTBOUND_EVENTS.includes("room:join"), true);
  assert.equal(FRONTEND_OUTBOUND_EVENTS.includes("hand:action"), true);
});

test("frontend formatting helper uses shared snapshot type", () => {
  const snapshot = createEmptyRoomState({
    roomCode: "111222",
    hostPlayerId: "host-11",
    hostDisplayName: "Host 11"
  });

  assert.equal(formatLobbyHeadline(snapshot), "Room 111222 | 1 players");
  assert.equal(FRONTEND_INBOUND_EVENTS.includes("room:snapshot"), true);
  assert.equal(FRONTEND_INBOUND_EVENTS.includes("system:error"), true);
});
