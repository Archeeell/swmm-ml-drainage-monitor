import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BALI_BOUNDS,
  DataSourceError,
  RAINFALL_RANGE,
  createApiWarmTracker,
  createMockDataSource,
  getDataSource,
  isWithinBounds,
  readMockColdStartConfig,
  resolveDataSourceKind,
  type MonitoringPoint,
  type SystemMeta,
} from "@/data";

describe("mockDataSource", () => {
  const fixedNow = () => new Date("2026-12-10T10:00:00Z");

  it("exposes dummy Denpasar points flagged as demo and stub", () => {
    const ds = createMockDataSource({ now: fixedNow });
    let received: MonitoringPoint[] = [];

    const unsubscribe = ds.subscribePoints((points) => {
      received = points;
    });

    expect(ds.kind).toBe("mock");
    expect(received.length).toBeGreaterThanOrEqual(5);

    for (const point of received) {
      expect(point.is_demo).toBe(true);
      expect(point.is_stub).toBe(true);
      expect(point.name).toContain("[Demo]");
      expect(isWithinBounds(point.lat, point.lng, BALI_BOUNDS)).toBe(true);
      if (point.latest) {
        expect(point.latest.is_stub).toBe(true);
        expect(point.latest.model_version).toBe("stub-0");
      }
    }

    const statuses = new Set(
      received.map((p) => p.latest?.status ?? "unknown"),
    );
    expect(statuses.has("safe")).toBe(true);
    expect(statuses.has("warning")).toBe(true);
    expect(statuses.has("flood")).toBe(true);
    expect(statuses.has("unknown")).toBe(true);

    unsubscribe();
  });

  it("emits system meta flagged as stub", () => {
    const ds = createMockDataSource({ now: fixedNow });
    const received: Array<SystemMeta | null> = [];

    const unsubscribe = ds.subscribeSystemMeta((value) => {
      received.push(value);
    });

    const meta = received[0];
    expect(meta).not.toBeNull();
    expect(meta?.model.is_stub).toBe(true);
    expect(meta?.model.kind).toBe("stub");
    unsubscribe();
  });

  it("returns 24h and 7d readings and empty array for unknown point", async () => {
    const ds = createMockDataSource({ now: fixedNow });

    const readings24h = await ds.getReadings("demo-denpasar-01", "24h");
    const readings7d = await ds.getReadings("demo-denpasar-01", "7d");
    const unknownReadings = await ds.getReadings("demo-denpasar-06", "24h");

    expect(readings24h.length).toBeGreaterThan(20);
    expect(readings7d.length).toBeGreaterThan(readings24h.length);
    expect(readings24h.every((r) => r.is_stub)).toBe(true);
    expect(unknownReadings).toEqual([]);
  });

  it("supports what-if predictions without mutating points and handles out_of_range", async () => {
    const ds = createMockDataSource({ now: fixedNow });
    let before: MonitoringPoint[] = [];
    const unsub = ds.subscribePoints((pts) => {
      before = pts;
    });

    const inRange = await ds.predictWhatIf(80);
    expect(inRange.out_of_range).toBe(false);
    expect(inRange.model.is_stub).toBe(true);
    expect(inRange.predictions).toHaveLength(before.length);

    const outOfRange = await ds.predictWhatIf(RAINFALL_RANGE.max + 25);
    expect(outOfRange.out_of_range).toBe(true);
    expect(outOfRange.predictions).toEqual([]);

    await expect(ds.predictWhatIf(-5)).rejects.toBeInstanceOf(DataSourceError);

    let after: MonitoringPoint[] = [];
    ds.subscribePoints((pts) => {
      after = pts;
    })();
    expect(after).toEqual(before);

    unsub();
  });

  it("validates passcode, bounds, params, and point cap when creating a point", async () => {
    const ds = createMockDataSource({ now: fixedNow });
    const listener = vi.fn<(points: MonitoringPoint[]) => void>();
    const unsub = ds.subscribePoints(listener);

    const validInput = {
      name: "[Demo] Jl. Pulau Kawe - Test",
      lat: -8.672,
      lng: 115.209,
      params: {
        land_slope: 1.2,
        catchment_area: 2.5,
        channel_width: 0.9,
        channel_roughness: 0.025,
        channel_depth: 0.9,
        imperviousness: 70,
      },
    };

    await expect(ds.createPoint(validInput, "")).rejects.toMatchObject({
      code: "unauthorized",
    });
    await expect(ds.createPoint(validInput, "wrong")).rejects.toMatchObject({
      code: "unauthorized",
    });
    await expect(
      ds.createPoint({ ...validInput, lat: -6.2, lng: 106.8 }, "demo"),
    ).rejects.toMatchObject({
      code: "out_of_bounds",
    });
    await expect(
      ds.createPoint(
        {
          ...validInput,
          params: { ...validInput.params, imperviousness: 200 },
        },
        "demo",
      ),
    ).rejects.toMatchObject({
      code: "validation_error",
    });
    await expect(
      ds.createPoint(
        {
          ...validInput,
          params: { ...validInput.params, channel_roughness: 0.0249 },
        },
        "demo",
      ),
    ).rejects.toMatchObject({
      code: "validation_error",
      fields: { "params.channel_roughness": "out_of_range" },
    });

    const created = await ds.createPoint(validInput, "demo");
    expect(created.point.is_demo).toBe(true);
    expect(created.point.latest?.is_stub).toBe(true);
    expect(listener).toHaveBeenCalledTimes(2);

    const readings = await ds.getReadings(created.id, "24h");
    expect(readings).toHaveLength(1);

    const meta = await ds.getApiMeta();
    const remainingSlots = meta.max_points - 7;
    for (let i = 0; i < remainingSlots; i += 1) {
      await ds.createPoint(
        { ...validInput, name: `[Demo] Extra ${String(i)}` },
        "demo",
      );
    }

    await expect(
      ds.createPoint({ ...validInput, name: "[Demo] Over limit" }, "demo"),
    ).rejects.toMatchObject({
      code: "point_limit_reached",
    });

    unsub();
  });

  it("resolves DataSource kind and returns the firebase implementation", () => {
    expect(resolveDataSourceKind(undefined)).toBe("mock");
    expect(resolveDataSourceKind("MOCK")).toBe("mock");
    expect(resolveDataSourceKind("firebase")).toBe("firebase");
    expect(getDataSource("mock").kind).toBe("mock");
    expect(getDataSource("firebase").kind).toBe("firebase");
  });

  it("parses cold-start env configuration safely", () => {
    expect(readMockColdStartConfig({})).toEqual({
      coldStartMs: 0,
      coldStartFailAttempts: 0,
    });
    expect(
      readMockColdStartConfig({
        VITE_MOCK_COLD_START_MS: "4500",
        VITE_MOCK_COLD_START_FAIL_ATTEMPTS: "2",
      }),
    ).toEqual({
      coldStartMs: 4500,
      coldStartFailAttempts: 2,
    });
    expect(
      readMockColdStartConfig({
        VITE_MOCK_COLD_START_MS: "-100",
        VITE_MOCK_COLD_START_FAIL_ATTEMPTS: "abc",
      }),
    ).toEqual({
      coldStartMs: 0,
      coldStartFailAttempts: 0,
    });
  });

  describe("cold-start simulation", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("delays the first mock API call, enters waking after 3s, and keeps subsequent calls fast", async () => {
      vi.useFakeTimers();
      const tracker = createApiWarmTracker({ wakingThresholdMs: 3000 });
      const ds = createMockDataSource({
        now: fixedNow,
        coldStartMs: 4000,
        apiWarmTracker: tracker,
      });

      const metaPromise = ds.getApiMeta();
      expect(tracker.getSnapshot()).toBe("idle");

      await vi.advanceTimersByTimeAsync(3000);
      expect(tracker.getSnapshot()).toBe("waking");

      await vi.advanceTimersByTimeAsync(1000);
      await expect(metaPromise).resolves.toMatchObject({ max_points: 20 });
      expect(tracker.getSnapshot()).toBe("ready");

      // Second call runs immediately without cold-start delay
      await expect(ds.predictWhatIf(60)).resolves.toMatchObject({
        rainfall_intensity: 60,
        out_of_range: false,
      });
    });

    it("fails the first N mock API attempts with 503 before recovering or failing", async () => {
      const tracker = createApiWarmTracker();
      const ds = createMockDataSource({
        now: fixedNow,
        coldStartMs: 0,
        coldStartFailAttempts: 2,
        apiWarmTracker: tracker,
        apiRetry: {
          maxAttempts: 4,
          baseDelayMs: 1,
          maxDelayMs: 5,
          jitterRatio: 0,
          sleep: async () => {},
        },
      });

      await expect(ds.getApiMeta()).resolves.toMatchObject({ max_points: 20 });
      expect(tracker.getSnapshot()).toBe("ready");

      const failingTracker = createApiWarmTracker();
      const failingDs = createMockDataSource({
        now: fixedNow,
        coldStartMs: 0,
        coldStartFailAttempts: 5,
        apiWarmTracker: failingTracker,
        apiRetry: {
          maxAttempts: 3,
          baseDelayMs: 1,
          maxDelayMs: 5,
          jitterRatio: 0,
          sleep: async () => {},
        },
      });

      await expect(failingDs.getApiMeta()).rejects.toMatchObject({
        status: 503,
      });
      expect(failingTracker.getSnapshot()).toBe("failed");
    });
  });
});
