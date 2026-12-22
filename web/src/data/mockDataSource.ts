import {
  DataSourceError,
  type ApiRequestOptions,
  type DataSource,
} from "@/data/DataSource";
import {
  defaultApiWarmTracker,
  executeApiWithRetry,
  registerDataSourceWarmTracker,
  sleepWithSignal,
  type ApiRetryOptions,
  type ApiWarmTracker,
} from "@/data/apiRetry";
import {
  ApiMetaSchema,
  BALI_BOUNDS,
  CreatePointInputSchema,
  CreatePointResponseSchema,
  HistoryRangeSchema,
  MonitoringPointSchema,
  PARAMS_SCHEMA_VERSION,
  RAINFALL_RANGE,
  ReadingSchema,
  SystemMetaSchema,
  WhatIfPredictRequestSchema,
  WhatIfPredictResponseSchema,
  isWithinBounds,
  type ApiMeta,
  type CreatePointInput,
  type CreatePointResponse,
  type HistoryRange,
  type ModelInfo,
  type MonitoringPoint,
  type Reading,
  type StaticParams,
  type StatusCode,
  type SystemMeta,
  type WhatIfPredictResponse,
} from "@/data/schemas";

const MOCK_MODEL_INFO: ModelInfo = {
  kind: "stub",
  version: "stub-0",
  is_stub: true,
};

const MOCK_THRESHOLDS = {
  metric: "full_ratio",
  unit: "ratio",
  warning_from: 0.7,
  flood_from: 1.0,
  provisional: false,
} as const;

const MOCK_MAX_POINTS = 20;

/**
 * Deterministic placeholder calculation mirroring backend/core/predictor.py StubPredictor.
 * Used ONLY inside mockDataSource for offline development; never presented as real ML results.
 */
function stubPredictOverflowRate(
  params: StaticParams,
  rainfallIntensity: number,
): number {
  if (rainfallIntensity <= 0) {
    return 0;
  }

  const catchmentArea = params.catchment_area ?? 2.0;
  const imperviousness = params.imperviousness ?? 65.0;
  const channelWidth = params.channel_width ?? 0.8;
  const channelDepth = params.channel_depth ?? 0.8;
  const landSlope = params.land_slope ?? 1.0;
  const channelRoughness = params.channel_roughness ?? 0.025;

  const runoff =
    (rainfallIntensity / 3600) *
    (catchmentArea * 10) *
    Math.max(0.05, imperviousness / 100);
  const capacityProxy =
    (0.05 * (channelWidth * channelDepth) * Math.sqrt(Math.max(landSlope, 0.05) / 100)) /
    Math.max(channelRoughness, 0.01);

  const overflow = Math.max(0, runoff - capacityProxy);
  return Math.round(overflow * 1_000_000) / 1_000_000;
}

function stubOverflowToStatus(rate: number): StatusCode {
  // Mock proxy only; backend uses Civil full_ratio rule (<0.7 / 0.7-1.0 / >1.0).
  if (rate < 0.001) {
    return "safe";
  }
  if (rate < 0.05) {
    return "warning";
  }
  return "flood";
}

interface SeedPointTemplate {
  id: string;
  name: string;
  lat: number;
  lng: number;
  params: StaticParams;
  createdOffsetHours: number;
  latestRainfall: number | null;
  latestOffsetMinutes: number;
}

