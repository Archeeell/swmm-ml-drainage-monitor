import type { DataSource } from "@/data/DataSource";
import { firebaseDataSource } from "@/data/firebaseDataSource";
import { mockDataSource } from "@/data/mockDataSource";

export {
  DataSourceError,
  type ApiRequestOptions,
  type DataSource,
  type DataSourceErrorCode,
} from "@/data/DataSource";
export {
  DEFAULT_API_BASE_DELAY_MS,
  DEFAULT_API_JITTER_RATIO,
  DEFAULT_API_MAX_ATTEMPTS,
  DEFAULT_API_MAX_DELAY_MS,
  DEFAULT_API_TIMEOUT_MS,
  DEFAULT_WAKING_THRESHOLD_MS,
  RETRYABLE_HTTP_STATUSES,
  beginApiRequest,
  calculateBackoffDelayMs,
  createAbortError,
  createApiWarmTracker,
  createInitialApiWarmTrackerState,
  defaultApiWarmTracker,
  deriveApiWarmState,
  executeApiWithRetry,
  finishApiRequest,
  getDataSourceWarmTracker,
  getNextWakingTransitionDelayMs,
  isAbortError,
  isRetryableApiError,
  isRetryableHttpStatus,
  isServerReachableError,
  registerDataSourceWarmTracker,
  sleepWithSignal,
  type ApiRequestOutcome,
  type ApiRetryOptions,
  type ApiWarmState,
  type ApiWarmTracker,
  type ApiWarmTrackerOptions,
  type ApiWarmTrackerState,
  type BackoffOptions,
} from "@/data/apiRetry";
export { useApiWarmState } from "@/data/useApiWarmState";
export * from "@/data/schemas";
export { createFirebaseDataSource } from "@/data/firebaseDataSource";
export {
  createMockDataSource,
  mockDataSource,
  readMockColdStartConfig,
  type MockColdStartConfig,
  type MockDataSourceOptions,
} from "@/data/mockDataSource";

export type DataSourceKind = "mock" | "firebase";

export function resolveDataSourceKind(raw?: string): DataSourceKind {
  const normalized = (raw ?? "mock").trim().toLowerCase();
  if (normalized === "firebase") {
    return "firebase";
  }
  return "mock";
}

export function getDataSource(
  kind: DataSourceKind = resolveDataSourceKind(
    import.meta.env.VITE_DATA_SOURCE,
  ),
): DataSource {
  if (kind === "firebase") {
    return firebaseDataSource;
  }
  return mockDataSource;
}
