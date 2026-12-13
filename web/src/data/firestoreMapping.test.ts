import { describe, expect, it } from "vitest";
import { DataSourceError } from "@/data/DataSource";
import {
  mapPointDocument,
  mapReadingDocument,
  mapSystemMeta,
  toIsoTimestamp,
} from "@/data/firestoreMapping";

function timestamp(iso: string): { toDate: () => Date } {
  return { toDate: () => new Date(iso) };
}

function validPointData(): Record<string, unknown> {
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
    latest: {
      rainfall_intensity: 14,
      overflow_rate_m3s: 0.002,
      status: "warning",
      updated_at: timestamp("2026-12-13T04:00:00Z"),
      model_version: "stub-0",
      is_stub: true,
    },
  };
}

function expectParseError(run: () => unknown): void {
  try {
    run();
    throw new Error("expected a DataSourceError");
  } catch (error) {
    expect(error).toBeInstanceOf(DataSourceError);
    expect((error as DataSourceError).code).toBe("parse_error");
  }
}

describe("toIsoTimestamp", () => {
  it("converts Firestore timestamps and ISO strings to ISO UTC", () => {
    expect(toIsoTimestamp(timestamp("2026-12-13T04:00:00Z"), "t")).toBe(
      "2026-12-13T04:00:00.000Z",
    );
    expect(toIsoTimestamp("2026-12-13T04:00:00.000Z", "t")).toBe(
      "2026-12-13T04:00:00.000Z",
    );
  });

  it("rejects missing or malformed timestamps", () => {
    expectParseError(() => toIsoTimestamp(undefined, "created_at"));
    expectParseError(() => toIsoTimestamp("13-12-2026", "created_at"));
    expectParseError(() =>
      toIsoTimestamp({ toDate: () => new Date("nope") }, "created_at"),
    );
  });
});

describe("mapPointDocument", () => {
  it("maps a point document, including its latest prediction", () => {
    const point = mapPointDocument("abc", validPointData());

    expect(point.id).toBe("abc");
    expect(point.is_demo).toBe(true);
    expect(point.is_stub).toBe(true);
    expect(point.created_at).toBe("2026-12-05T08:00:00.000Z");
    expect(point.latest?.updated_at).toBe("2026-12-13T04:00:00.000Z");
    expect(point.latest?.status).toBe("warning");
  });

  it("accepts a point without a latest prediction", () => {
    const data = validPointData();
    delete data.latest;

    const point = mapPointDocument("abc", data);

    expect(point.latest).toBeUndefined();
  });

  it("rejects documents that break the contract", () => {
    expectParseError(() => mapPointDocument("abc", null));

    const missingStub = validPointData();
    delete missingStub.is_stub;
    expectParseError(() => mapPointDocument("abc", missingStub));

    const badStatus = validPointData();
    badStatus.latest = {
      ...(badStatus.latest as Record<string, unknown>),
      status: "overflowing",
    };
    expectParseError(() => mapPointDocument("abc", badStatus));
  });
});

describe("mapReadingDocument", () => {
  it("maps a reading document with the document id", () => {
    const reading = mapReadingDocument("r1", {
      t: timestamp("2026-12-13T03:00:00Z"),
      rainfall_intensity: 12.4,
      overflow_rate_m3s: 0,
      status: "safe",
      model_version: "stub-0",
      is_stub: true,
      source: "live",
    });

    expect(reading.id).toBe("r1");
    expect(reading.t).toBe("2026-12-13T03:00:00.000Z");
    expect(reading.status).toBe("safe");
  });

  it("rejects a reading without a timestamp", () => {
    expectParseError(() =>
      mapReadingDocument("r1", {
        rainfall_intensity: 12.4,
        overflow_rate_m3s: 0,
        status: "safe",
        model_version: "stub-0",
        is_stub: true,
        source: "live",
      }),
    );
  });
});

describe("mapSystemMeta", () => {
  it("maps meta/system and converts the worker timestamp", () => {
    const meta = mapSystemMeta({
      last_worker_run: timestamp("2026-12-13T04:00:00Z"),
      worker_status: "ok",
      model: { kind: "stub", version: "stub-0", is_stub: true },
      params_schema_version: "0.1.0-provisional",
    });

    expect(meta.last_worker_run).toBe("2026-12-13T04:00:00.000Z");
    expect(meta.model.is_stub).toBe(true);
  });

  it("rejects meta documents without a model", () => {
    expectParseError(() =>
      mapSystemMeta({
        last_worker_run: timestamp("2026-12-13T04:00:00Z"),
        worker_status: "ok",
        params_schema_version: "0.1.0-provisional",
      }),
    );
  });
});
