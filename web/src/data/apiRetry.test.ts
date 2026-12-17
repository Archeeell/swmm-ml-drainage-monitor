import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DataSourceError,
  beginApiRequest,
  calculateBackoffDelayMs,
  createAbortError,
  createApiWarmTracker,
  createInitialApiWarmTrackerState,
  deriveApiWarmState,
  executeApiWithRetry,
  finishApiRequest,
  getNextWakingTransitionDelayMs,
  isAbortError,
  isRetryableApiError,
  isRetryableHttpStatus,
  isServerReachableError,
} from "@/data";

describe("apiRetry backoff calculation", () => {
  it("grows exponentially and caps at maxDelayMs when jitter is neutral", () => {
    const opts = {
      baseDelayMs: 1000,
      maxDelayMs: 8000,
      jitterRatio: 0.25,
      random: () => 0.5,
    };

    expect(calculateBackoffDelayMs(1, opts)).toBe(1000);
    expect(calculateBackoffDelayMs(2, opts)).toBe(2000);
    expect(calculateBackoffDelayMs(3, opts)).toBe(4000);
    expect(calculateBackoffDelayMs(4, opts)).toBe(8000);
    expect(calculateBackoffDelayMs(5, opts)).toBe(8000);
  });

  it("applies bounded jitter within [0, maxDelayMs]", () => {
    const minOpts = {
      baseDelayMs: 1000,
      maxDelayMs: 8000,
      jitterRatio: 0.25,
      random: () => 0,
    };
    const maxOpts = {
      baseDelayMs: 1000,
      maxDelayMs: 8000,
      jitterRatio: 0.25,
      random: () => 1,
    };

    expect(calculateBackoffDelayMs(1, minOpts)).toBe(750);
    expect(calculateBackoffDelayMs(1, maxOpts)).toBe(1250);
    expect(calculateBackoffDelayMs(2, minOpts)).toBe(1500);
    expect(calculateBackoffDelayMs(2, maxOpts)).toBe(2500);
    expect(calculateBackoffDelayMs(4, minOpts)).toBe(6000);
    expect(calculateBackoffDelayMs(4, maxOpts)).toBe(8000);
  });

  it("clamps attempts below 1 to attempt 1", () => {
    const opts = {
      baseDelayMs: 500,
      maxDelayMs: 4000,
      jitterRatio: 0,
    };
    expect(calculateBackoffDelayMs(0, opts)).toBe(500);
    expect(calculateBackoffDelayMs(-3, opts)).toBe(500);
  });
});

describe("apiRetry status code and error retry decisions", () => {
  it("retries ONLY 502, 503, and 504 HTTP statuses", () => {
    expect(isRetryableHttpStatus(502)).toBe(true);
    expect(isRetryableHttpStatus(503)).toBe(true);
    expect(isRetryableHttpStatus(504)).toBe(true);

    for (const status of [200, 400, 401, 403, 404, 409, 422, 429, 500, 501]) {
      expect(isRetryableHttpStatus(status)).toBe(false);
    }
  });

  it("retries network errors, timeouts, and 502/503/504 DataSourceErrors", () => {
    expect(
      isRetryableApiError(new DataSourceError("network_error", "offline")),
    ).toBe(true);
    expect(
      isRetryableApiError(
        new DataSourceError("internal_error", "Bad gateway", undefined, 502),
      ),
    ).toBe(true);
    expect(
      isRetryableApiError(
        new DataSourceError("internal_error", "Unavailable", undefined, 503),
      ),
    ).toBe(true);
    expect(
      isRetryableApiError(
        new DataSourceError("internal_error", "Gateway timeout", undefined, 504),
      ),
    ).toBe(true);
    expect(isRetryableApiError(new TypeError("Failed to fetch"))).toBe(true);
    expect(
      isRetryableApiError(new DOMException("Timed out", "TimeoutError")),
    ).toBe(true);
  });

  it("never retries 4xx answers, 500, parse/config errors, or aborts", () => {
    expect(
      isRetryableApiError(
        new DataSourceError("unauthorized", "Bad code", undefined, 401),
      ),
    ).toBe(false);
    expect(
      isRetryableApiError(
        new DataSourceError("point_limit_reached", "Cap", undefined, 409),
      ),
    ).toBe(false);
    expect(
      isRetryableApiError(
        new DataSourceError("validation_error", "Invalid", undefined, 422),
      ),
    ).toBe(false);
    expect(
      isRetryableApiError(
        new DataSourceError("rate_limited", "Slow down", undefined, 429),
      ),
    ).toBe(false);
    expect(
      isRetryableApiError(
        new DataSourceError("internal_error", "Bug", undefined, 500),
      ),
    ).toBe(false);
    expect(
      isRetryableApiError(new DataSourceError("parse_error", "Invalid JSON")),
    ).toBe(false);
    expect(
      isRetryableApiError(new DataSourceError("config_error", "Missing env")),
    ).toBe(false);
    expect(isRetryableApiError(createAbortError())).toBe(false);
  });

  it("identifies 4xx responses as proof the server is reachable", () => {
    expect(
      isServerReachableError(
        new DataSourceError("unauthorized", "Wrong code", undefined, 401),
      ),
    ).toBe(true);
    expect(
      isServerReachableError(
        new DataSourceError("rate_limited", "Too many", undefined, 429),
      ),
    ).toBe(true);
    expect(
      isServerReachableError(
        new DataSourceError("internal_error", "Waking", undefined, 503),
      ),
    ).toBe(false);
    expect(
      isServerReachableError(new DataSourceError("network_error", "Offline")),
    ).toBe(false);
  });
});

