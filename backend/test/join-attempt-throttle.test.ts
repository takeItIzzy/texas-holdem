import assert from "node:assert/strict";
import test from "node:test";

import { JoinAttemptThrottle } from "../src/join-attempt-throttle.ts";

test("join-attempt throttle blocks client after repeated invalid attempts", () => {
  let now = 1_000;
  const throttle = new JoinAttemptThrottle({
    maxInvalidAttempts: 3,
    windowMs: 1_000,
    blockMs: 5_000,
    nowMs: () => now
  });

  assert.equal(throttle.check("client-a").allowed, true);
  assert.equal(throttle.recordInvalid("client-a").allowed, true);

  now += 100;
  assert.equal(throttle.recordInvalid("client-a").allowed, true);

  now += 100;
  const blocked = throttle.recordInvalid("client-a");
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterMs, 5_000);

  const stillBlocked = throttle.check("client-a");
  assert.equal(stillBlocked.allowed, false);
  assert.equal(stillBlocked.retryAfterMs, 5_000);
});

test("join-attempt throttle unblocks after cooldown and clears state on success", () => {
  let now = 2_000;
  const throttle = new JoinAttemptThrottle({
    maxInvalidAttempts: 2,
    windowMs: 2_000,
    blockMs: 3_000,
    nowMs: () => now
  });

  assert.equal(throttle.recordInvalid("client-b").allowed, true);
  const blocked = throttle.recordInvalid("client-b");
  assert.equal(blocked.allowed, false);

  now += 2_999;
  assert.equal(throttle.check("client-b").allowed, false);

  now += 1;
  assert.equal(throttle.check("client-b").allowed, true);

  assert.equal(throttle.recordInvalid("client-b").allowed, true);
  throttle.recordSuccess("client-b");
  assert.equal(throttle.check("client-b").allowed, true);
});

test("join-attempt throttle resets count after window elapses", () => {
  let now = 5_000;
  const throttle = new JoinAttemptThrottle({
    maxInvalidAttempts: 3,
    windowMs: 1_000,
    blockMs: 4_000,
    nowMs: () => now
  });

  assert.equal(throttle.recordInvalid("client-c").allowed, true);

  now += 1_200;
  assert.equal(throttle.recordInvalid("client-c").allowed, true);
  assert.equal(throttle.recordInvalid("client-c").allowed, true);
  assert.equal(throttle.check("client-c").allowed, true);
});
