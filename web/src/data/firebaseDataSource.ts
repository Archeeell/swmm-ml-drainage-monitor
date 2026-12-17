import { getApps, initializeApp } from "firebase/app";
import {
  collection,
  doc,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  where,
  type Firestore,
} from "firebase/firestore";
import {
  DataSourceError,
  type ApiRequestOptions,
  type DataSource,
} from "@/data/DataSource";
import {
  defaultApiWarmTracker,
  executeApiWithRetry,
  isAbortError,
  registerDataSourceWarmTracker,
  type ApiRetryOptions,
  type ApiWarmTracker,
} from "@/data/apiRetry";
import {
  readApiBaseUrl,
  readFirebaseConfig,
  type FirebaseWebConfig,
} from "@/data/firebaseConfig";
import {
  mapPointDocument,
  mapReadingDocument,
  mapSystemMeta,
} from "@/data/firestoreMapping";
import {
  ApiErrorResponseSchema,
  ApiMetaSchema,
  CreatePointInputSchema,
  CreatePointResponseSchema,
  HistoryRangeSchema,
  WhatIfPredictRequestSchema,
  WhatIfPredictResponseSchema,
  type ApiMeta,
  type CreatePointInput,
  type CreatePointResponse,
  type HistoryRange,
  type MonitoringPoint,
  type Reading,
  type SystemMeta,
  type WhatIfPredictResponse,
} from "@/data/schemas";
import type { ZodType } from "zod";

const POINTS_COLLECTION = "points";
const READINGS_COLLECTION = "readings";
const META_COLLECTION = "meta";
const SYSTEM_DOC = "system";
const MAX_READINGS = 1000;

export interface FirebaseDataSourceOptions {
  /** Provide a config explicitly (tests); `undefined` reads Vite env. */
  config?: FirebaseWebConfig | null;
  /** FastAPI base URL, e.g. `http://localhost:8000/api/v1`. */
  apiBaseUrl?: string;
  /** Override API retry policy (primarily for tests). */
  apiRetry?: Omit<ApiRetryOptions, "signal" | "tracker">;
  /** Override the shared cold-start state tracker (primarily for tests). */
  apiWarmTracker?: ApiWarmTracker;
  now?: () => Date;
}

type ErrorListener = (error: Error) => void;

function configError(): DataSourceError {
  return new DataSourceError(
    "config_error",
    "Firebase is not configured. Set the VITE_FIREBASE_* values in web/.env.local, or use VITE_DATA_SOURCE=mock.",
  );
}

function asDataSourceError(error: unknown): DataSourceError {
  if (error instanceof DataSourceError) {
    return error;
  }
  if (typeof error === "object" && error !== null) {
    const candidate = error as { code?: unknown; message?: unknown };
    const message =
      typeof candidate.message === "string" && candidate.message.length > 0
        ? candidate.message
        : "Firestore request failed";
    const code = candidate.code;
    if (
      code === "unavailable" ||
      code === "deadline-exceeded" ||
      code === "cancelled"
    ) {
      return new DataSourceError("network_error", message);
    }
    if (typeof code === "string" && code.length > 0) {
      return new DataSourceError("internal_error", `${code}: ${message}`);
    }
    return new DataSourceError("internal_error", message);
  }
  return new DataSourceError("network_error", "Unexpected data source error");
}

function parseResponse<T>(
  schema: ZodType<T>,
  value: unknown,
  context: string,
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join("."));
    const suffix = fields.length > 0 ? ` (${fields.join(", ")})` : "";
    throw new DataSourceError(
      "parse_error",
      `Invalid ${context} response from the API${suffix}`,
    );
  }
  return parsed.data;
}

async function fetchJsonOnce(
  url: string,
  init: RequestInit | undefined,
  signal: AbortSignal,
): Promise<unknown> {
  const headers = new Headers(init?.headers);
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
      signal,
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    const timedOut =
      typeof error === "object" &&
      error !== null &&
      (error as { name?: unknown }).name === "TimeoutError";
    throw new DataSourceError(
      "network_error",
      timedOut ? `API request timed out: ${url}` : `API request failed: ${url}`,
    );
  }

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const parsed = ApiErrorResponseSchema.safeParse(body);
    if (parsed.success) {
      throw new DataSourceError(
        parsed.data.error.code,
        parsed.data.error.message,
        parsed.data.error.fields,
        response.status,
      );
    }
    throw new DataSourceError(
      "internal_error",
      `API request failed with status ${String(response.status)}`,
      undefined,
      response.status,
    );
  }

  return response.json();
}

function guardSubscription(
  setup: () => () => void,
  onError?: ErrorListener,
): () => void {
  try {
    return setup();
  } catch (error) {
    const failure = asDataSourceError(error);
    queueMicrotask(() => {
      onError?.(failure);
    });
    return () => {
      // Nothing was subscribed.
    };
  }
}

/**
 * Firestore-backed data source for the deployed app.
 *
 * - Live points and system meta arrive through `onSnapshot`.
 * - History comes from the `readings` subcollection.
 * - What-if, point creation, and API metadata go to the FastAPI backend.
 *
 * Every document crosses a zod boundary; a malformed document is reported as an
 * error instead of being rendered.
 */
