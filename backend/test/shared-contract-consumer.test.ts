import assert from "node:assert/strict";
import test from "node:test";

import { CLIENT_EVENTS } from "../../shared/src/contracts.ts";
import {
  BACKEND_BROADCAST_EVENTS,
  buildSnapshotDigest,
  isSupportedClientEvent
} from "../src/contracts-consumer.ts";

test("backend consumes shared client event definitions", () => {
  assert.equal(isSupportedClientEvent(CLIENT_EVENTS.createRoom), true);
  assert.equal(isSupportedClientEvent(CLIENT_EVENTS.performAction), true);
  assert.equal(isSupportedClientEvent("room:unknown"), false);
});

test("backend digest helper derives stable room summary", () => {
  const digest = buildSnapshotDigest({
    roomCode: "654321",
    hostPlayerId: "host-9",
    handNumber: 3,
    street: "flop",
    pot: 140,
    highestBet: 40,
    actingPlayerId: "p2",
    blindConfig: {
      smallBlind: 10,
      bigBlind: 20
    },
    players: [
      {
        playerId: "host-9",
        displayName: "Host",
        seatIndex: 0,
        chips: 960,
        hasFolded: false,
        isAllIn: false,
        isConnected: true
      },
      {
        playerId: "p2",
        displayName: "P2",
        seatIndex: 1,
        chips: 900,
        hasFolded: false,
        isAllIn: false,
        isConnected: true
      }
    ],
    communityCards: ["Ah", "7d", "2c"]
  });

  assert.equal(digest, "654321:flop:2:140");
  assert.equal(BACKEND_BROADCAST_EVENTS.includes("room:snapshot"), true);
});