describe("apiRetry pure warm state derivation", () => {
  it("derives idle -> waking (~3s) -> ready / failed cleanly", () => {
    let state = createInitialApiWarmTrackerState();
    expect(deriveApiWarmState(state, 0)).toBe("idle");
    expect(getNextWakingTransitionDelayMs(state, 0)).toBeNull();

    state = beginApiRequest(state, 1, 1000);
    expect(deriveApiWarmState(state, 1000)).toBe("idle");
    expect(deriveApiWarmState(state, 3999)).toBe("idle");
    expect(getNextWakingTransitionDelayMs(state, 2500)).toBe(1500);

    expect(deriveApiWarmState(state, 4000)).toBe("waking");
    expect(deriveApiWarmState(state, 9000)).toBe("waking");
    expect(getNextWakingTransitionDelayMs(state, 4000)).toBeNull();

    state = finishApiRequest(state, 1, "ready");
    expect(deriveApiWarmState(state, 9500)).toBe("ready");

    // Subsequent fast request stays "ready" until >= 3s threshold
    state = beginApiRequest(state, 2, 10_000);
    expect(deriveApiWarmState(state, 11_000)).toBe("ready");
    expect(deriveApiWarmState(state, 13_000)).toBe("waking");

    state = finishApiRequest(state, 2, "failed");
    expect(deriveApiWarmState(state, 14_000)).toBe("failed");

    // Manual retry clears "failed" to "idle" while < 3s, then becomes "waking"
    state = beginApiRequest(state, 3, 15_000);
    expect(deriveApiWarmState(state, 15_500)).toBe("idle");
    expect(deriveApiWarmState(state, 18_000)).toBe("waking");
  });

  it("uses the earliest active request for waking and ignores aborted requests", () => {
    let state = createInitialApiWarmTrackerState();
    state = beginApiRequest(state, 1, 1000);
    state = beginApiRequest(state, 2, 3500);

    expect(deriveApiWarmState(state, 4000)).toBe("waking");

    // Aborting request 1 leaves request 2 (only 500ms old)
    state = finishApiRequest(state, 1, "aborted");
    expect(deriveApiWarmState(state, 4000)).toBe("idle");

    // Aborting request 2 keeps prior lastOutcome (null -> idle)
    state = finishApiRequest(state, 2, "aborted");
    expect(deriveApiWarmState(state, 4500)).toBe("idle");
  });
});

