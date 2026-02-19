import assert from "node:assert/strict";
import test from "node:test";

import { RoomCreationError, createRoomStore } from "../src/room-store.ts";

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