export function createFirebaseDataSource(
  options: FirebaseDataSourceOptions = {},
): DataSource {
  const config =
    options.config === undefined ? readFirebaseConfig() : options.config;
  const apiBaseUrl = readApiBaseUrl(
    options.apiBaseUrl ?? import.meta.env.VITE_API_BASE_URL,
  );
  const now = options.now ?? (() => new Date());
  const tracker = options.apiWarmTracker ?? defaultApiWarmTracker;
  const apiRetry = options.apiRetry;

  function requestJson(
    path: string,
    init?: RequestInit,
    requestOptions?: ApiRequestOptions,
  ): Promise<unknown> {
    const url = `${apiBaseUrl}${path}`;
    return executeApiWithRetry(
      ({ signal }) => fetchJsonOnce(url, init, signal),
      {
        ...apiRetry,
        tracker,
        signal: requestOptions?.signal,
      },
    );
  }

  let database: Firestore | null = null;
  let configurationFailure: DataSourceError | null = null;

  function getDb(): Firestore {
    if (configurationFailure) {
      throw configurationFailure;
    }
    if (database) {
      return database;
    }
    if (!config) {
      configurationFailure = configError();
      throw configurationFailure;
    }
    const app = getApps().at(0) ?? initializeApp(config);
    database = getFirestore(app);
    return database;
  }

  function subscribe<T>(
    setup: (db: Firestore, emit: (value: T) => void) => () => void,
    onData: (value: T) => void,
    onError?: ErrorListener,
  ): () => void {
    return guardSubscription(() => setup(getDb(), onData), onError);
  }

  const dataSource: DataSource = {
    kind: "firebase",

    subscribePoints(onData, onError) {
      return subscribe<MonitoringPoint[]>(
        (db, emit) =>
          onSnapshot(
            collection(db, POINTS_COLLECTION),
            (snapshot) => {
              try {
                const points = snapshot.docs
                  .map((document) =>
                    mapPointDocument(document.id, document.data()),
                  )
                  .filter((point) => point.is_active);
                emit(points);
              } catch (error) {
                onError?.(asDataSourceError(error));
              }
            },
            (error) => {
              onError?.(asDataSourceError(error));
            },
          ),
        onData,
        onError,
      );
    },

    subscribeSystemMeta(onData, onError) {
      return subscribe<SystemMeta | null>(
        (db, emit) =>
          onSnapshot(
            doc(db, META_COLLECTION, SYSTEM_DOC),
            (snapshot) => {
              if (!snapshot.exists()) {
                emit(null);
                return;
              }
              try {
                emit(mapSystemMeta(snapshot.data()));
              } catch (error) {
                onError?.(asDataSourceError(error));
              }
            },
            (error) => {
              onError?.(asDataSourceError(error));
            },
          ),
        onData,
        onError,
      );
    },

    async getReadings(pointId: string, range: HistoryRange): Promise<Reading[]> {
      if (pointId.trim().length === 0) {
        throw new DataSourceError("validation_error", "pointId is required");
      }
      const parsedRange = HistoryRangeSchema.safeParse(range);
      if (!parsedRange.success) {
        throw new DataSourceError("validation_error", "Invalid history range");
      }

      const hours = parsedRange.data === "24h" ? 24 : 24 * 7;
      const cutoff = new Date(now().getTime() - hours * 60 * 60 * 1000);
      const readingsQuery = query(
        collection(
          getDb(),
          POINTS_COLLECTION,
          pointId,
          READINGS_COLLECTION,
        ),
        where("t", ">=", Timestamp.fromDate(cutoff)),
        orderBy("t", "desc"),
        limit(MAX_READINGS),
      );
      const snapshot = await getDocs(readingsQuery);

      return snapshot.docs.map((document) =>
        mapReadingDocument(document.id, document.data()),
      );
    },

    async getApiMeta(options?: ApiRequestOptions): Promise<ApiMeta> {
      const body = await requestJson("/meta", undefined, options);
      return parseResponse(ApiMetaSchema, body, "meta");
    },

    async predictWhatIf(
      rainfallIntensity: number,
      pointIds?: string[],
      options?: ApiRequestOptions,
    ): Promise<WhatIfPredictResponse> {
      const parsed = WhatIfPredictRequestSchema.safeParse({
        rainfall_intensity: rainfallIntensity,
        ...(pointIds !== undefined ? { point_ids: pointIds } : {}),
      });
      if (!parsed.success) {
        throw new DataSourceError(
          "validation_error",
          "Invalid what-if request",
          { rainfall_intensity: "validation_error" },
          422,
        );
      }

      const body = await requestJson(
        "/predict",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsed.data),
        },
        options,
      );
      return parseResponse(WhatIfPredictResponseSchema, body, "what-if");
    },

    async createPoint(
      input: CreatePointInput,
      passcode: string,
      options?: ApiRequestOptions,
    ): Promise<CreatePointResponse> {
      const parsed = CreatePointInputSchema.safeParse(input);
      if (!parsed.success) {
        const fields: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const path = issue.path.join(".");
          if (path) {
            fields[path] = "validation_error";
          }
        }
        throw new DataSourceError(
          "validation_error",
          "Invalid point input",
          fields,
          422,
        );
      }
      if (passcode.trim().length === 0) {
        throw new DataSourceError(
          "unauthorized",
          "Admin passcode is required",
          undefined,
          401,
        );
      }

      const body = await requestJson(
        "/points",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Admin-Passcode": passcode,
          },
          body: JSON.stringify(parsed.data),
        },
        options,
      );
      return parseResponse(CreatePointResponseSchema, body, "created point");
    },
  };

  registerDataSourceWarmTracker(dataSource, tracker);
  return dataSource;
}

export const firebaseDataSource: DataSource = createFirebaseDataSource();
