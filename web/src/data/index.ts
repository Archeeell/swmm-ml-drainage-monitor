import type { DataSource } from "@/data/DataSource";
import { mockDataSource } from "@/data/mockDataSource";

export { DataSourceError, type DataSource, type DataSourceErrorCode } from "@/data/DataSource";
export * from "@/data/schemas";
export { createMockDataSource, mockDataSource } from "@/data/mockDataSource";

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
    import.meta.env.VITE_DATA_SOURCE as string | undefined,
  ),
): DataSource {
  if (kind === "firebase") {
    throw new Error(
      "firebaseDataSource is not implemented yet (scheduled for M2-07). Set VITE_DATA_SOURCE=mock.",
    );
  }
  return mockDataSource;
}