const DUMMY_DENPASAR_TEMPLATES: readonly SeedPointTemplate[] = [
  {
    id: "demo-denpasar-01",
    name: "[Demo] Jl. Imam Bonjol - Tukad Badung",
    lat: -8.6705,
    lng: 115.1972,
    params: {
      land_slope: 1.4,
      catchment_area: 2.2,
      channel_width: 1.2,
      channel_roughness: 0.025,
      channel_depth: 1.1,
      imperviousness: 68,
    },
    createdOffsetHours: 168,
    latestRainfall: 14.0,
    latestOffsetMinutes: 25,
  },
  {
    id: "demo-denpasar-02",
    name: "[Demo] Jl. Teuku Umar - Simpang Enam",
    lat: -8.6762,
    lng: 115.2055,
    params: {
      land_slope: 0.7,
      catchment_area: 4.8,
      channel_width: 0.75,
      channel_roughness: 0.025,
      channel_depth: 0.85,
      imperviousness: 82,
    },
    createdOffsetHours: 168,
    latestRainfall: 12.0,
    latestOffsetMinutes: 20,
  },
  {
    id: "demo-denpasar-03",
    name: "[Demo] Jl. Gajah Mada - Pasar Badung",
    lat: -8.6562,
    lng: 115.2134,
    params: {
      land_slope: 0.4,
      catchment_area: 7.5,
      channel_width: 0.65,
      channel_roughness: 0.025,
      channel_depth: 0.75,
      imperviousness: 90,
    },
    createdOffsetHours: 168,
    latestRainfall: 48.0,
    latestOffsetMinutes: 15,
  },
  {
    id: "demo-denpasar-04",
    name: "[Demo] Jl. Hayam Wuruk - Renon",
    lat: -8.6698,
    lng: 115.2356,
    params: {
      land_slope: 1.8,
      catchment_area: 1.9,
      channel_width: 1.1,
      channel_roughness: 0.025,
      channel_depth: 1.0,
      imperviousness: 55,
    },
    createdOffsetHours: 168,
    latestRainfall: 8.5,
    latestOffsetMinutes: 240,
  },
  {
    id: "demo-denpasar-05",
    name: "[Demo] Jl. Gatot Subroto Tengah",
    lat: -8.6371,
    lng: 115.2145,
    params: {
      land_slope: 0.9,
      catchment_area: 4.1,
      channel_width: 0.8,
      channel_roughness: 0.025,
      channel_depth: 0.9,
      imperviousness: 76,
    },
    createdOffsetHours: 168,
    latestRainfall: 28.0,
    latestOffsetMinutes: 30,
  },
  {
    id: "demo-denpasar-06",
    name: "[Demo] Jl. Bypass Ngurah Rai - Sanur",
    lat: -8.6889,
    lng: 115.2584,
    params: {
      land_slope: 0.6,
      catchment_area: 3.6,
      channel_width: 0.95,
      channel_roughness: 0.025,
      channel_depth: 0.95,
      imperviousness: 70,
    },
    createdOffsetHours: 48,
    latestRainfall: null,
    latestOffsetMinutes: 0,
  },
];

function buildInitialPoints(now: Date): MonitoringPoint[] {
  return DUMMY_DENPASAR_TEMPLATES.map((tpl) => {
    const createdAt = new Date(
      now.getTime() - tpl.createdOffsetHours * 60 * 60 * 1000,
    ).toISOString();

    const latest =
      tpl.latestRainfall === null
        ? undefined
        : (() => {
            const rate = stubPredictOverflowRate(tpl.params, tpl.latestRainfall);
            const updatedAt = new Date(
              now.getTime() - tpl.latestOffsetMinutes * 60 * 1000,
            ).toISOString();
            return {
              rainfall_intensity: tpl.latestRainfall,
              overflow_rate_m3s: rate,
              status: stubOverflowToStatus(rate),
              updated_at: updatedAt,
              model_version: MOCK_MODEL_INFO.version,
              is_stub: true,
            };
          })();

    return MonitoringPointSchema.parse({
      id: tpl.id,
      name: tpl.name,
      lat: tpl.lat,
      lng: tpl.lng,
      params: tpl.params,
      is_active: true,
      is_demo: true,
      is_stub: true,
      created_at: createdAt,
      ...(latest ? { latest } : {}),
    });
  });
}

