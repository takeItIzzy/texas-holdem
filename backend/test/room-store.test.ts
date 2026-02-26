import assert from "node:assert/strict";
import test from "node:test";

import {
  RoomActionError,
  RoomBlindConfigError,
  RoomChipConfigError,
  RoomCreationError,
  RoomDisconnectError,
  RoomHandStateError,
  RoomHostControlError,
  RoomJoinError,
  RoomLeaveError,
  RoomReconnectError,
  createRoomStore
} from "../src/room-store.ts";

test("room store creates room with unique six-digit code and host role", () => {
  const roomStore = createRoomStore({
    nextRoomCode: (() => {
      const codes = ["000001", "000001", "123456"];
      let index = 0;
      return () => {
        const code = codes[index] ?? "654321";
        index += 1;
        return code;
      };
    })(),
    nextHostPlayerId: () => "host-fixed",
    nowMs: () => 100
  });

  const first = roomStore.createRoom(" Alice ");
  const second = roomStore.createRoom("Bob");

  assert.equal(first.roomCode, "000001");
  assert.equal(second.roomCode, "123456");
  assert.equal(first.hostDisplayName, "Alice");
  assert.equal(first.role, "host");
  assert.equal(roomStore.hasRoom("000001"), true);
  assert.equal(roomStore.hasRoom("123456"), true);
  assert.equal(roomStore.getRoomCount(), 2);
});

test("room store rejects empty, overlong, and invalid-character display names", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "111111",
    nextHostPlayerId: () => "host-1"
  });

  assert.throws(() => roomStore.createRoom("   "), (error: unknown) => {
    assert.ok(error instanceof RoomCreationError);
    assert.equal(error.code, "DISPLAY_NAME_REQUIRED");
    return true;
  });

  assert.throws(() => roomStore.createRoom("x".repeat(25)), (error: unknown) => {
    assert.ok(error instanceof RoomCreationError);
    assert.equal(error.code, "DISPLAY_NAME_TOO_LONG");
    return true;
  });

  assert.throws(() => roomStore.createRoom("Host<>"), (error: unknown) => {
    assert.ok(error instanceof RoomCreationError);
    assert.equal(error.code, "DISPLAY_NAME_INVALID_CHARACTERS");
    return true;
  });
});

test("performAction enforces turn ownership, check/call rules, and min-raise stack constraints", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700010",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const p1 = roomStore.joinRoom("P1", created.roomCode);
  const p2 = roomStore.joinRoom("P2", created.roomCode);

  const started = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(started.actingPlayerId, created.hostPlayerId);
  assert.equal(started.highestBet, 20);
  assert.equal(started.pot, 30);

  assert.throws(
    () =>
      roomStore.performAction(p1.joinedPlayerId, created.roomCode, {
        type: "call"
      }),
    (error: unknown) => {
      assert.ok(error instanceof RoomActionError);
      assert.equal(error.code, "NOT_ACTOR_TURN");
      return true;
    }
  );

  assert.throws(
    () =>
      roomStore.performAction(created.hostPlayerId, created.roomCode, {
        type: "check"
      }),
    (error: unknown) => {
      assert.ok(error instanceof RoomActionError);
      assert.equal(error.code, "CHECK_NOT_ALLOWED");
      return true;
    }
  );

  assert.throws(
    () =>
      roomStore.performAction(created.hostPlayerId, created.roomCode, {
        type: "raise",
        amount: 30
      }),
    (error: unknown) => {
      assert.ok(error instanceof RoomActionError);
      assert.equal(error.code, "INVALID_RAISE_AMOUNT");
      return true;
    }
  );

  const hostCall = roomStore.performAction(created.hostPlayerId, created.roomCode, {
    type: "call"
  });
  assert.equal(hostCall.amountCommitted, 20);
  assert.equal(hostCall.totalContribution, 20);
  assert.equal(hostCall.actingPlayerId, p1.joinedPlayerId);
  assert.equal(hostCall.pot, 50);
  assert.equal(hostCall.currentBetByPlayerId[created.hostPlayerId], 20);

  assert.throws(
    () =>
      roomStore.performAction(p1.joinedPlayerId, created.roomCode, {
        type: "raise",
        amount: 35
      }),
    (error: unknown) => {
      assert.ok(error instanceof RoomActionError);
      assert.equal(error.code, "INVALID_RAISE_AMOUNT");
      return true;
    }
  );

  const p1Raise = roomStore.performAction(p1.joinedPlayerId, created.roomCode, {
    type: "raise",
    amount: 40
  });
  assert.equal(p1Raise.amountCommitted, 30);
  assert.equal(p1Raise.totalContribution, 40);
  assert.equal(p1Raise.highestBet, 40);
  assert.equal(p1Raise.minimumRaiseAmount, 20);
  assert.equal(p1Raise.pot, 80);
  assert.equal(p1Raise.actingPlayerId, p2.joinedPlayerId);

  assert.throws(
    () =>
      roomStore.performAction(p2.joinedPlayerId, created.roomCode, {
        type: "bet",
        amount: 60
      }),
    (error: unknown) => {
      assert.ok(error instanceof RoomActionError);
      assert.equal(error.code, "BET_NOT_ALLOWED_WHEN_HIGH_BET_EXISTS");
      return true;
    }
  );

  assert.throws(
    () =>
      roomStore.performAction(p2.joinedPlayerId, created.roomCode, {
        type: "raise",
        amount: 5000
      }),
    (error: unknown) => {
      assert.ok(error instanceof RoomActionError);
      assert.equal(error.code, "INSUFFICIENT_CHIPS");
      return true;
    }
  );

  const p2AllIn = roomStore.performAction(p2.joinedPlayerId, created.roomCode, {
    type: "all-in"
  });
  assert.equal(p2AllIn.amountCommitted, 980);
  assert.equal(p2AllIn.totalContribution, 1000);
  assert.equal(p2AllIn.highestBet, 1000);
  assert.equal(p2AllIn.minimumRaiseAmount, 960);
  assert.equal(p2AllIn.currentBetByPlayerId[p2.joinedPlayerId], 1000);
  assert.equal(p2AllIn.actingPlayerId, created.hostPlayerId);
});

test("performAction keeps big blind option open and advances to flop only after pending actors settle", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700011",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const p1 = roomStore.joinRoom("P1", created.roomCode);
  const p2 = roomStore.joinRoom("P2", created.roomCode);

  const started = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(started.street, "preflop");
  assert.equal(started.actingPlayerId, created.hostPlayerId);
  assert.deepEqual(started.pendingActionPlayerIds, [
    created.hostPlayerId,
    p1.joinedPlayerId,
    p2.joinedPlayerId
  ]);

  const hostCall = roomStore.performAction(created.hostPlayerId, created.roomCode, { type: "call" });
  assert.equal(hostCall.street, "preflop");
  assert.equal(hostCall.actingPlayerId, p1.joinedPlayerId);
  assert.deepEqual(hostCall.pendingActionPlayerIds, [p1.joinedPlayerId, p2.joinedPlayerId]);

  const p1Call = roomStore.performAction(p1.joinedPlayerId, created.roomCode, { type: "call" });
  assert.equal(p1Call.street, "preflop");
  assert.equal(p1Call.actingPlayerId, p2.joinedPlayerId);
  assert.equal(p1Call.communityCards.length, 0);
  assert.deepEqual(p1Call.pendingActionPlayerIds, [p2.joinedPlayerId]);

  const p2Check = roomStore.performAction(p2.joinedPlayerId, created.roomCode, { type: "check" });
  assert.equal(p2Check.street, "flop");
  assert.equal(p2Check.communityCards.length, 3);
  assert.equal(p2Check.highestBet, 0);
  assert.equal(p2Check.actingPlayerId, p1.joinedPlayerId);
  assert.equal(p2Check.currentBetByPlayerId[created.hostPlayerId], 0);
  assert.equal(p2Check.currentBetByPlayerId[p1.joinedPlayerId], 0);
  assert.equal(p2Check.currentBetByPlayerId[p2.joinedPlayerId], 0);
  assert.deepEqual(p2Check.pendingActionPlayerIds, [
    created.hostPlayerId,
    p1.joinedPlayerId,
    p2.joinedPlayerId
  ]);
});

