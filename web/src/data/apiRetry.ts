import { DataSourceError, type DataSource } from "@/data/DataSource";

export const DEFAULT_API_TIMEOUT_MS = 15_000;
export const DEFAULT_API_MAX_ATTEMPTS = 4;
export const DEFAULT_API_BASE_DELAY_MS = 1_000;
export const DEFAULT_API_MAX_DELAY_MS = 8_000;
export const DEFAULT_API_JITTER_RATIO = 0.25;
export const DEFAULT_WAKING_THRESHOLD_MS = 3_000;

export const RETRYABLE_HTTP_STATUSES: ReadonlySet<number> = new Set([
  502, 503, 504,
]);

export type ApiWarmState = "idle" | "waking" | "ready" | "failed";

export interface BackoffOptions {
  baseDelayMs?: number;
  maxDelayMs?: number;
  jitterRatio?: number;
  random?: () => number;
}

export interface ApiWarmTrackerState {
  /** Active (non-aborted) API request IDs mapped to start timestamp in ms. */
  readonly activeRequests: ReadonlyMap<number, number>;
  /** Outcome of the last completed non-aborted API request. */
  readonly lastOutcome: "ready" | "failed" | null;
}

export type ApiRequestOutcome = "ready" | "failed" | "aborted";

export interface ApiWarmTracker {
  getSnapshot(): ApiWarmState;
  subscribe(listener: () => void): () => void;
  startRequest(nowMs?: number): number;
  endRequest(requestId: number, outcome: ApiRequestOutcome): void;
  reset(): void;
}

export interface ApiRetryOptions extends BackoffOptions {
  maxAttempts?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  tracker?: ApiWarmTracker;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
}

export function createAbortError(message = "Request aborted"): Error {
  if (typeof DOMException !== "undefined") {
    return new DOMException(message, "AbortError");
  }
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

export function isAbortError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  return (error as { name?: unknown }).name === "AbortError";
}

export function isRetryableHttpStatus(status: number): boolean {
  return RETRYABLE_HTTP_STATUSES.has(status);
}

/**
 * Retry ONLY on network errors, timeouts, and 502/503/504.
 * Never retry aborts, parse errors, 4xx answers, or other HTTP statuses.
 */
export function isRetryableApiError(error: unknown): boolean {
  if (isAbortError(error)) {
    return false;
  }
  if (error instanceof DataSourceError) {
    if (error.status !== undefined) {
      return isRetryableHttpStatus(error.status);
    }
    return error.code === "network_error";
  }
  if (typeof error === "object" && error !== null) {
    if ((error as { name?: unknown }).name === "TimeoutError") {
      return true;
    }
  }
  if (error instanceof TypeError) {
    return true;
  }
  return false;
}

/**
 * True when the server returned a 4xx HTTP response, proving the host is awake
 * (e.g. 401 unauthorized, 409 point limit, 422 validation, 429 rate limited).
 */
export function isServerReachableError(error: unknown): boolean {
  if (!(error instanceof DataSourceError) || error.status === undefined) {
    return false;
  }
  return error.status >= 400 && error.status < 500;
}

/**
 * Exponential backoff delay with symmetric jitter, clamped to [0, maxDelayMs].
 * `attempt` is 1-based (1 = delay after the first failed attempt).
 */
export function calculateBackoffDelayMs(
  attempt: number,
  options: BackoffOptions = {},
): number {
  const baseDelayMs = Math.max(
    0,
    options.baseDelayMs ?? DEFAULT_API_BASE_DELAY_MS,
  );
  const maxDelayMs = Math.max(
    baseDelayMs,
    options.maxDelayMs ?? DEFAULT_API_MAX_DELAY_MS,
  );
  const jitterRatio = Math.max(
    0,
    Math.min(1, options.jitterRatio ?? DEFAULT_API_JITTER_RATIO),
  );
  const random = options.random ?? Math.random;

  const safeAttempt = Math.max(1, Math.floor(attempt));
  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** (safeAttempt - 1));
  const jitterOffset = (random() * 2 - 1) * jitterRatio * exponential;
  const delay = Math.round(exponential + jitterOffset);
  return Math.max(0, Math.min(maxDelayMs, delay));
}

