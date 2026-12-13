import { DataSourceError } from "@/data/DataSource";
import {
  IsoUtcDatetimeSchema,
  MonitoringPointSchema,
  ReadingSchema,
  SystemMetaSchema,
  type MonitoringPoint,
  type Reading,
  type SystemMeta,
} from "@/data/schemas";
import type { ZodType } from "zod";

interface TimestampLike {
  toDate: () => Date;
}

function parseError(message: string): DataSourceError {
  return new DataSourceError("parse_error", message);
}

function isTimestampLike(value: unknown): value is TimestampLike {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as { toDate?: unknown };
  return typeof candidate.toDate === "function";
}

function toRecord(value: unknown, context: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw parseError(`${context}: expected an object`);
  }
  return value as Record<string, unknown>;
}

function formatIssues(error: {
  issues: readonly { path: readonly PropertyKey[]; message: string }[];
}): string {
  return error.issues
    .map((issue) => `${issue.path.map(String).join(".") || "(root)"}: ${issue.message}`)
    .join("; ");
}

function parseOrThrow<T>(
  schema: ZodType<T>,
  value: unknown,
  context: string,
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw parseError(`${context}: ${formatIssues(parsed.error)}`);
  }
  return parsed.data;
}

/**
 * Convert a Firestore `Timestamp` (or an ISO string from a manual edit) to the
 * ISO UTC string the UI and zod schemas use.
 */
export function toIsoTimestamp(value: unknown, field: string): string {
  if (isTimestampLike(value)) {
    const date = value.toDate();
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
      throw parseError(`${field}: timestamp holds an invalid date`);
    }
    return date.toISOString();
  }
  if (typeof value === "string") {
    const parsed = IsoUtcDatetimeSchema.safeParse(value);
    if (parsed.success) {
      return parsed.data;
    }
  }
  throw parseError(`${field}: expected a Firestore timestamp`);
}

export function mapPointDocument(id: string, data: unknown): MonitoringPoint {
  const context = `points/${id}`;
  const raw = toRecord(data, context);
  const candidate: Record<string, unknown> = {
    id,
    name: raw.name,
    lat: raw.lat,
    lng: raw.lng,
    params: raw.params,
    is_active: raw.is_active,
    is_demo: raw.is_demo,
    is_stub: raw.is_stub,
    created_at: toIsoTimestamp(raw.created_at, `${context}.created_at`),
  };

  if (raw.latest !== undefined && raw.latest !== null) {
    const latest = toRecord(raw.latest, `${context}.latest`);
    candidate.latest = {
      ...latest,
      updated_at: toIsoTimestamp(latest.updated_at, `${context}.latest.updated_at`),
    };
  }

  return parseOrThrow(MonitoringPointSchema, candidate, context);
}

export function mapReadingDocument(id: string, data: unknown): Reading {
  const context = `readings/${id}`;
  const raw = toRecord(data, context);

  return parseOrThrow(
    ReadingSchema,
    { ...raw, id, t: toIsoTimestamp(raw.t, `${context}.t`) },
    context,
  );
}

export function mapSystemMeta(data: unknown): SystemMeta {
  const context = "meta/system";
  const raw = toRecord(data, context);

  return parseOrThrow(
    SystemMetaSchema,
    {
      ...raw,
      last_worker_run: toIsoTimestamp(raw.last_worker_run, `${context}.last_worker_run`),
    },
    context,
  );
}
