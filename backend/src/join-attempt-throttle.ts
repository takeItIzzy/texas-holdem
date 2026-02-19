interface JoinAttemptState {
  attemptCount: number;
  windowStartedAtMs: number;
  blockedUntilMs: number;
}

export interface JoinAttemptThrottleOptions {
  maxInvalidAttempts: number;
  windowMs: number;
  blockMs: number;
  nowMs?: () => number;
}

export interface JoinAttemptDecision {
  allowed: boolean;
  retryAfterMs: number;
}

const ALLOW_RESULT: JoinAttemptDecision = {
  allowed: true,
  retryAfterMs: 0
};

function normalizeClientKey(rawClientKey: string): string {
  const trimmed = rawClientKey.trim();
  if (trimmed.length > 0) {
    return trimmed;
  }

  return "unknown-client";
}

export class JoinAttemptThrottle {
  private readonly maxInvalidAttempts: number;
  private readonly windowMs: number;
  private readonly blockMs: number;
  private readonly nowMs: () => number;
  private readonly stateByClient = new Map<string, JoinAttemptState>();

  constructor(options: JoinAttemptThrottleOptions) {
    this.maxInvalidAttempts = Number.isFinite(options.maxInvalidAttempts)
      ? Math.floor(options.maxInvalidAttempts)
      : 0;
    this.windowMs = Number.isFinite(options.windowMs) ? Math.floor(options.windowMs) : 0;
    this.blockMs = Number.isFinite(options.blockMs) ? Math.floor(options.blockMs) : 0;
    this.nowMs = options.nowMs ?? Date.now;
  }

  check(rawClientKey: string): JoinAttemptDecision {
    if (!this.isEnabled()) {
      return ALLOW_RESULT;
    }

    const now = this.nowMs();
    const clientKey = normalizeClientKey(rawClientKey);
    const state = this.stateByClient.get(clientKey);
    if (!state) {
      return ALLOW_RESULT;
    }

    if (state.blockedUntilMs > now) {
      return {
        allowed: false,
        retryAfterMs: state.blockedUntilMs - now
      };
    }

    if (state.blockedUntilMs > 0 && state.blockedUntilMs <= now) {
      state.blockedUntilMs = 0;
      state.attemptCount = 0;
      state.windowStartedAtMs = now;
      this.stateByClient.set(clientKey, state);
      return ALLOW_RESULT;
    }

    if (state.attemptCount === 0 && now - state.windowStartedAtMs >= this.windowMs) {
      this.stateByClient.delete(clientKey);
    }

    return ALLOW_RESULT;
  }

  recordInvalid(rawClientKey: string): JoinAttemptDecision {
    if (!this.isEnabled()) {
      return ALLOW_RESULT;
    }

    const existingDecision = this.check(rawClientKey);
    if (!existingDecision.allowed) {
      return existingDecision;
    }

    const now = this.nowMs();
    const clientKey = normalizeClientKey(rawClientKey);
    const existingState = this.stateByClient.get(clientKey);
    const shouldResetWindow =
      !existingState || now - existingState.windowStartedAtMs >= this.windowMs;

    let state: JoinAttemptState;
    if (shouldResetWindow || !existingState) {
      state = {
        attemptCount: 0,
        windowStartedAtMs: now,
        blockedUntilMs: 0
      };
    } else {
      state = existingState;
    }

    state.attemptCount += 1;

    if (state.attemptCount >= this.maxInvalidAttempts) {
      state.attemptCount = 0;
      state.windowStartedAtMs = now;
      state.blockedUntilMs = now + this.blockMs;
      this.stateByClient.set(clientKey, state);
      return {
        allowed: false,
        retryAfterMs: this.blockMs
      };
    }

    this.stateByClient.set(clientKey, state);
    return ALLOW_RESULT;
  }

  recordSuccess(rawClientKey: string): void {
    if (!this.isEnabled()) {
      return;
    }

    const clientKey = normalizeClientKey(rawClientKey);
    this.stateByClient.delete(clientKey);
  }

  private isEnabled(): boolean {
    return this.maxInvalidAttempts > 0 && this.windowMs > 0 && this.blockMs > 0;
  }
}