test("performAction sequence markers ignore replayed and stale duplicates", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700024",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const p1 = roomStore.joinRoom("P1", created.roomCode);
  const p2 = roomStore.joinRoom("P2", created.roomCode);

  const started = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(started.actingPlayerId, created.hostPlayerId);

  const hostCall = roomStore.performAction(
    created.hostPlayerId,
    created.roomCode,
    { type: "call" },
    1
  );
  assert.equal(hostCall.actionSequenceMarker, 1);
  assert.equal(hostCall.actionSequenceStatus, "applied");
  assert.equal(hostCall.pot, 50);
  assert.equal(hostCall.actingPlayerId, p1.joinedPlayerId);

  const hostReplay = roomStore.performAction(
    created.hostPlayerId,
    created.roomCode,
    { type: "call" },
    1
  );
  assert.equal(hostReplay.actionSequenceMarker, 1);
  assert.equal(hostReplay.actionSequenceStatus, "replayed");
  assert.equal(hostReplay.amountCommitted, 0);
  assert.equal(hostReplay.pot, 50);
  assert.equal(hostReplay.actingPlayerId, p1.joinedPlayerId);

  assert.throws(
    () => roomStore.performAction(created.hostPlayerId, created.roomCode, { type: "call" }, 2),
    (error: unknown) => {
      assert.ok(error instanceof RoomActionError);
      assert.equal(error.code, "NOT_ACTOR_TURN");
      return true;
    }
  );

  const p1Call = roomStore.performAction(p1.joinedPlayerId, created.roomCode, { type: "call" }, 2);
  assert.equal(p1Call.actionSequenceStatus, "applied");
  assert.equal(p1Call.actingPlayerId, p2.joinedPlayerId);
  assert.equal(p1Call.pot, 60);

  const p1Replay = roomStore.performAction(p1.joinedPlayerId, created.roomCode, { type: "call" }, 2);
  assert.equal(p1Replay.actionSequenceStatus, "replayed");
  assert.equal(p1Replay.amountCommitted, 0);
  assert.equal(p1Replay.pot, 60);
  assert.equal(p1Replay.actingPlayerId, p2.joinedPlayerId);

  const p1Stale = roomStore.performAction(p1.joinedPlayerId, created.roomCode, { type: "call" }, 1);
  assert.equal(p1Stale.actionSequenceStatus, "stale");
  assert.equal(p1Stale.amountCommitted, 0);
  assert.equal(p1Stale.pot, 60);
  assert.equal(p1Stale.actingPlayerId, p2.joinedPlayerId);
});

test("performAction rejects invalid sequence marker values", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700025",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1"
  });

  const created = roomStore.createRoom("Host");
  roomStore.joinRoom("P1", created.roomCode);
  roomStore.startGame(created.hostPlayerId, created.roomCode);

  assert.throws(
    () => roomStore.performAction(created.hostPlayerId, created.roomCode, { type: "call" }, -1),
    (error: unknown) => {
      assert.ok(error instanceof RoomActionError);
      assert.equal(error.code, "ACTION_SEQUENCE_INVALID");
      return true;
    }
  );

  assert.throws(
    () => roomStore.performAction(created.hostPlayerId, created.roomCode, { type: "call" }, 1.25),
    (error: unknown) => {
      assert.ok(error instanceof RoomActionError);
      assert.equal(error.code, "ACTION_SEQUENCE_INVALID");
      return true;
    }
  );
});

test("performAction short-circuits directly to showdown when no further actions are possible", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700012",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1"
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);
  const started = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(started.street, "preflop");
  assert.equal(started.actingPlayerId, created.hostPlayerId);

  const hostAllIn = roomStore.performAction(created.hostPlayerId, created.roomCode, { type: "all-in" });
  assert.equal(hostAllIn.street, "preflop");
  assert.equal(hostAllIn.actingPlayerId, joined.joinedPlayerId);
  assert.deepEqual(hostAllIn.pendingActionPlayerIds, [joined.joinedPlayerId]);

  const villainCall = roomStore.performAction(joined.joinedPlayerId, created.roomCode, { type: "call" });
  assert.equal(villainCall.amountCommitted, 980);
  assert.equal(villainCall.street, "showdown");
  assert.equal(villainCall.communityCards.length, 5);
  assert.equal(villainCall.actingPlayerId, null);
  assert.deepEqual(villainCall.pendingActionPlayerIds, []);
  assert.deepEqual(villainCall.expectedNextActions, ["resolve_showdown", "complete_hand"]);

  const showdownView = roomStore.getPlayerHandView(created.hostPlayerId, created.roomCode);
  const opponent = showdownView.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.equal(showdownView.street, "showdown");
  assert.ok(opponent?.holeCards);
  assert.equal(opponent?.holeCards?.length, 2);
});

test("pot breakdown partitions main and side pots for uneven all-in amounts with per-pot eligibility", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700013",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const p1 = roomStore.joinRoom("P1", created.roomCode);
  const p2 = roomStore.joinRoom("P2", created.roomCode);
  const p3 = roomStore.joinRoom("P3", created.roomCode);

  const room = roomStore.getRoom(created.roomCode);
  assert.ok(room);
  const hostState = room?.state.players.find((player) => player.playerId === created.hostPlayerId);
  const p1State = room?.state.players.find((player) => player.playerId === p1.joinedPlayerId);
  const p2State = room?.state.players.find((player) => player.playerId === p2.joinedPlayerId);
  const p3State = room?.state.players.find((player) => player.playerId === p3.joinedPlayerId);

  assert.ok(hostState && p1State && p2State && p3State);
  hostState!.chips = 1000;
  p1State!.chips = 300;
  p2State!.chips = 700;
  p3State!.chips = 1000;

  const started = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(started.street, "preflop");
  assert.equal(started.pot, 30);

  roomStore.performAction(p3.joinedPlayerId, created.roomCode, { type: "raise", amount: 400 });
  roomStore.performAction(created.hostPlayerId, created.roomCode, { type: "call" });
  roomStore.performAction(p1.joinedPlayerId, created.roomCode, { type: "all-in" });
  roomStore.performAction(p2.joinedPlayerId, created.roomCode, { type: "all-in" });
  roomStore.performAction(p3.joinedPlayerId, created.roomCode, { type: "call" });
  roomStore.performAction(created.hostPlayerId, created.roomCode, { type: "call" });
  roomStore.performAction(p3.joinedPlayerId, created.roomCode, { type: "all-in" });
  const hostFlopCall = roomStore.performAction(created.hostPlayerId, created.roomCode, { type: "call" });

  assert.equal(hostFlopCall.street, "showdown");
  assert.equal(hostFlopCall.pot, 3000);
  assert.deepEqual(hostFlopCall.totalContributionByPlayerId, {
    [created.hostPlayerId]: 1000,
    [p1.joinedPlayerId]: 300,
    [p2.joinedPlayerId]: 700,
    [p3.joinedPlayerId]: 1000
  });
  assert.equal(hostFlopCall.pots.length, 3);
  assert.deepEqual(hostFlopCall.pots[0], {
    potIndex: 0,
    kind: "main",
    amount: 1200,
    contributionCap: 300,
    contributorPlayerIds: [
      created.hostPlayerId,
      p1.joinedPlayerId,
      p2.joinedPlayerId,
      p3.joinedPlayerId
    ],
    eligiblePlayerIds: [
      created.hostPlayerId,
      p1.joinedPlayerId,
      p2.joinedPlayerId,
      p3.joinedPlayerId
    ]
  });
  assert.deepEqual(hostFlopCall.pots[1], {
    potIndex: 1,
    kind: "side",
    amount: 1200,
    contributionCap: 700,
    contributorPlayerIds: [created.hostPlayerId, p2.joinedPlayerId, p3.joinedPlayerId],
    eligiblePlayerIds: [created.hostPlayerId, p2.joinedPlayerId, p3.joinedPlayerId]
  });
  assert.deepEqual(hostFlopCall.pots[2], {
    potIndex: 2,
    kind: "side",
    amount: 600,
    contributionCap: 1000,
    contributorPlayerIds: [created.hostPlayerId, p3.joinedPlayerId],
    eligiblePlayerIds: [created.hostPlayerId, p3.joinedPlayerId]
  });
  assert.equal(
    hostFlopCall.pots.reduce((sum, pot) => sum + pot.amount, 0),
    hostFlopCall.pot
  );
});

test("folded contributors stay in pot accounting but are removed from eligibility", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700014",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const p1 = roomStore.joinRoom("P1", created.roomCode);
  const p2 = roomStore.joinRoom("P2", created.roomCode);

  const started = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(started.actingPlayerId, created.hostPlayerId);

  roomStore.performAction(created.hostPlayerId, created.roomCode, { type: "raise", amount: 60 });
  const p1Fold = roomStore.performAction(p1.joinedPlayerId, created.roomCode, { type: "fold" });
  const p2Call = roomStore.performAction(p2.joinedPlayerId, created.roomCode, { type: "call" });

  assert.equal(p1Fold.street, "preflop");
  assert.equal(p2Call.street, "flop");
  assert.equal(p2Call.pot, 130);
  assert.equal(p2Call.pots.length, 2);
  assert.equal(p2Call.pots[0]?.amount, 30);
  assert.equal(p2Call.pots[1]?.amount, 100);
  assert.deepEqual(p2Call.pots[0]?.contributorPlayerIds, [
    created.hostPlayerId,
    p1.joinedPlayerId,
    p2.joinedPlayerId
  ]);
  assert.deepEqual(p2Call.pots[0]?.eligiblePlayerIds, [created.hostPlayerId, p2.joinedPlayerId]);
  assert.deepEqual(p2Call.pots[1]?.contributorPlayerIds, [created.hostPlayerId, p2.joinedPlayerId]);
  assert.deepEqual(p2Call.pots[1]?.eligiblePlayerIds, [created.hostPlayerId, p2.joinedPlayerId]);
});