function buildSeedReadings(
  point: MonitoringPoint,
  now: Date,
): Reading[] {
  if (!point.latest) {
    return [];
  }

  const baseRainfall = point.latest.rainfall_intensity;
  const readings: Reading[] = [];
  const totalHours = 7 * 24;

  for (let hoursAgo = totalHours; hoursAgo >= 1; hoursAgo -= 1) {
    const t = new Date(now.getTime() - hoursAgo * 60 * 60 * 1000).toISOString();
    const wave = Math.sin((hoursAgo / 24) * Math.PI * 2) * 0.35 + 0.85;
    const rainfall = Math.max(
      0,
      Math.min(
        RAINFALL_RANGE.max,
        Math.round(baseRainfall * wave * 10) / 10,
      ),
    );
    const rate = stubPredictOverflowRate(point.params, rainfall);
    readings.push(
      ReadingSchema.parse({
        id: `${point.id}-r-${String(totalHours - hoursAgo + 1)}`,
        t,
        rainfall_intensity: rainfall,
        overflow_rate_m3s: rate,
        status: stubOverflowToStatus(rate),
        model_version: MOCK_MODEL_INFO.version,
        is_stub: true,
        source: "live",
      }),
    );
  }

  readings.push(
    ReadingSchema.parse({
      id: `${point.id}-r-latest`,
      t: point.latest.updated_at,
      rainfall_intensity: point.latest.rainfall_intensity,
      overflow_rate_m3s: point.latest.overflow_rate_m3s,
      status: point.latest.status,
      model_version: point.latest.model_version,
      is_stub: true,
      source: "live",
    }),
  );

  return readings;
}

function clonePoints(points: readonly MonitoringPoint[]): MonitoringPoint[] {
  return points.map((p) => MonitoringPointSchema.parse(structuredClone(p)));
}

export interface MockColdStartConfig {
  coldStartMs: number;
  coldStartFailAttempts: number;
}

function parseNonNegativeInt(raw?: string): number {
  if (raw === undefined || raw.trim().length === 0) {
    return 0;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }
  return parsed;
}

export function readMockColdStartConfig(
  env: {
    readonly VITE_MOCK_COLD_START_MS?: string;
    readonly VITE_MOCK_COLD_START_FAIL_ATTEMPTS?: string;
  } = import.meta.env,
): MockColdStartConfig {
  return {
    coldStartMs: parseNonNegativeInt(env.VITE_MOCK_COLD_START_MS),
    coldStartFailAttempts: parseNonNegativeInt(
      env.VITE_MOCK_COLD_START_FAIL_ATTEMPTS,
    ),
  };
}

export interface MockDataSourceOptions {
  now?: () => Date;
  /** Delay (ms) before the mock API finishes waking up. 0 disables it. */
  coldStartMs?: number;
  /** Number of initial mock API attempts to fail with 503 before succeeding. */
  coldStartFailAttempts?: number;
  /** Override API retry policy (primarily for tests). */
  apiRetry?: Omit<ApiRetryOptions, "signal" | "tracker">;
  /** Override the shared cold-start state tracker (primarily for tests). */
  apiWarmTracker?: ApiWarmTracker;
}

