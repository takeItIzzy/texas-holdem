import assert from "node:assert/strict";
import test from "node:test";

import {
  RoomCreationError,
  RoomHostControlError,
  RoomJoinError,
  RoomLeaveError,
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

test("room store rejects empty and overlong display names", () => {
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
});

test("join rejects malformed and unknown room keys with explicit errors", () => {
  const roomStore = createRoomStore({
    nextRoomCode: () => "111111",
    nextHostPlayerId: () => "host-1",
    nextPlayerId: () => "player-1"
  });

  roomStore.createRoom("Host");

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
  assert.equal(started.playerCount, 2);
  assert.equal(started.startedByDisplayName, "Host");

  assert.throws(() => roomStore.joinRoom("Late", created.roomCode), (error: unknown) => {
    assert.ok(error instanceof RoomJoinError);
    assert.equal(error.code, "ROOM_NOT_JOINABLE");
    return true;
  });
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