test("join rejects malformed and unknown room keys with explicit errors", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "111111",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1"
  });

  roomStore.createRoom("Host");

  assert.throws(() => roomStore.joinRoom("Bad<Name", "111111"), (error: unknown) => {
    assert.ok(error instanceof RoomJoinError);
    assert.equal(error.code, "DISPLAY_NAME_INVALID_CHARACTERS");
    return true;
  });

  assert.throws(() => roomStore.joinRoom("P1", "12ab"), (error: unknown) => {
    assert.ok(error instanceof RoomJoinError);
    assert.equal(error.code, "ROOM_CODE_INVALID");
    return true;
  });

  assert.throws(() => roomStore.joinRoom("P1", "222222"), (error: unknown) => {
    assert.ok(error instanceof RoomJoinError);
    assert.equal(error.code, "ROOM_NOT_FOUND");
    return true;
  });
});

test("join admits valid player and returns waiting-room snapshot", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "456789",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom(" Player A ", created.roomCode);

  assert.equal(joined.roomCode, "456789");
  assert.equal(joined.joinedDisplayName, "Player A");
  assert.equal(joined.roomStatus, "waiting");
  assert.equal(joined.street, "lobby");
  assert.equal(joined.actingPlayerId, null);
  assert.deepEqual(joined.expectedNextActions, ["start_game"]);
  assert.equal(joined.playerCount, 2);
  assert.equal(joined.players.length, 2);
  assert.deepEqual(joined.players.map((player) => player.displayName), ["Host", "Player A"]);
  assert.equal(joined.players[0]?.isHost, true);
  assert.equal(joined.players[1]?.isHost, false);
  assert.equal(joined.players[0]?.isConnected, true);
  assert.equal(roomStore.getRoom("456789")?.state.players.length, 2);
});

test("leave updates connected roster while preserving seat order and reuse", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "765432",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const p1 = roomStore.joinRoom("P1", created.roomCode);
  roomStore.joinRoom("P2", created.roomCode);

  const left = roomStore.leaveRoom(p1.joinedPlayerId, created.roomCode);
  assert.equal(left.playerCount, 2);
  assert.equal(left.players[1]?.isConnected, false);
  assert.equal(left.players[2]?.isConnected, true);

  const rejoined = roomStore.joinRoom("P3", created.roomCode);
  const seatOne = rejoined.players.find((player) => player.seatIndex === 1);

  assert.ok(seatOne);
  assert.equal(seatOne?.displayName, "P3");
  assert.equal(seatOne?.isConnected, true);
  assert.equal(rejoined.playerCount, 3);
});

test("join rejects when room is already full", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700001",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");

  for (let i = 0; i < 8; i += 1) {
    roomStore.joinRoom(`P${i + 1}`, created.roomCode);
  }

  assert.throws(() => roomStore.joinRoom("Overflow", created.roomCode), (error: unknown) => {
    assert.ok(error instanceof RoomJoinError);
    assert.equal(error.code, "ROOM_FULL");
    return true;
  });
});

test("leave rejects host and unknown player", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700002",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1"
  });

  const created = roomStore.createRoom("Host");

  assert.throws(() => roomStore.leaveRoom("missing", created.roomCode), (error: unknown) => {
    assert.ok(error instanceof RoomLeaveError);
    assert.equal(error.code, "PLAYER_NOT_FOUND");
    return true;
  });

  assert.throws(() => roomStore.leaveRoom(created.hostPlayerId, created.roomCode), (error: unknown) => {
    assert.ok(error instanceof RoomLeaveError);
    assert.equal(error.code, "HOST_LEAVE_NOT_ALLOWED");
    return true;
  });
});

test("disconnect during active hand auto-folds actor, reassigns host, and keeps action flow progressing", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700019",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const p1 = roomStore.joinRoom("P1", created.roomCode);
  const p2 = roomStore.joinRoom("P2", created.roomCode);

  const started = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(started.actingPlayerId, created.hostPlayerId);
  assert.equal(started.pendingActionPlayerIds.length, 3);

  const disconnected = roomStore.disconnectPlayer(created.hostPlayerId, created.roomCode);
  assert.equal(disconnected.autoFoldApplied, true);
  assert.equal(disconnected.changedConnectionState, true);
  assert.equal(disconnected.actingPlayerId, p1.joinedPlayerId);
  assert.equal(disconnected.street, "preflop");
  assert.deepEqual(disconnected.pendingActionPlayerIds, [p1.joinedPlayerId, p2.joinedPlayerId]);
  const disconnectedHost = disconnected.players.find((player) => player.playerId === created.hostPlayerId);
  const reassignedHost = disconnected.players.find((player) => player.playerId === p1.joinedPlayerId);
  assert.equal(disconnectedHost?.isConnected, false);
  assert.equal(reassignedHost?.isHost, true);

  const p1Call = roomStore.performAction(p1.joinedPlayerId, created.roomCode, { type: "call" });
  assert.equal(p1Call.street, "preflop");
  assert.equal(p1Call.actingPlayerId, p2.joinedPlayerId);
  const p2Check = roomStore.performAction(p2.joinedPlayerId, created.roomCode, { type: "check" });
  assert.equal(p2Check.street, "flop");
  assert.equal(p2Check.communityCards.length, 3);
});

test("disconnect can short-circuit to showdown and new host can resolve completion", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700020",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1"
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);
  const started = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(started.actingPlayerId, created.hostPlayerId);

  const disconnected = roomStore.disconnectPlayer(created.hostPlayerId, created.roomCode);
  assert.equal(disconnected.street, "showdown");
  assert.equal(disconnected.actingPlayerId, null);
  assert.equal(disconnected.autoFoldApplied, true);
  const newHost = disconnected.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.equal(newHost?.isHost, true);

  const resolved = roomStore.resolveShowdown(joined.joinedPlayerId, created.roomCode);
  assert.ok(resolved.showdownSummary);
  const complete = roomStore.advanceHandPhase(joined.joinedPlayerId, created.roomCode, "showdown");
  assert.equal(complete.street, "complete");
});

test("complete hand still pays showdown winner after disconnect in all-in scenario", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700029",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const p1 = roomStore.joinRoom("P1", created.roomCode);
  const p2 = roomStore.joinRoom("P2", created.roomCode);

  const room = roomStore.getRoom(created.roomCode);
  assert.ok(room);
  const hostState = room?.state.players.find((player) => player.playerId === created.hostPlayerId);
  const p1State = room?.state.players.find((player) => player.playerId === p1.joinedPlayerId);
  const p2State = room?.state.players.find((player) => player.playerId === p2.joinedPlayerId);
  assert.ok(hostState && p1State && p2State);
  hostState!.chips = 1000;
  p1State!.chips = 400;
  p2State!.chips = 700;

  roomStore.startGame(created.hostPlayerId, created.roomCode);
  roomStore.performAction(created.hostPlayerId, created.roomCode, { type: "all-in" });
  roomStore.performAction(p1.joinedPlayerId, created.roomCode, { type: "all-in" });
  const p2AllIn = roomStore.performAction(p2.joinedPlayerId, created.roomCode, { type: "all-in" });
  assert.equal(p2AllIn.street, "showdown");
  assert.equal(p2AllIn.pot, 2100);

  const showdownRoom = roomStore.getRoom(created.roomCode);
  assert.ok(showdownRoom?.handRuntime);
  showdownRoom!.state.street = "showdown";
  showdownRoom!.state.communityCards = ["Ah", "Kh", "Qh", "Jh", "2c"];
  showdownRoom!.handRuntime!.holeCardsByPlayerId.set(created.hostPlayerId, ["Th", "9d"]);
  showdownRoom!.handRuntime!.holeCardsByPlayerId.set(p1.joinedPlayerId, ["Ac", "Ad"]);
  showdownRoom!.handRuntime!.holeCardsByPlayerId.set(p2.joinedPlayerId, ["Tc", "9c"]);

  const resolved = roomStore.resolveShowdown(created.hostPlayerId, created.roomCode);
  assert.deepEqual(resolved.showdownSummary?.totalPayoutByPlayerId, {
    [created.hostPlayerId]: 2100
  });

  roomStore.disconnectPlayer(created.hostPlayerId, created.roomCode);
  const reassignedRoom = roomStore.getRoom(created.roomCode);
  assert.equal(reassignedRoom?.hostPlayerId, p1.joinedPlayerId);

  const complete = roomStore.advanceHandPhase(p1.joinedPlayerId, created.roomCode, "showdown");
  const completedHost = complete.players.find((player) => player.playerId === created.hostPlayerId);
  assert.equal(completedHost?.isConnected, false);
  assert.equal(completedHost?.chips, 2100);
  assert.equal(
    complete.players.reduce((sum, player) => sum + player.chips, 0),
    2100
  );
});