export function createMockDataSource(
  options: MockDataSourceOptions = {},
): DataSource {
  const getNow = options.now ?? (() => new Date());
  const initNow = getNow();
  const envColdStart = readMockColdStartConfig();
  const coldStartMs = Math.max(
    0,
    options.coldStartMs ?? envColdStart.coldStartMs,
  );
  let remainingFailAttempts = Math.max(
    0,
    options.coldStartFailAttempts ?? envColdStart.coldStartFailAttempts,
  );
  let isMockServerWarm = coldStartMs === 0 && remainingFailAttempts === 0;
  const tracker = options.apiWarmTracker ?? defaultApiWarmTracker;
  const apiRetry = options.apiRetry;

  function runMockApiCall<T>(
    operation: () => T,
    requestOptions?: ApiRequestOptions,
  ): Promise<T> {
    return executeApiWithRetry(
      async ({ signal }) => {
        if (!isMockServerWarm) {
          if (coldStartMs > 0) {
            await sleepWithSignal(coldStartMs, signal);
          }
          if (remainingFailAttempts > 0) {
            remainingFailAttempts -= 1;
            throw new DataSourceError(
              "internal_error",
              "Mock server is waking up (simulated 503)",
              undefined,
              503,
            );
          }
          isMockServerWarm = true;
        }
        return operation();
      },
      {
        ...apiRetry,
        tracker,
        signal: requestOptions?.signal,
      },
    );
  }

  let points: MonitoringPoint[] = buildInitialPoints(initNow);
  const readingsByPoint = new Map<string, Reading[]>();
  for (const point of points) {
    readingsByPoint.set(point.id, buildSeedReadings(point, initNow));
  }

  let systemMeta: SystemMeta = SystemMetaSchema.parse({
    last_worker_run: new Date(initNow.getTime() - 15 * 60 * 1000).toISOString(),
    worker_status: "ok",
    model: MOCK_MODEL_INFO,
    params_schema_version: PARAMS_SCHEMA_VERSION,
  });

  const pointSubscribers = new Set<(points: MonitoringPoint[]) => void>();
  const metaSubscribers = new Set<(meta: SystemMeta | null) => void>();

  function notifyPoints(): void {
    const snapshot = clonePoints(points);
    for (const listener of pointSubscribers) {
      listener(snapshot);
    }
  }

  const dataSource: DataSource = {
    kind: "mock",

    subscribePoints(onData) {
      pointSubscribers.add(onData);
      onData(clonePoints(points));
      return () => {
        pointSubscribers.delete(onData);
      };
    },

    subscribeSystemMeta(onData) {
      metaSubscribers.add(onData);
      onData(SystemMetaSchema.parse(structuredClone(systemMeta)));
      return () => {
        metaSubscribers.delete(onData);
      };
    },

    getReadings(pointId: string, range: HistoryRange): Promise<Reading[]> {
      const parsedRange = HistoryRangeSchema.safeParse(range);
      if (!parsedRange.success) {
        return Promise.reject(
          new DataSourceError("validation_error", "Invalid history range"),
        );
      }

      const all = readingsByPoint.get(pointId) ?? [];
      const hours = parsedRange.data === "24h" ? 24 : 7 * 24;
      const cutoffMs = getNow().getTime() - hours * 60 * 60 * 1000;

      const filtered = all
        .filter((r) => new Date(r.t).getTime() >= cutoffMs)
        .sort((a, b) => new Date(b.t).getTime() - new Date(a.t).getTime())
        .map((r) => ReadingSchema.parse(structuredClone(r)));

      return Promise.resolve(filtered);
    },

    getApiMeta(options?: ApiRequestOptions): Promise<ApiMeta> {
      return runMockApiCall(
        () =>
          ApiMetaSchema.parse({
            model: MOCK_MODEL_INFO,
            params_schema_version: PARAMS_SCHEMA_VERSION,
            rainfall_range: RAINFALL_RANGE,
            thresholds: MOCK_THRESHOLDS,
            bounds: BALI_BOUNDS,
            max_points: MOCK_MAX_POINTS,
          }),
        options,
      );
    },

    predictWhatIf(
      rainfallIntensity: number,
      pointIds?: string[],
      options?: ApiRequestOptions,
    ): Promise<WhatIfPredictResponse> {
      return runMockApiCall(() => {
        const parsedRequest = WhatIfPredictRequestSchema.safeParse({
          rainfall_intensity: rainfallIntensity,
          ...(pointIds !== undefined ? { point_ids: pointIds } : {}),
        });
        if (!parsedRequest.success) {
          throw new DataSourceError(
            "validation_error",
            "Invalid rainfall intensity",
            { rainfall_intensity: "validation_error" },
            422,
          );
        }

        const computedAt = getNow().toISOString();
        const outOfRange =
          rainfallIntensity < RAINFALL_RANGE.min ||
          rainfallIntensity > RAINFALL_RANGE.max;

        if (outOfRange) {
          return WhatIfPredictResponseSchema.parse({
            rainfall_intensity: rainfallIntensity,
            out_of_range: true,
            model: MOCK_MODEL_INFO,
            computed_at: computedAt,
            predictions: [],
          });
        }

        const idFilter = pointIds ? new Set(pointIds) : null;
        const targetPoints = points.filter(
          (p) => p.is_active && (!idFilter || idFilter.has(p.id)),
        );

        const predictions = targetPoints.map((p) => {
          const rate = stubPredictOverflowRate(p.params, rainfallIntensity);
          return {
            point_id: p.id,
            overflow_rate_m3s: rate,
            status: stubOverflowToStatus(rate),
          };
        });

        return WhatIfPredictResponseSchema.parse({
          rainfall_intensity: rainfallIntensity,
          out_of_range: false,
          model: MOCK_MODEL_INFO,
          computed_at: computedAt,
          predictions,
        });
      }, options);
    },

    createPoint(
      input: CreatePointInput,
      passcode: string,
      options?: ApiRequestOptions,
    ): Promise<CreatePointResponse> {
      return runMockApiCall(() => {
        if (!passcode.trim() || passcode.trim() === "wrong") {
          throw new DataSourceError(
            "unauthorized",
            "Invalid admin passcode",
            undefined,
            401,
          );
        }

        if (points.length >= MOCK_MAX_POINTS) {
          throw new DataSourceError(
            "point_limit_reached",
            "Point limit reached",
            undefined,
            409,
          );
        }

        const parsedInput = CreatePointInputSchema.safeParse(input);
        if (!parsedInput.success) {
          const fields: Record<string, string> = {};
          for (const issue of parsedInput.error.issues) {
            const path = issue.path.join(".");
            if (path) {
              fields[path] = "out_of_range";
            }
          }
          throw new DataSourceError(
            "validation_error",
            "Point parameters validation failed",
            fields,
            422,
          );
        }

        if (
          !isWithinBounds(parsedInput.data.lat, parsedInput.data.lng, BALI_BOUNDS)
        ) {
          throw new DataSourceError(
            "out_of_bounds",
            "Coordinates must be inside Bali",
            { lat: "out_of_bounds", lng: "out_of_bounds" },
            422,
          );
        }

        const nowIso = getNow().toISOString();
        const newId = `demo-denpasar-${String(points.length + 1).padStart(2, "0")}`;
        const initialRainfall = 10.0;
        const rate = stubPredictOverflowRate(
          parsedInput.data.params,
          initialRainfall,
        );
        const status = stubOverflowToStatus(rate);

        const createdPoint = MonitoringPointSchema.parse({
          id: newId,
          name: parsedInput.data.name,
          lat: parsedInput.data.lat,
          lng: parsedInput.data.lng,
          params: parsedInput.data.params,
          is_active: true,
          is_demo: true,
          is_stub: true,
          created_at: nowIso,
          latest: {
            rainfall_intensity: initialRainfall,
            overflow_rate_m3s: rate,
            status,
            updated_at: nowIso,
            model_version: MOCK_MODEL_INFO.version,
            is_stub: true,
          },
        });

        points = [...points, createdPoint];
        readingsByPoint.set(newId, [
          ReadingSchema.parse({
            id: `${newId}-r-1`,
            t: nowIso,
            rainfall_intensity: initialRainfall,
            overflow_rate_m3s: rate,
            status,
            model_version: MOCK_MODEL_INFO.version,
            is_stub: true,
            source: "live",
          }),
        ]);

        systemMeta = SystemMetaSchema.parse({
          ...systemMeta,
          last_worker_run: nowIso,
        });

        notifyPoints();

        return CreatePointResponseSchema.parse({
          id: newId,
          point: createdPoint,
        });
      }, options);
    },
  };

  registerDataSourceWarmTracker(dataSource, tracker);
  return dataSource;
}

export const mockDataSource: DataSource = createMockDataSource();
