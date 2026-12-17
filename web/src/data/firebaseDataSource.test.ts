import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FirebaseWebConfig } from "@/data/firebaseConfig";
import type { HistoryRange, MonitoringPoint } from "@/data/schemas";

const mocks = vi.hoisted(() => {
  const unsubscribe = vi.fn();
  return {
    unsubscribe,
    onSnapshot:
      vi.fn<
        (
          reference: unknown,
          next: (snapshot: unknown) => void,
          error?: (error: unknown) => void,
        ) => () => void
      >(),
    getDocs: vi.fn<() => Promise<{ docs: FakeDocument[] }>>(),
    getApps: vi.fn<() => unknown[]>(() => []),
    initializeApp: vi.fn(() => ({ name: "test-app" })),
    getFirestore: vi.fn(() => ({ name: "test-firestore" })),
    collection: vi.fn(() => ({ type: "collection" })),
    doc: vi.fn(() => ({ type: "doc" })),
    query: vi.fn(() => ({ type: "query" })),
    where: vi.fn(() => ({ type: "where" })),
    orderBy: vi.fn(() => ({ type: "orderBy" })),
    limit: vi.fn(() => ({ type: "limit" })),
    timestampFromDate: vi.fn((date: Date) => ({ toDate: () => date })),
  };
});

interface FakeDocument {
  id: string;
  data: () => unknown;
}

vi.mock("firebase/app", () => ({
  getApps: mocks.getApps,
  initializeApp: mocks.initializeApp,
}));

vi.mock("firebase/firestore", () => ({
  collection: mocks.collection,
  doc: mocks.doc,
  getDocs: mocks.getDocs,
  getFirestore: mocks.getFirestore,
  limit: mocks.limit,
  onSnapshot: mocks.onSnapshot,
  orderBy: mocks.orderBy,
  query: mocks.query,
  Timestamp: { fromDate: mocks.timestampFromDate },
  where: mocks.where,
}));

import { DataSourceError } from "@/data/DataSource";
import { createApiWarmTracker, isAbortError } from "@/data/apiRetry";
import { createFirebaseDataSource } from "@/data/firebaseDataSource";

const CONFIG: FirebaseWebConfig = {
  apiKey: "test-key",
  authDomain: "test.firebaseapp.com",
  projectId: "test-project",
  storageBucket: "test-project.appspot.com",
  messagingSenderId: "1",
  appId: "test-app-id",
};

const API_BASE_URL = "http://api.test/api/v1";

function timestamp(iso: string): { toDate: () => Date } {
  return { toDate: () => new Date(iso) };
}

function pointData(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    name: "[Demo] Jl. Test",
    lat: -8.6705,
    lng: 115.1972,
    params: {
      land_slope: 1.4,
      catchment_area: 2.2,
      channel_width: 1.2,
      channel_roughness: 0.014,
      channel_depth: 1.1,
      imperviousness: 68,
    },
    is_active: true,
    is_demo: true,
    is_stub: true,
    created_at: timestamp("2026-12-05T08:00:00Z"),
    ...overrides,
  };
}

function document(id: string, data: unknown): FakeDocument {
  return { id, data: () => data };
}

function querySnapshot(documents: FakeDocument[]): { docs: FakeDocument[] } {
  return { docs: documents };
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  } as unknown as Response;
}

