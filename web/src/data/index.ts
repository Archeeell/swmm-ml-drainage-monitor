import type { DataSource } from "@/data/DataSource";
import { firebaseDataSource } from "@/data/firebaseDataSource";
import { mockDataSource } from "@/data/mockDataSource";

export { DataSourceError, type DataSource, type DataSourceErrorCode } from "@/data/DataSource";
export * from "@/data/schemas";
export { createFirebaseDataSource } from "@/data/firebaseDataSource";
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
    import.meta.env.VITE_DATA_SOURCE,
  ),
): DataSource {
  if (kind === "firebase") {
    return firebaseDataSource;
  }
  return mockDataSource;
}