test("disconnect validates room code and known player", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700021",
    nextHostPlayerId: () => "host-1"
  });

  const created = roomStore.createRoom("Host");
  roomStore.joinRoom("P1", created.roomCode);
  roomStore.startGame(created.hostPlayerId, created.roomCode);

  assert.throws(() => roomStore.disconnectPlayer(created.hostPlayerId, "12a"), (error: unknown) => {
    assert.ok(error instanceof RoomDisconnectError);
    assert.equal(error.code, "ROOM_CODE_INVALID");
    return true;
  });

  assert.throws(() => roomStore.disconnectPlayer("missing-player", created.roomCode), (error: unknown) => {
    assert.ok(error instanceof RoomDisconnectError);
    assert.equal(error.code, "PLAYER_NOT_FOUND");
    return true;
  });
});

test("reconnect validates token and display-name match", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700022",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1",
    nextReconnectToken: (() => {
      const tokens = ["host-token", "player-token"];
      let index = 0;
      return () => tokens[index++] ?? `token-${index}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);

  assert.equal(created.reconnectToken, "host-token");
  assert.equal(joined.reconnectToken, "player-token");

  assert.throws(() => roomStore.reconnectPlayer("wrong-token", created.roomCode), (error: unknown) => {
    assert.ok(error instanceof RoomReconnectError);
    assert.equal(error.code, "RECONNECT_TOKEN_INVALID");
    return true;
  });

  assert.throws(
    () => roomStore.reconnectPlayer(joined.reconnectToken, created.roomCode, "Wrong Name"),
    (error: unknown) => {
      assert.ok(error instanceof RoomReconnectError);
      assert.equal(error.code, "DISPLAY_NAME_MISMATCH");
      return true;
    }
  );
});

test("reconnect restores disconnected seat and allows player to continue in next hand", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700023",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1",
    nextReconnectToken: (() => {
      const tokens = ["host-token", "player-token"];
      let index = 0;
      return () => tokens[index++] ?? `token-${index}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);
  roomStore.startGame(created.hostPlayerId, created.roomCode);

  const disconnected = roomStore.disconnectPlayer(joined.joinedPlayerId, created.roomCode);
  assert.equal(disconnected.changedConnectionState, true);
  assert.equal(disconnected.autoFoldApplied, true);
  const disconnectedPlayer = disconnected.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.equal(disconnectedPlayer?.isConnected, false);

  assert.throws(() => roomStore.getPlayerHandView(joined.joinedPlayerId, created.roomCode), (error: unknown) => {
    assert.ok(error instanceof RoomHandStateError);
    assert.equal(error.code, "ACTOR_NOT_FOUND");
    return true;
  });

  const reconnected = roomStore.reconnectPlayer(joined.reconnectToken, created.roomCode, "P1");
  assert.equal(reconnected.reconnectedPlayerId, joined.joinedPlayerId);
  assert.equal(reconnected.reconnectedDisplayName, "P1");
  assert.equal(reconnected.changedConnectionState, true);
  assert.equal(reconnected.role, "player");
  const reconnectedPlayer = reconnected.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.equal(reconnectedPlayer?.isConnected, true);

  const recoveredHandView = roomStore.getPlayerHandView(joined.joinedPlayerId, created.roomCode);
  assert.equal(recoveredHandView.holeCards.length, 2);

  const roomForRestart = roomStore.getRoom(created.roomCode);
  assert.ok(roomForRestart);
  roomForRestart!.state.street = "complete";

  const nextHand = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(nextHand.handNumber, 2);
  if (nextHand.actingPlayerId === joined.joinedPlayerId) {
    const p1Call = roomStore.performAction(joined.joinedPlayerId, created.roomCode, { type: "call" });
    assert.equal(p1Call.actedByPlayerId, joined.joinedPlayerId);
  } else {
    roomStore.performAction(created.hostPlayerId, created.roomCode, { type: "call" });
    const p1Check = roomStore.performAction(joined.joinedPlayerId, created.roomCode, { type: "check" });
    assert.equal(p1Check.actedByPlayerId, joined.joinedPlayerId);
  }
});

test("start game is host-only and requires between 2 and 9 connected players", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700003",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");

  assert.throws(() => roomStore.startGame(created.hostPlayerId, created.roomCode), (error: unknown) => {
    assert.ok(error instanceof RoomHostControlError);
    assert.equal(error.code, "INVALID_PLAYER_COUNT_TO_START");
    return true;
  });

  const joined = roomStore.joinRoom("P1", created.roomCode);

  assert.throws(() => roomStore.startGame(joined.joinedPlayerId, created.roomCode), (error: unknown) => {
    assert.ok(error instanceof RoomHostControlError);
    assert.equal(error.code, "HOST_ONLY_ACTION");
    return true;
  });

  const started = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(started.roomStatus, "in-hand");
  assert.equal(started.handNumber, 1);
  assert.equal(started.street, "preflop");
  assert.equal(started.communityCards.length, 0);
  assert.deepEqual(started.blindConfig, { smallBlind: 10, bigBlind: 20 });
  assert.deepEqual(started.lockedBlindConfig, { smallBlind: 10, bigBlind: 20 });
  assert.equal(started.dealerButtonSeatIndex, 0);
  assert.equal(started.smallBlindPlayerId, created.hostPlayerId);
  assert.equal(started.bigBlindPlayerId, joined.joinedPlayerId);
  assert.equal(started.smallBlindAmountPosted, 10);
  assert.equal(started.bigBlindAmountPosted, 20);
  assert.equal(started.actingPlayerId, created.hostPlayerId);
  assert.deepEqual(started.expectedNextActions, ["collect_preflop_actions", "advance_to_flop"]);
  assert.equal(started.playerCount, 2);
  assert.equal(started.startedByDisplayName, "Host");
  const startedHost = started.players.find((player) => player.playerId === created.hostPlayerId);
  const startedP1 = started.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.equal(startedHost?.chips, 990);
  assert.equal(startedP1?.chips, 980);
  assert.equal(startedHost?.currentBet, 10);
  assert.equal(startedP1?.currentBet, 20);
  assert.equal(startedHost?.totalContribution, 10);
  assert.equal(startedP1?.totalContribution, 20);
  assert.equal(startedHost?.hasFolded, false);
  assert.equal(startedP1?.isAllIn, false);

  const room = roomStore.getRoom(created.roomCode);
  assert.equal(room?.state.pot, 30);
  assert.equal(room?.state.highestBet, 20);

  assert.throws(() => roomStore.joinRoom("Late", created.roomCode), (error: unknown) => {
    assert.ok(error instanceof RoomJoinError);
    assert.equal(error.code, "ROOM_NOT_JOINABLE");
    return true;
  });
});

test("blind configuration is pre-game configurable, host-only, and locked once hand starts", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700009",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1"
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);

  assert.throws(
    () => roomStore.setBlindConfig(joined.joinedPlayerId, created.roomCode, 15, 30),
    (error: unknown) => {
      assert.ok(error instanceof RoomBlindConfigError);
      assert.equal(error.code, "HOST_ONLY_ACTION");
      return true;
    }
  );

  assert.throws(
    () => roomStore.setBlindConfig(created.hostPlayerId, created.roomCode, 40, 20),
    (error: unknown) => {
      assert.ok(error instanceof RoomBlindConfigError);
      assert.equal(error.code, "BLIND_VALUE_INVALID");
      return true;
    }
  );

  const configured = roomStore.setBlindConfig(created.hostPlayerId, created.roomCode, 25, 50);
  assert.deepEqual(configured.blindConfig, { smallBlind: 25, bigBlind: 50 });
  assert.equal(configured.lockedBlindConfig, null);

  const started = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.deepEqual(started.blindConfig, { smallBlind: 25, bigBlind: 50 });
  assert.deepEqual(started.lockedBlindConfig, { smallBlind: 25, bigBlind: 50 });
  assert.equal(started.smallBlindAmountPosted, 25);
  assert.equal(started.bigBlindAmountPosted, 50);

  const room = roomStore.getRoom(created.roomCode);
  assert.equal(room?.state.pot, 75);
  assert.equal(room?.state.highestBet, 50);

  assert.throws(
    () => roomStore.setBlindConfig(created.hostPlayerId, created.roomCode, 5, 10),
    (error: unknown) => {
      assert.ok(error instanceof RoomBlindConfigError);
      assert.equal(error.code, "ROOM_NOT_WAITING");
      return true;
    }
  );
});