describe("firebaseDataSource", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("streams points with onSnapshot and filters inactive ones", () => {
    let next: (snapshot: unknown) => void = () => {
      throw new Error("listener was not registered");
    };
    mocks.onSnapshot.mockImplementation((_reference, onNext) => {
      next = onNext;
      return mocks.unsubscribe;
    });

    const dataSource = createFirebaseDataSource({
      config: CONFIG,
      apiBaseUrl: API_BASE_URL,
    });
    const received: MonitoringPoint[][] = [];
    const errors: Error[] = [];
    const stop = dataSource.subscribePoints(
      (points) => received.push(points),
      (error) => errors.push(error),
    );

    expect(dataSource.kind).toBe("firebase");
    expect(mocks.onSnapshot).toHaveBeenCalledTimes(1);

    next(
      querySnapshot([
        document("p1", pointData()),
        document("p2", pointData({ is_active: false })),
      ]),
    );

    expect(received).toHaveLength(1);
    expect(received[0]?.map((point) => point.id)).toEqual(["p1"]);
    expect(received[0]?.[0]?.is_stub).toBe(true);
    expect(errors).toEqual([]);

    stop();
    expect(mocks.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("reports malformed point documents instead of rendering them", () => {
    let next: (snapshot: unknown) => void = () => {
      throw new Error("listener was not registered");
    };
    mocks.onSnapshot.mockImplementation((_reference, onNext) => {
      next = onNext;
      return mocks.unsubscribe;
    });

    const dataSource = createFirebaseDataSource({
      config: CONFIG,
      apiBaseUrl: API_BASE_URL,
    });
    const received: MonitoringPoint[][] = [];
    const errors: Error[] = [];
    dataSource.subscribePoints(
      (points) => received.push(points),
      (error) => errors.push(error),
    );

    next(querySnapshot([document("broken", { name: "no fields" })]));

    expect(received).toEqual([]);
    expect(errors[0]).toBeInstanceOf(DataSourceError);
    expect((errors[0] as DataSourceError).code).toBe("parse_error");
  });

  it("emits null when meta/system does not exist yet", () => {
    let next: (snapshot: unknown) => void = () => {
      throw new Error("listener was not registered");
    };
    mocks.onSnapshot.mockImplementation((_reference, onNext) => {
      next = onNext;
      return mocks.unsubscribe;
    });

    const dataSource = createFirebaseDataSource({
      config: CONFIG,
      apiBaseUrl: API_BASE_URL,
    });
    const received: unknown[] = [];
    dataSource.subscribeSystemMeta((meta) => received.push(meta));

    next({ exists: () => false });

    expect(received).toEqual([null]);
  });

  it("rejects reads and reports a config error when Firebase env is missing", async () => {
    const dataSource = createFirebaseDataSource({ config: null });
    const errors: Error[] = [];
    const stop = dataSource.subscribePoints(
      () => undefined,
      (error) => errors.push(error),
    );

    await vi.waitFor(() => {
      expect(errors).toHaveLength(1);
    });
    expect((errors[0] as DataSourceError).code).toBe("config_error");
    await expect(dataSource.getReadings("p1", "24h")).rejects.toMatchObject({
      code: "config_error",
    });
    stop();
  });

  it("loads readings for a point with a bounded query", async () => {
    mocks.getDocs.mockResolvedValue({
      docs: [
        document("r1", {
          t: timestamp("2026-12-13T03:00:00Z"),
          rainfall_intensity: 12.4,
          overflow_rate_m3s: 0,
          status: "safe",
          model_version: "stub-0",
          is_stub: true,
          source: "live",
        }),
      ],
    });

    const dataSource = createFirebaseDataSource({
      config: CONFIG,
      apiBaseUrl: API_BASE_URL,
    });
    const readings = await dataSource.getReadings("p1", "24h");

    expect(readings).toHaveLength(1);
    expect(readings[0]?.id).toBe("r1");
    expect(mocks.where).toHaveBeenCalledWith("t", ">=", expect.anything());
    expect(mocks.orderBy).toHaveBeenCalledWith("t", "desc");
    expect(mocks.limit).toHaveBeenCalledWith(1000);

    await expect(
      dataSource.getReadings("p1", "48h" as unknown as HistoryRange),
    ).rejects.toMatchObject({ code: "validation_error" });
  });

  it("maps API errors and parses successful responses", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    const dataSource = createFirebaseDataSource({
      config: CONFIG,
      apiBaseUrl: API_BASE_URL,
    });

    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          error: {
            code: "validation_error",
            message: "bad input",
            fields: { rainfall_intensity: "out_of_range" },
          },
        },
        422,
      ),
    );

    await expect(dataSource.predictWhatIf(80)).rejects.toMatchObject({
      code: "validation_error",
      status: 422,
    });

    const apiMeta = {
      model: { kind: "stub", version: "stub-0", is_stub: true },
      params_schema_version: "0.1.0-provisional",
      rainfall_range: { min: 0, max: 150, unit: "mm/h" },
      thresholds: {
        metric: "overflow_rate_m3s",
        unit: "m3/s",
        warning_from: 0.001,
        flood_from: 0.05,
        provisional: true,
      },
      bounds: { south: -8.95, north: -8.0, west: 114.4, east: 115.75 },
      max_points: 20,
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(apiMeta));

    await expect(dataSource.getApiMeta()).resolves.toMatchObject({
      params_schema_version: "0.1.0-provisional",
    });
  });

  it("sends the admin passcode header when creating a point", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    const createdPoint = pointData({ id: "new-point" });
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          id: "new-point",
          point: {
            ...createdPoint,
            created_at: "2026-12-05T08:00:00.000Z",
          },
        },
        201,
      ),
    );

    const dataSource = createFirebaseDataSource({
      config: CONFIG,
      apiBaseUrl: API_BASE_URL,
    });
    const response = await dataSource.createPoint(
      {
        name: "Jl. Test",
        lat: -8.67,
        lng: 115.19,
        params: {
          land_slope: 1.4,
          catchment_area: 2.2,
          channel_width: 1.2,
          channel_roughness: 0.014,
          channel_depth: 1.1,
          imperviousness: 68,
        },
      },
      "secret",
    );

    expect(response.id).toBe("new-point");
    const init = fetchMock.mock.calls[0]?.[1];
    const headers = new Headers(init?.headers);
    expect(init?.method).toBe("POST");
    expect(headers.get("X-Admin-Passcode")).toBe("secret");
  });

  it("retries 502/503/504 and network errors via the shared retry wrapper, never 4xx", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
    const tracker = createApiWarmTracker();

    const dataSource = createFirebaseDataSource({
      config: CONFIG,
      apiBaseUrl: API_BASE_URL,
      apiWarmTracker: tracker,
      apiRetry: {
        maxAttempts: 4,
        baseDelayMs: 1,
        maxDelayMs: 5,
        jitterRatio: 0,
        sleep: async () => {},
      },
    });

    const apiMeta = {
      model: { kind: "stub", version: "stub-0", is_stub: true },
      params_schema_version: "0.1.0-provisional",
      rainfall_range: { min: 0, max: 150, unit: "mm/h" },
      thresholds: {
        metric: "overflow_rate_m3s",
        unit: "m3/s",
        warning_from: 0.001,
        flood_from: 0.05,
        provisional: true,
      },
      bounds: { south: -8.95, north: -8.0, west: 114.4, east: 115.75 },
      max_points: 20,
    };

    // Network error -> 502 -> 503 -> 200
    fetchMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(jsonResponse({}, 502))
      .mockResolvedValueOnce(jsonResponse({}, 503))
      .mockResolvedValueOnce(jsonResponse(apiMeta, 200));

    await expect(dataSource.getApiMeta()).resolves.toMatchObject({
      max_points: 20,
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(tracker.getSnapshot()).toBe("ready");

    // 401/409/429 must NEVER retry
    fetchMock.mockClear();
    for (const status of [401, 409, 429]) {
      fetchMock.mockResolvedValueOnce(
        jsonResponse(
          {
            error: {
              code:
                status === 401
                  ? "unauthorized"
                  : status === 409
                    ? "point_limit_reached"
                    : "rate_limited",
              message: "real answer",
            },
          },
          status,
        ),
      );

      await expect(
        dataSource.createPoint(
          {
            name: "Jl. Test",
            lat: -8.67,
            lng: 115.19,
            params: {
              land_slope: 1.4,
              catchment_area: 2.2,
              channel_width: 1.2,
              channel_roughness: 0.014,
              channel_depth: 1.1,
              imperviousness: 68,
            },
          },
          "secret",
        ),
      ).rejects.toMatchObject({ status });
    }
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("propagates caller AbortSignal cancellation without retrying", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    fetchMock.mockImplementationOnce((_url, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });

    const dataSource = createFirebaseDataSource({
      config: CONFIG,
      apiBaseUrl: API_BASE_URL,
    });
    const controller = new AbortController();
    const pending = dataSource.predictWhatIf(60, undefined, {
      signal: controller.signal,
    });
    controller.abort();

    await expect(pending).rejects.toSatisfy((err: unknown) =>
      isAbortError(err),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