export function createInitialApiWarmTrackerState(): ApiWarmTrackerState {
  return {
    activeRequests: new Map(),
    lastOutcome: null,
  };
}

export function beginApiRequest(
  state: ApiWarmTrackerState,
  requestId: number,
  startedAtMs: number,
): ApiWarmTrackerState {
  const nextActive = new Map(state.activeRequests);
  nextActive.set(requestId, startedAtMs);
  return {
    ...state,
    activeRequests: nextActive,
  };
}

export function finishApiRequest(
  state: ApiWarmTrackerState,
  requestId: number,
  outcome: ApiRequestOutcome,
): ApiWarmTrackerState {
  const nextActive = new Map(state.activeRequests);
  nextActive.delete(requestId);
  return {
    activeRequests: nextActive,
    lastOutcome: outcome === "aborted" ? state.lastOutcome : outcome,
  };
}

function getOldestActiveStartMs(state: ApiWarmTrackerState): number | null {
  let oldest: number | null = null;
  for (const startedAt of state.activeRequests.values()) {
    if (oldest === null || startedAt < oldest) {
      oldest = startedAt;
    }
  }
  return oldest;
}

/**
 * Pure derivation of the UI cold-start state: idle | waking | ready | failed.
 *
 * - Transitions to `waking` once any active request has been pending/retrying
 *   for at least `wakingThresholdMs` (~3s).
 * - While a retry is still under the threshold after a previous `failed`,
 *   returns `idle` so the error banner clears immediately on manual retry.
 */
export function deriveApiWarmState(
  state: ApiWarmTrackerState,
  nowMs: number,
  wakingThresholdMs: number = DEFAULT_WAKING_THRESHOLD_MS,
): ApiWarmState {
  const oldestStart = getOldestActiveStartMs(state);
  if (oldestStart !== null) {
    if (nowMs - oldestStart >= wakingThresholdMs) {
      return "waking";
    }
    if (state.lastOutcome === "ready") {
      return "ready";
    }
    return "idle";
  }

  if (state.lastOutcome === "ready") {
    return "ready";
  }
  if (state.lastOutcome === "failed") {
    return "failed";
  }
  return "idle";
}

export function getNextWakingTransitionDelayMs(
  state: ApiWarmTrackerState,
  nowMs: number,
  wakingThresholdMs: number = DEFAULT_WAKING_THRESHOLD_MS,
): number | null {
  const oldestStart = getOldestActiveStartMs(state);
  if (oldestStart === null) {
    return null;
  }
  const remaining = wakingThresholdMs - (nowMs - oldestStart);
  if (remaining <= 0) {
    return null;
  }
  return remaining;
}

export function sleepWithSignal(
  ms: number,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }
  if (ms <= 0) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);

    const onAbort = () => {
      cleanup();
      reject(createAbortError());
    };

    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface ApiWarmTrackerOptions {
  wakingThresholdMs?: number;
  now?: () => number;
}