test("blind configuration unlocks again after restart confirmation resolves", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700035",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1"
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);
  roomStore.startGame(created.hostPlayerId, created.roomCode);
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "preflop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "flop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "turn");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "river");

  const room = roomStore.getRoom(created.roomCode);
  assert.ok(room?.handRuntime);
  room!.state.street = "showdown";
  room!.state.communityCards = ["Ah", "Kh", "Qh", "Jh", "2c"];
  room!.state.pot = 2000;
  room!.handRuntime!.holeCardsByPlayerId.set(created.hostPlayerId, ["Th", "9d"]);
  room!.handRuntime!.holeCardsByPlayerId.set(joined.joinedPlayerId, ["Ac", "Ad"]);
  room!.handRuntime!.pots = [
    {
      potIndex: 0,
      kind: "main",
      amount: 2000,
      contributionCap: 1000,
      contributorPlayerIds: [created.hostPlayerId, joined.joinedPlayerId],
      eligiblePlayerIds: [created.hostPlayerId, joined.joinedPlayerId]
    }
  ];
  const hostState = room!.state.players.find((player) => player.playerId === created.hostPlayerId);
  const joinedState = room!.state.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.ok(hostState && joinedState);
  hostState!.chips = 0;
  joinedState!.chips = 0;

  roomStore.resolveShowdown(created.hostPlayerId, created.roomCode);
  const complete = roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "showdown");
  assert.ok(complete.restartPrompt);

  assert.throws(
    () => roomStore.setBlindConfig(created.hostPlayerId, created.roomCode, 30, 60),
    (error: unknown) => {
      assert.ok(error instanceof RoomBlindConfigError);
      assert.equal(error.code, "ROOM_NOT_WAITING");
      return true;
    }
  );

  roomStore.submitRestartDecision(created.hostPlayerId, created.roomCode);
  const restarted = roomStore.submitRestartDecision(joined.joinedPlayerId, created.roomCode);
  assert.equal(restarted.restartPrompt, null);

  const configured = roomStore.setBlindConfig(created.hostPlayerId, created.roomCode, 30, 60);
  assert.deepEqual(configured.blindConfig, { smallBlind: 30, bigBlind: 60 });
});

test("host can configure per-player chips before next hand start", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700036",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1"
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);

  assert.throws(
    () => roomStore.setPlayerChips(joined.joinedPlayerId, created.roomCode, created.hostPlayerId, 1200),
    (error: unknown) => {
      assert.ok(error instanceof RoomChipConfigError);
      assert.equal(error.code, "HOST_ONLY_ACTION");
      return true;
    }
  );

  assert.throws(
    () => roomStore.setPlayerChips(created.hostPlayerId, created.roomCode, joined.joinedPlayerId, 0),
    (error: unknown) => {
      assert.ok(error instanceof RoomChipConfigError);
      assert.equal(error.code, "CHIPS_VALUE_INVALID");
      return true;
    }
  );

  assert.throws(
    () => roomStore.setPlayerChips(created.hostPlayerId, created.roomCode, "missing-player", 800),
    (error: unknown) => {
      assert.ok(error instanceof RoomChipConfigError);
      assert.equal(error.code, "TARGET_PLAYER_NOT_FOUND");
      return true;
    }
  );

  let configured = roomStore.setPlayerChips(created.hostPlayerId, created.roomCode, created.hostPlayerId, 1500);
  assert.equal(
    configured.players.find((player) => player.playerId === created.hostPlayerId)?.chips,
    1500
  );

  configured = roomStore.setPlayerChips(created.hostPlayerId, created.roomCode, joined.joinedPlayerId, 800);
  assert.equal(
    configured.players.find((player) => player.playerId === joined.joinedPlayerId)?.chips,
    800
  );

  const started = roomStore.startGame(created.hostPlayerId, created.roomCode);
  const startedHost = started.players.find((player) => player.playerId === created.hostPlayerId);
  const startedJoined = started.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.equal(startedHost?.chips, 1490);
  assert.equal(startedJoined?.chips, 780);

  assert.throws(
    () => roomStore.setPlayerChips(created.hostPlayerId, created.roomCode, joined.joinedPlayerId, 900),
    (error: unknown) => {
      assert.ok(error instanceof RoomChipConfigError);
      assert.equal(error.code, "ROOM_NOT_WAITING");
      return true;
    }
  );
});

test("start game shuffles one unique deck and deals two private cards per connected player", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700007",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const p1 = roomStore.joinRoom("P1", created.roomCode);
  const p2 = roomStore.joinRoom("P2", created.roomCode);

  roomStore.startGame(created.hostPlayerId, created.roomCode);

  const hostView = roomStore.getPlayerHandView(created.hostPlayerId, created.roomCode);
  const p1View = roomStore.getPlayerHandView(p1.joinedPlayerId, created.roomCode);
  const p2View = roomStore.getPlayerHandView(p2.joinedPlayerId, created.roomCode);

  assert.equal(hostView.holeCards.length, 2);
  assert.equal(p1View.holeCards.length, 2);
  assert.equal(p2View.holeCards.length, 2);
  assert.equal(hostView.communityCards.length, 0);

  const hostCards = hostView.holeCards;
  const p1Cards = p1View.holeCards;
  const p2Cards = p2View.holeCards;
  const dealtSet = new Set([...hostCards, ...p1Cards, ...p2Cards]);
  assert.equal(dealtSet.size, 6);

  const room = roomStore.getRoom(created.roomCode);
  assert.ok(room?.handRuntime);
  assert.equal(room?.handRuntime?.deck.length, 46);
  const fullDeckSet = new Set([
    ...(room?.handRuntime?.deck ?? []),
    ...hostCards,
    ...p1Cards,
    ...p2Cards
  ]);
  assert.equal(fullDeckSet.size, 52);
});

test("advance hand phase follows deterministic order and publishes next expected actions", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700005",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const p1 = roomStore.joinRoom("P1", created.roomCode);
  const p2 = roomStore.joinRoom("P2", created.roomCode);

  const started = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(started.dealerButtonSeatIndex, 0);
  assert.equal(started.smallBlindPlayerId, p1.joinedPlayerId);
  assert.equal(started.bigBlindPlayerId, p2.joinedPlayerId);
  assert.equal(started.actingPlayerId, created.hostPlayerId);
  assert.equal(started.smallBlindAmountPosted, 10);
  assert.equal(started.bigBlindAmountPosted, 20);

  const flop = roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "preflop");
  assert.equal(flop.previousStreet, "preflop");
  assert.equal(flop.street, "flop");
  assert.equal(flop.communityCards.length, 3);
  assert.deepEqual(flop.expectedNextActions, ["collect_flop_actions", "advance_to_turn"]);

  const turn = roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "flop");
  assert.equal(turn.previousStreet, "flop");
  assert.equal(turn.street, "turn");
  assert.equal(turn.communityCards.length, 4);
  assert.deepEqual(turn.expectedNextActions, ["collect_turn_actions", "advance_to_river"]);

  const river = roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "turn");
  assert.equal(river.previousStreet, "turn");
  assert.equal(river.street, "river");
  assert.equal(river.communityCards.length, 5);
  assert.deepEqual(river.expectedNextActions, ["collect_river_actions", "advance_to_showdown"]);

  const showdown = roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "river");
  assert.equal(showdown.previousStreet, "river");
  assert.equal(showdown.street, "showdown");
  assert.equal(showdown.actingPlayerId, null);
  assert.deepEqual(showdown.expectedNextActions, ["resolve_showdown", "complete_hand"]);

  const resolved = roomStore.resolveShowdown(created.hostPlayerId, created.roomCode);
  assert.equal(resolved.street, "showdown");
  assert.ok(resolved.showdownSummary);
  assert.equal(resolved.showdownSummary?.potResults.length, resolved.pots.length);

  const complete = roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "showdown");
  assert.equal(complete.previousStreet, "showdown");
  assert.equal(complete.street, "complete");
  assert.equal(complete.actingPlayerId, null);
  assert.equal(complete.dealerButtonSeatIndex, 1);
  assert.deepEqual(complete.expectedNextActions, ["start_next_hand"]);

  const roster = roomStore.getRoster(created.roomCode);
  assert.equal(roster.street, "complete");
  assert.equal(roster.communityCards.length, 5);
  assert.deepEqual(roster.expectedNextActions, ["start_next_hand"]);
});