describe("executeApiWithRetry and createApiWarmTracker", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("transitions tracker to waking at 3s and clears to ready on completion", async () => {
    vi.useFakeTimers();
    const tracker = createApiWarmTracker({ wakingThresholdMs: 3000 });
    const observed: string[] = [];
    tracker.subscribe(() => {
      observed.push(tracker.getSnapshot());
    });

    const promise = executeApiWithRetry(
      async ({ signal }) => {
        await new Promise<void>((resolve, reject) => {
          const id = setTimeout(resolve, 4500);
          signal.addEventListener("abort", () => {
            clearTimeout(id);
            reject(createAbortError());
          });
        });
        return "ok";
      },
      { tracker, timeoutMs: 10_000 },
    );

    expect(tracker.getSnapshot()).toBe("idle");

    await vi.advanceTimersByTimeAsync(2999);
    expect(tracker.getSnapshot()).toBe("idle");

    await vi.advanceTimersByTimeAsync(1);
    expect(tracker.getSnapshot()).toBe("waking");

    await vi.advanceTimersByTimeAsync(1500);
    await expect(promise).resolves.toBe("ok");
    expect(tracker.getSnapshot()).toBe("ready");
    expect(observed).toEqual(["waking", "ready"]);
  });

  it("retries 503 responses and transitions to failed when retries are exhausted", async () => {
    const tracker = createApiWarmTracker({ wakingThresholdMs: 3000 });
    const sleeps: number[] = [];
    const operation = vi.fn(() =>
      Promise.reject(
        new DataSourceError("internal_error", "Booting", undefined, 503),
      ),
    );

    await expect(
      executeApiWithRetry(operation, {
        maxAttempts: 3,
        baseDelayMs: 100,
        maxDelayMs: 400,
        jitterRatio: 0,
        tracker,
        sleep: (ms) => {
          sleeps.push(ms);
          return Promise.resolve();
        },
      }),
    ).rejects.toMatchObject({ status: 503 });

    expect(operation).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([100, 200]);
    expect(tracker.getSnapshot()).toBe("failed");
  });

  it("does not retry 4xx responses and keeps tracker ready", async () => {
    const tracker = createApiWarmTracker();
    const operation = vi.fn(() =>
      Promise.reject(
        new DataSourceError("unauthorized", "Bad passcode", undefined, 401),
      ),
    );

    await expect(
      executeApiWithRetry(operation, {
        maxAttempts: 4,
        tracker,
        sleep: () => Promise.resolve(),
      }),
    ).rejects.toMatchObject({ code: "unauthorized", status: 401 });

    expect(operation).toHaveBeenCalledTimes(1);
    expect(tracker.getSnapshot()).toBe("ready");
  });

  it("retries per-attempt timeouts until succeeding", async () => {
    vi.useFakeTimers();
    const tracker = createApiWarmTracker();
    let calls = 0;

    const promise = executeApiWithRetry(
      async ({ signal }) => {
        calls += 1;
        if (calls === 1) {
          await new Promise<void>((_resolve, reject) => {
            signal.addEventListener("abort", () => {
              reject(createAbortError());
            });
          });
        }
        return "recovered";
      },
      {
        maxAttempts: 3,
        timeoutMs: 500,
        baseDelayMs: 100,
        jitterRatio: 0,
        tracker,
      },
    );

    await vi.advanceTimersByTimeAsync(500);
    await vi.advanceTimersByTimeAsync(100);

    await expect(promise).resolves.toBe("recovered");
    expect(calls).toBe(2);
    expect(tracker.getSnapshot()).toBe("ready");
  });

  it("cancels in-flight attempt or backoff sleep when external signal aborts", async () => {
    vi.useFakeTimers();
    const tracker = createApiWarmTracker();
    const controller = new AbortController();
    let calls = 0;

    const promise = executeApiWithRetry(
      () => {
        calls += 1;
        return Promise.reject(
          new DataSourceError("internal_error", "Booting", undefined, 503),
        );
      },
      {
        maxAttempts: 4,
        baseDelayMs: 1000,
        jitterRatio: 0,
        signal: controller.signal,
        tracker,
      },
    );

    await Promise.resolve();
    controller.abort();

    await expect(promise).rejects.toSatisfy((err: unknown) =>
      isAbortError(err),
    );
    expect(calls).toBe(1);
    expect(tracker.getSnapshot()).toBe("idle");
  });
});