export function createApiWarmTracker(
  options: ApiWarmTrackerOptions = {},
): ApiWarmTracker {
  const wakingThresholdMs =
    options.wakingThresholdMs ?? DEFAULT_WAKING_THRESHOLD_MS;
  const now = options.now ?? (() => Date.now());

  let state = createInitialApiWarmTrackerState();
  let snapshot: ApiWarmState = "idle";
  let nextRequestId = 1;
  let wakingTimer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();

  function clearWakingTimer(): void {
    if (wakingTimer !== null) {
      clearTimeout(wakingTimer);
      wakingTimer = null;
    }
  }

  function notify(): void {
    for (const listener of listeners) {
      listener();
    }
  }

  function syncSnapshotAndTimer(currentNowMs: number): void {
    clearWakingTimer();

    const nextSnapshot = deriveApiWarmState(
      state,
      currentNowMs,
      wakingThresholdMs,
    );
    const delayMs = getNextWakingTransitionDelayMs(
      state,
      currentNowMs,
      wakingThresholdMs,
    );
    if (delayMs !== null) {
      wakingTimer = setTimeout(() => {
        wakingTimer = null;
        syncSnapshotAndTimer(now());
      }, delayMs);
    }

    if (nextSnapshot !== snapshot) {
      snapshot = nextSnapshot;
      notify();
    }
  }

  return {
    getSnapshot() {
      return snapshot;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    startRequest(nowMs = now()) {
      const requestId = nextRequestId++;
      state = beginApiRequest(state, requestId, nowMs);
      syncSnapshotAndTimer(nowMs);
      return requestId;
    },

    endRequest(requestId, outcome) {
      state = finishApiRequest(state, requestId, outcome);
      syncSnapshotAndTimer(now());
    },

    reset() {
      clearWakingTimer();
      state = createInitialApiWarmTrackerState();
      if (snapshot !== "idle") {
        snapshot = "idle";
        notify();
      }
    },
  };
}

export const defaultApiWarmTracker: ApiWarmTracker = createApiWarmTracker();

const trackerByDataSource = new WeakMap<DataSource, ApiWarmTracker>();

export function registerDataSourceWarmTracker(
  dataSource: DataSource,
  tracker: ApiWarmTracker,
): void {
  trackerByDataSource.set(dataSource, tracker);
}

export function getDataSourceWarmTracker(
  dataSource?: DataSource,
): ApiWarmTracker {
  if (!dataSource) {
    return defaultApiWarmTracker;
  }
  return trackerByDataSource.get(dataSource) ?? defaultApiWarmTracker;
}

function createAttemptSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): {
  signal: AbortSignal;
  didTimeout: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(createAbortError("API request timed out"));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason ?? createAbortError());
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}

/**
 * Shared wrapper for all FastAPI calls (GET /meta, POST /predict, POST /points).
 *
 * Adds per-attempt timeout, exponential backoff + jitter on retryable failures
 * (network errors, timeouts, 502/503/504), abort propagation, and warm-state tracking.
 */
export async function executeApiWithRetry<T>(
  operation: (context: { attempt: number; signal: AbortSignal }) => Promise<T>,
  options: ApiRetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(
    1,
    Math.floor(options.maxAttempts ?? DEFAULT_API_MAX_ATTEMPTS),
  );
  const timeoutMs = Math.max(1, options.timeoutMs ?? DEFAULT_API_TIMEOUT_MS);
  const sleep = options.sleep ?? sleepWithSignal;
  const now = options.now ?? (() => Date.now());
  const tracker = options.tracker;
  const externalSignal = options.signal;

  if (externalSignal?.aborted) {
    throw createAbortError();
  }

  const requestId = tracker?.startRequest(now());

  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (externalSignal?.aborted) {
        throw createAbortError();
      }

      const attemptControl = createAttemptSignal(timeoutMs, externalSignal);
      try {
        const result = await operation({
          attempt,
          signal: attemptControl.signal,
        });
        if (requestId !== undefined) {
          tracker?.endRequest(requestId, "ready");
        }
        return result;
      } catch (error: unknown) {
        const timedOut = attemptControl.didTimeout();
        attemptControl.cleanup();

        if (externalSignal?.aborted || (isAbortError(error) && !timedOut)) {
          throw isAbortError(error) ? error : createAbortError();
        }

        const normalizedError = timedOut
          ? new DataSourceError("network_error", "API request timed out")
          : error;

        if (attempt < maxAttempts && isRetryableApiError(normalizedError)) {
          const delayMs = calculateBackoffDelayMs(attempt, options);
          await sleep(delayMs, externalSignal);
          continue;
        }

        if (requestId !== undefined) {
          tracker?.endRequest(
            requestId,
            isServerReachableError(normalizedError) ? "ready" : "failed",
          );
        }
        throw normalizedError;
      } finally {
        attemptControl.cleanup();
      }
    }

    throw new DataSourceError("network_error", "API request retries exhausted");
  } catch (error: unknown) {
    if (requestId !== undefined && isAbortError(error)) {
      tracker?.endRequest(requestId, "aborted");
    }
    throw error;
  }
}