test("player hand view never leaks other private cards before showdown", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700008",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);
  roomStore.startGame(created.hostPlayerId, created.roomCode);

  const hostPreflopView = roomStore.getPlayerHandView(created.hostPlayerId, created.roomCode);
  const otherPlayerFromHost = hostPreflopView.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.ok(otherPlayerFromHost);
  assert.equal(otherPlayerFromHost?.holeCards, null);
  assert.equal(otherPlayerFromHost?.hiddenHoleCardCount, 2);

  const playerPreflopView = roomStore.getPlayerHandView(joined.joinedPlayerId, created.roomCode);
  const hostFromPlayer = playerPreflopView.players.find((player) => player.playerId === created.hostPlayerId);
  assert.ok(hostFromPlayer);
  assert.equal(hostFromPlayer?.holeCards, null);
  assert.equal(hostFromPlayer?.hiddenHoleCardCount, 2);

  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "preflop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "flop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "turn");

  const riverView = roomStore.getPlayerHandView(created.hostPlayerId, created.roomCode);
  assert.equal(riverView.street, "river");
  assert.equal(riverView.communityCards.length, 5);
  const riverOpponent = riverView.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.equal(riverOpponent?.holeCards, null);
  assert.equal(riverOpponent?.hiddenHoleCardCount, 2);

  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "river");
  const showdownView = roomStore.getPlayerHandView(created.hostPlayerId, created.roomCode);
  assert.equal(showdownView.street, "showdown");
  const showdownOpponent = showdownView.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.ok(showdownOpponent?.holeCards);
  assert.equal(showdownOpponent?.holeCards?.length, 2);
  assert.equal(showdownOpponent?.hiddenHoleCardCount, 0);
});

test("advance hand phase rejects duplicate and out-of-order transitions", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700006",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);
  roomStore.startGame(created.hostPlayerId, created.roomCode);
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "preflop");

  assert.throws(
    () => roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "lobby"),
    (error: unknown) => {
      assert.ok(error instanceof RoomHandStateError);
      assert.equal(error.code, "EXPECTED_STREET_INVALID");
      return true;
    }
  );

  assert.throws(
    () => roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "preflop"),
    (error: unknown) => {
      assert.ok(error instanceof RoomHandStateError);
      assert.equal(error.code, "HAND_PHASE_OUT_OF_ORDER");
      return true;
    }
  );

  assert.throws(
    () => roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "river"),
    (error: unknown) => {
      assert.ok(error instanceof RoomHandStateError);
      assert.equal(error.code, "HAND_PHASE_OUT_OF_ORDER");
      return true;
    }
  );

  assert.throws(
    () => roomStore.advanceHandPhase(joined.joinedPlayerId, created.roomCode, "flop"),
    (error: unknown) => {
      assert.ok(error instanceof RoomHandStateError);
      assert.equal(error.code, "HOST_ONLY_ACTION");
      return true;
    }
  );

  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "flop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "turn");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "river");
  assert.throws(
    () => roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "showdown"),
    (error: unknown) => {
      assert.ok(error instanceof RoomHandStateError);
      assert.equal(error.code, "HAND_PHASE_OUT_OF_ORDER");
      return true;
    }
  );
  roomStore.resolveShowdown(created.hostPlayerId, created.roomCode);
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "showdown");

  assert.throws(
    () => roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "complete"),
    (error: unknown) => {
      assert.ok(error instanceof RoomHandStateError);
      assert.equal(error.code, "HAND_ALREADY_COMPLETE");
      return true;
    }
  );
});

test("resolveShowdown ranks eligible players and distributes each pot with winning labels", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700015",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const p1 = roomStore.joinRoom("P1", created.roomCode);
  const p2 = roomStore.joinRoom("P2", created.roomCode);
  roomStore.startGame(created.hostPlayerId, created.roomCode);
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "preflop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "flop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "turn");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "river");

  const room = roomStore.getRoom(created.roomCode);
  assert.ok(room?.handRuntime);
  room!.state.street = "showdown";
  room!.state.communityCards = ["Ah", "Kh", "Qh", "Jh", "2c"];
  room!.handRuntime!.holeCardsByPlayerId.set(created.hostPlayerId, ["Th", "9d"]);
  room!.handRuntime!.holeCardsByPlayerId.set(p1.joinedPlayerId, ["Ac", "Ad"]);
  room!.handRuntime!.holeCardsByPlayerId.set(p2.joinedPlayerId, ["Tc", "9c"]);
  room!.handRuntime!.pots = [
    {
      potIndex: 0,
      kind: "main",
      amount: 300,
      contributionCap: 100,
      contributorPlayerIds: [created.hostPlayerId, p1.joinedPlayerId, p2.joinedPlayerId],
      eligiblePlayerIds: [created.hostPlayerId, p1.joinedPlayerId, p2.joinedPlayerId]
    },
    {
      potIndex: 1,
      kind: "side",
      amount: 200,
      contributionCap: 200,
      contributorPlayerIds: [created.hostPlayerId, p1.joinedPlayerId],
      eligiblePlayerIds: [created.hostPlayerId, p1.joinedPlayerId]
    }
  ];

  const resolved = roomStore.resolveShowdown(created.hostPlayerId, created.roomCode);
  assert.ok(resolved.showdownSummary);
  assert.equal(resolved.showdownSummary?.potResults.length, 2);
  assert.deepEqual(resolved.showdownSummary?.potResults[0], {
    potIndex: 0,
    kind: "main",
    amount: 300,
    eligiblePlayerIds: [created.hostPlayerId, p1.joinedPlayerId, p2.joinedPlayerId],
    winnerPlayerIds: [created.hostPlayerId],
    winnerHandLabel: "Straight Flush",
    payoutByPlayerId: { [created.hostPlayerId]: 300 }
  });
  assert.deepEqual(resolved.showdownSummary?.potResults[1], {
    potIndex: 1,
    kind: "side",
    amount: 200,
    eligiblePlayerIds: [created.hostPlayerId, p1.joinedPlayerId],
    winnerPlayerIds: [created.hostPlayerId],
    winnerHandLabel: "Straight Flush",
    payoutByPlayerId: { [created.hostPlayerId]: 200 }
  });
  assert.deepEqual(resolved.showdownSummary?.totalPayoutByPlayerId, {
    [created.hostPlayerId]: 500
  });

  const hostResult = resolved.showdownSummary?.playerResults.find(
    (player) => player.playerId === created.hostPlayerId
  );
  const p1Result = resolved.showdownSummary?.playerResults.find((player) => player.playerId === p1.joinedPlayerId);
  const p2Result = resolved.showdownSummary?.playerResults.find((player) => player.playerId === p2.joinedPlayerId);
  assert.equal(hostResult?.bestHandLabel, "Straight Flush");
  assert.equal(p1Result?.bestHandLabel, "Three of a Kind");
  assert.equal(p2Result?.bestHandLabel, "Straight");

  assert.throws(
    () => roomStore.resolveShowdown(p1.joinedPlayerId, created.roomCode),
    (error: unknown) => {
      assert.ok(error instanceof RoomHandStateError);
      assert.equal(error.code, "HOST_ONLY_ACTION");
      return true;
    }
  );
});

test("resolveShowdown splits tied pots deterministically by seat order", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700016",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1"
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);
  roomStore.startGame(created.hostPlayerId, created.roomCode);
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "preflop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "flop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "turn");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "river");

  const room = roomStore.getRoom(created.roomCode);
  assert.ok(room?.handRuntime);
  room!.state.street = "showdown";
  room!.state.communityCards = ["Ah", "Kd", "Qc", "Js", "2d"];
  room!.handRuntime!.holeCardsByPlayerId.set(created.hostPlayerId, ["Tc", "3c"]);
  room!.handRuntime!.holeCardsByPlayerId.set(joined.joinedPlayerId, ["Td", "4d"]);
  room!.handRuntime!.pots = [
    {
      potIndex: 0,
      kind: "main",
      amount: 101,
      contributionCap: 50,
      contributorPlayerIds: [created.hostPlayerId, joined.joinedPlayerId],
      eligiblePlayerIds: [created.hostPlayerId, joined.joinedPlayerId]
    }
  ];

  const resolved = roomStore.resolveShowdown(created.hostPlayerId, created.roomCode);
  assert.ok(resolved.showdownSummary);
  assert.equal(resolved.showdownSummary?.potResults.length, 1);
  assert.deepEqual(resolved.showdownSummary?.potResults[0], {
    potIndex: 0,
    kind: "main",
    amount: 101,
    eligiblePlayerIds: [created.hostPlayerId, joined.joinedPlayerId],
    winnerPlayerIds: [created.hostPlayerId, joined.joinedPlayerId],
    winnerHandLabel: "Straight",
    payoutByPlayerId: {
      [created.hostPlayerId]: 51,
      [joined.joinedPlayerId]: 50
    }
  });
  assert.deepEqual(resolved.showdownSummary?.totalPayoutByPlayerId, {
    [created.hostPlayerId]: 51,
    [joined.joinedPlayerId]: 50
  });
});

test("complete hand settles payouts, busts zero-chip players, and allows next hand from complete", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700017",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const p1 = roomStore.joinRoom("P1", created.roomCode);
  const p2 = roomStore.joinRoom("P2", created.roomCode);
  roomStore.startGame(created.hostPlayerId, created.roomCode);
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "preflop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "flop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "turn");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "river");

  const room = roomStore.getRoom(created.roomCode);
  assert.ok(room?.handRuntime);
  room!.state.street = "showdown";
  room!.state.communityCards = ["Ah", "Kh", "Qh", "Jh", "2c"];
  room!.state.pot = 300;
  room!.handRuntime!.holeCardsByPlayerId.set(created.hostPlayerId, ["9d", "9c"]);
  room!.handRuntime!.holeCardsByPlayerId.set(p1.joinedPlayerId, ["Ac", "Ad"]);
  room!.handRuntime!.holeCardsByPlayerId.set(p2.joinedPlayerId, ["Th", "3h"]);
  room!.handRuntime!.pots = [
    {
      potIndex: 0,
      kind: "main",
      amount: 300,
      contributionCap: 100,
      contributorPlayerIds: [created.hostPlayerId, p1.joinedPlayerId, p2.joinedPlayerId],
      eligiblePlayerIds: [created.hostPlayerId, p1.joinedPlayerId, p2.joinedPlayerId]
    }
  ];

  const hostState = room!.state.players.find((player) => player.playerId === created.hostPlayerId);
  const p1State = room!.state.players.find((player) => player.playerId === p1.joinedPlayerId);
  const p2State = room!.state.players.find((player) => player.playerId === p2.joinedPlayerId);
  assert.ok(hostState && p1State && p2State);
  hostState!.chips = 120;
  p1State!.chips = 0;
  p2State!.chips = 10;

  const resolved = roomStore.resolveShowdown(created.hostPlayerId, created.roomCode);
  assert.deepEqual(resolved.showdownSummary?.totalPayoutByPlayerId, {
    [p2.joinedPlayerId]: 300
  });

  const complete = roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "showdown");
  assert.equal(complete.street, "complete");
  assert.equal(complete.playerCount, 2);
  const completeP1 = complete.players.find((player) => player.playerId === p1.joinedPlayerId);
  assert.equal(completeP1?.isConnected, false);

  const settledRoom = roomStore.getRoom(created.roomCode);
  assert.ok(settledRoom);
  const settledHost = settledRoom?.state.players.find((player) => player.playerId === created.hostPlayerId);
  const settledP1 = settledRoom?.state.players.find((player) => player.playerId === p1.joinedPlayerId);
  const settledP2 = settledRoom?.state.players.find((player) => player.playerId === p2.joinedPlayerId);
  assert.equal(settledHost?.chips, 120);
  assert.equal(settledP1?.chips, 0);
  assert.equal(settledP2?.chips, 310);
  assert.equal(settledP1?.isConnected, false);

  const nextHand = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(nextHand.handNumber, 2);
  assert.equal(nextHand.street, "preflop");
  assert.equal(nextHand.playerCount, 2);
  assert.equal(nextHand.currentBetByPlayerId[p1.joinedPlayerId], undefined);
  assert.equal(nextHand.pendingActionPlayerIds.includes(p1.joinedPlayerId), false);

  const nextRoom = roomStore.getRoom(created.roomCode);
  assert.equal(nextRoom?.handRuntime?.holeCardsByPlayerId.has(p1.joinedPlayerId), false);
});

test("heads-up complete requires restart confirmations before stacks reset for next hand", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700031",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);

  roomStore.startGame(created.hostPlayerId, created.roomCode);
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "preflop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "flop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "turn");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "river");

  const room = roomStore.getRoom(created.roomCode);
  assert.ok(room?.handRuntime);
  room!.state.street = "showdown";
  room!.state.communityCards = ["Ah", "Kh", "Qh", "Jh", "2c"];
  room!.state.pot = 2000;
  room!.handRuntime!.holeCardsByPlayerId.set(created.hostPlayerId, ["Th", "9d"]);
  room!.handRuntime!.holeCardsByPlayerId.set(joined.joinedPlayerId, ["Ac", "Ad"]);
  room!.handRuntime!.pots = [
    {
      potIndex: 0,
      kind: "main",
      amount: 2000,
      contributionCap: 1000,
      contributorPlayerIds: [created.hostPlayerId, joined.joinedPlayerId],
      eligiblePlayerIds: [created.hostPlayerId, joined.joinedPlayerId]
    }
  ];

  const hostState = room!.state.players.find((player) => player.playerId === created.hostPlayerId);
  const joinedState = room!.state.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.ok(hostState && joinedState);
  hostState!.chips = 0;
  joinedState!.chips = 0;

  const resolved = roomStore.resolveShowdown(created.hostPlayerId, created.roomCode);
  assert.deepEqual(resolved.showdownSummary?.totalPayoutByPlayerId, {
    [created.hostPlayerId]: 2000
  });

  const complete = roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "showdown");
  assert.equal(complete.street, "complete");
  assert.equal(complete.playerCount, 2);
  const completedHost = complete.players.find((player) => player.playerId === created.hostPlayerId);
  const completedJoined = complete.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.equal(completedHost?.chips, 2000);
  assert.equal(completedJoined?.chips, 0);
  assert.equal(completedHost?.isConnected, true);
  assert.equal(completedJoined?.isConnected, true);
  assert.ok(complete.restartPrompt);
  assert.deepEqual(complete.restartPrompt?.requiredPlayerIds, [created.hostPlayerId, joined.joinedPlayerId]);
  assert.deepEqual(complete.restartPrompt?.readyPlayerIds, []);

  const joinedViewAtComplete = roomStore.getPlayerHandView(joined.joinedPlayerId, created.roomCode);
  assert.equal(joinedViewAtComplete.holeCards.length, 2);

  assert.throws(
    () => roomStore.startGame(created.hostPlayerId, created.roomCode),
    (error: unknown) => {
      assert.ok(error instanceof RoomHostControlError);
      assert.equal(error.code, "RESTART_DECISION_REQUIRED");
      return true;
    }
  );

  const hostRestart = roomStore.submitRestartDecision(created.hostPlayerId, created.roomCode);
  assert.equal(hostRestart.restartApplied, false);
  assert.deepEqual(hostRestart.restartPrompt?.readyPlayerIds, [created.hostPlayerId]);

  const joinedRestart = roomStore.submitRestartDecision(joined.joinedPlayerId, created.roomCode);
  assert.equal(joinedRestart.restartApplied, true);
  assert.equal(joinedRestart.restartPrompt, null);
  const restartedHost = joinedRestart.players.find((player) => player.playerId === created.hostPlayerId);
  const restartedJoined = joinedRestart.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.equal(restartedHost?.chips, 1000);
  assert.equal(restartedJoined?.chips, 1000);
  assert.equal(restartedHost?.isConnected, true);
  assert.equal(restartedJoined?.isConnected, true);

  const nextHand = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(nextHand.handNumber, 2);
  assert.equal(nextHand.playerCount, 2);
});

test("all-in followed by opponent fold awards pot to all-in player without forced restart reset", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700034",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1"
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);
  const started = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.ok(started.actingPlayerId);

  const firstActorId = started.actingPlayerId!;
  const secondActorId =
    firstActorId === created.hostPlayerId ? joined.joinedPlayerId : created.hostPlayerId;

  const allInResult = roomStore.performAction(firstActorId, created.roomCode, { type: "all-in" });
  assert.equal(allInResult.actingPlayerId, secondActorId);

  const foldResult = roomStore.performAction(secondActorId, created.roomCode, { type: "fold" });
  assert.equal(foldResult.street, "showdown");

  const resolved = roomStore.resolveShowdown(created.hostPlayerId, created.roomCode);
  const winnerPayout = resolved.showdownSummary?.totalPayoutByPlayerId[firstActorId] ?? 0;
  assert.ok(winnerPayout > 0);

  const complete = roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "showdown");
  assert.equal(complete.street, "complete");
  assert.equal(complete.restartPrompt, null);

  const winner = complete.players.find((player) => player.playerId === firstActorId);
  const loser = complete.players.find((player) => player.playerId === secondActorId);
  assert.ok(winner && loser);
  assert.ok(winner!.chips > 1000);
  assert.ok(loser!.chips < 1000);

  const nextHand = roomStore.startGame(created.hostPlayerId, created.roomCode);
  assert.equal(nextHand.handNumber, 2);
});

test("host can leave during complete-state restart prompt and host role reassigns", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700033",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1"
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);

  roomStore.startGame(created.hostPlayerId, created.roomCode);
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "preflop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "flop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "turn");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "river");

  const room = roomStore.getRoom(created.roomCode);
  assert.ok(room?.handRuntime);
  room!.state.street = "showdown";
  room!.state.communityCards = ["Ah", "Kh", "Qh", "Jh", "2c"];
  room!.state.pot = 2000;
  room!.handRuntime!.holeCardsByPlayerId.set(created.hostPlayerId, ["Th", "9d"]);
  room!.handRuntime!.holeCardsByPlayerId.set(joined.joinedPlayerId, ["Ac", "Ad"]);
  room!.handRuntime!.pots = [
    {
      potIndex: 0,
      kind: "main",
      amount: 2000,
      contributionCap: 1000,
      contributorPlayerIds: [created.hostPlayerId, joined.joinedPlayerId],
      eligiblePlayerIds: [created.hostPlayerId, joined.joinedPlayerId]
    }
  ];
  const hostState = room!.state.players.find((player) => player.playerId === created.hostPlayerId);
  const joinedState = room!.state.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.ok(hostState && joinedState);
  hostState!.chips = 0;
  joinedState!.chips = 0;

  roomStore.resolveShowdown(created.hostPlayerId, created.roomCode);
  const complete = roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "showdown");
  assert.equal(complete.street, "complete");
  assert.ok(complete.restartPrompt);

  const left = roomStore.leaveRoom(created.hostPlayerId, created.roomCode);
  assert.equal(left.leftPlayerId, created.hostPlayerId);
  const leftHost = left.players.find((player) => player.playerId === created.hostPlayerId);
  const newHost = left.players.find((player) => player.playerId === joined.joinedPlayerId);
  assert.equal(leftHost?.isConnected, false);
  assert.equal(newHost?.isHost, true);
});

test("complete hand reassigns host when previous host busts", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700018",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const p1 = roomStore.joinRoom("P1", created.roomCode);
  const p2 = roomStore.joinRoom("P2", created.roomCode);
  roomStore.startGame(created.hostPlayerId, created.roomCode);
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "preflop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "flop");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "turn");
  roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "river");

  const room = roomStore.getRoom(created.roomCode);
  assert.ok(room?.handRuntime);
  room!.state.street = "showdown";
  room!.state.communityCards = ["Ah", "Kh", "Qh", "Jh", "2c"];
  room!.state.pot = 100;
  room!.handRuntime!.holeCardsByPlayerId.set(created.hostPlayerId, ["Tc", "9c"]);
  room!.handRuntime!.holeCardsByPlayerId.set(p1.joinedPlayerId, ["Ac", "Ad"]);
  room!.handRuntime!.holeCardsByPlayerId.set(p2.joinedPlayerId, ["Th", "3h"]);
  room!.handRuntime!.pots = [
    {
      potIndex: 0,
      kind: "main",
      amount: 100,
      contributionCap: 50,
      contributorPlayerIds: [created.hostPlayerId, p1.joinedPlayerId, p2.joinedPlayerId],
      eligiblePlayerIds: [created.hostPlayerId, p1.joinedPlayerId, p2.joinedPlayerId]
    }
  ];

  const hostState = room!.state.players.find((player) => player.playerId === created.hostPlayerId);
  const p1State = room!.state.players.find((player) => player.playerId === p1.joinedPlayerId);
  const p2State = room!.state.players.find((player) => player.playerId === p2.joinedPlayerId);
  assert.ok(hostState && p1State && p2State);
  hostState!.chips = 0;
  p1State!.chips = 10;
  p2State!.chips = 20;

  roomStore.resolveShowdown(created.hostPlayerId, created.roomCode);
  const complete = roomStore.advanceHandPhase(created.hostPlayerId, created.roomCode, "showdown");
  const completedHost = complete.players.find((player) => player.playerId === created.hostPlayerId);
  assert.equal(completedHost?.isConnected, false);

  const reassigned = roomStore.getRoom(created.roomCode);
  assert.equal(reassigned?.hostPlayerId, p1.joinedPlayerId);
  assert.equal(reassigned?.state.hostPlayerId, p1.joinedPlayerId);

  const nextHand = roomStore.startGame(p1.joinedPlayerId, created.roomCode);
  assert.equal(nextHand.startedByPlayerId, p1.joinedPlayerId);
  assert.equal(nextHand.smallBlindPlayerId === created.hostPlayerId, false);
  assert.equal(nextHand.bigBlindPlayerId === created.hostPlayerId, false);
});

test("host can dissolve room and disconnect remaining players", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "700004",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: (() => {
      let id = 1;
      return () => `player-${id++}`;
    })()
  });

  const created = roomStore.createRoom("Host");
  const joined = roomStore.joinRoom("P1", created.roomCode);

  assert.throws(() => roomStore.dissolveRoom(joined.joinedPlayerId, created.roomCode), (error: unknown) => {
    assert.ok(error instanceof RoomHostControlError);
    assert.equal(error.code, "HOST_ONLY_ACTION");
    return true;
  });

  const dissolved = roomStore.dissolveRoom(created.hostPlayerId, created.roomCode);

  assert.equal(dissolved.roomStatus, "dissolved");
  assert.equal(dissolved.playerCount, 0);
  assert.equal(dissolved.players.length, 2);
  assert.equal(dissolved.players[0]?.isConnected, false);
  assert.equal(dissolved.players[1]?.isConnected, false);
  assert.equal(roomStore.hasRoom(created.roomCode), false);

  assert.throws(() => roomStore.getRoster(created.roomCode), (error: unknown) => {
    assert.ok(error instanceof RoomJoinError);
    assert.equal(error.code, "ROOM_NOT_FOUND");
    return true;
  });
});

test("waiting-room disconnect updates lifecycle metadata for activity and empty-room timing", () => {
  let now = 1_000;
  const roomStore = createRoomStore({
    nextRoomCode: () => "700030",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1",
    nowMs: () => now
  });

  const created = roomStore.createRoom("Host");
  const createdRoom = roomStore.getRoom(created.roomCode);
  assert.equal(createdRoom?.createdAtMs, 1_000);
  assert.equal(createdRoom?.lastActivityAtMs, 1_000);
  assert.equal(createdRoom?.activeConnectionCount, 1);
  assert.equal(createdRoom?.lastEmptyAtMs, null);

  now = 1_100;
  const joined = roomStore.joinRoom("P1", created.roomCode);
  const joinedRoom = roomStore.getRoom(created.roomCode);
  assert.equal(joinedRoom?.lastActivityAtMs, 1_100);
  assert.equal(joinedRoom?.activeConnectionCount, 2);
  assert.equal(joinedRoom?.lastEmptyAtMs, null);

  now = 1_200;
  const playerDisconnected = roomStore.disconnectPlayer(joined.joinedPlayerId, created.roomCode);
  assert.equal(playerDisconnected.changedConnectionState, true);
  assert.equal(playerDisconnected.autoFoldApplied, false);
  const afterPlayerDisconnect = roomStore.getRoom(created.roomCode);
  assert.equal(afterPlayerDisconnect?.lastActivityAtMs, 1_200);
  assert.equal(afterPlayerDisconnect?.activeConnectionCount, 1);
  assert.equal(afterPlayerDisconnect?.lastEmptyAtMs, null);

  now = 1_300;
  const hostDisconnected = roomStore.disconnectPlayer(created.hostPlayerId, created.roomCode);
  assert.equal(hostDisconnected.changedConnectionState, true);
  assert.equal(hostDisconnected.autoFoldApplied, false);
  const afterHostDisconnect = roomStore.getRoom(created.roomCode);
  assert.equal(afterHostDisconnect?.lastActivityAtMs, 1_300);
  assert.equal(afterHostDisconnect?.activeConnectionCount, 0);
  assert.equal(afterHostDisconnect?.lastEmptyAtMs, 1_300);
});

test("cleanupIdleRooms removes abandoned empty rooms after timeout and permits code reuse only after deletion", () => {
  let now = 2_000;
  const roomStore = createRoomStore({
    nextRoomCode: (() => {
      const codes = ["111111", "111111", "222222", "111111"];
      let index = 0;
      return () => {
        const code = codes[index] ?? "333333";
        index += 1;
        return code;
      };
    })(),
    nextHostPlayerId: (() => {
      let hostIndex = 1;
      return () => `host-${hostIndex++}`;
    })(),
    nowMs: () => now
  });

  const firstRoom = roomStore.createRoom("Host-A");
  now = 2_010;
  const firstDisconnect = roomStore.disconnectPlayer(firstRoom.hostPlayerId, firstRoom.roomCode);
  assert.equal(firstDisconnect.changedConnectionState, true);
  assert.equal(roomStore.hasRoom("111111"), true);

  now = 2_100;
  const secondRoom = roomStore.createRoom("Host-B");
  assert.equal(secondRoom.roomCode, "222222");

  now = 2_200;
  assert.deepEqual(roomStore.cleanupIdleRooms(500), []);
  assert.equal(roomStore.hasRoom("111111"), true);

  now = 2_600;
  const deletedRoomCodes = roomStore.cleanupIdleRooms(500);
  assert.deepEqual(deletedRoomCodes, ["111111"]);
  assert.equal(roomStore.hasRoom("111111"), false);
  assert.equal(roomStore.hasRoom(secondRoom.roomCode), true);

  const thirdRoom = roomStore.createRoom("Host-C");
  assert.equal(thirdRoom.roomCode, "111111");
});
