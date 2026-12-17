import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getDataSource,
  isAbortError,
  type ApiMeta,
  type DataSource,
  type MonitoringPoint,
} from "@/data";

export interface MonitoringMapDataState {
  dataSource: DataSource;
  points: MonitoringPoint[];
  apiMeta: ApiMeta | null;
  isLoading: boolean;
  error: Error | null;
  hasDemoData: boolean;
  lastUpdatedAt: string | null;
  retry: () => void;
  retryApiMeta: () => void;
}

export function useMonitoringMapData(
  providedDataSource?: DataSource,
): MonitoringMapDataState {
  const dataSource = useMemo(
    () => providedDataSource ?? getDataSource(),
    [providedDataSource],
  );
  const [points, setPoints] = useState<MonitoringPoint[]>([]);
  const [apiMeta, setApiMeta] = useState<ApiMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [metaRetryCount, setMetaRetryCount] = useState(0);

  const retry = useCallback(() => {
    setIsLoading(true);
    setError(null);
    setRetryCount((count) => count + 1);
    setMetaRetryCount((count) => count + 1);
  }, []);

  const retryApiMeta = useCallback(() => {
    setMetaRetryCount((count) => count + 1);
  }, []);

  useEffect(() => {
    let active = true;

    const unsubscribe = dataSource.subscribePoints(
      (nextPoints) => {
        if (!active) return;
        setPoints(nextPoints);
        setIsLoading(false);
        setError(null);
      },
      (err) => {
        if (!active) return;
        setError(err);
        setIsLoading(false);
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [dataSource, retryCount]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    void dataSource
      .getApiMeta({ signal: controller.signal })
      .then((meta) => {
        if (active) {
          setApiMeta(meta);
        }
      })
      .catch((err: unknown) => {
        if (!active || isAbortError(err)) return;
        // Metadata only carries thresholds and limits. When the API host is
        // asleep or not deployed yet, keep showing live map data instead of
        // replacing the map with an error state.
        console.warn("Failed to load API metadata", err);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [dataSource, metaRetryCount]);

  const hasDemoData = useMemo(() => {
    if (apiMeta?.model.is_stub) return true;
    return points.some(
      (point) => point.is_demo || point.is_stub || point.latest?.is_stub,
    );
  }, [apiMeta, points]);

  const lastUpdatedAt = useMemo(() => {
    let latestMs = -Infinity;
    let latestIso: string | null = null;
    for (const point of points) {
      const updatedAt = point.latest?.updated_at;
      if (!updatedAt) continue;
      const ms = new Date(updatedAt).getTime();
      if (!Number.isNaN(ms) && ms > latestMs) {
        latestMs = ms;
        latestIso = updatedAt;
      }
    }
    return latestIso;
  }, [points]);

  return {
    dataSource,
    points,
    apiMeta,
    isLoading,
    error,
    hasDemoData,
    lastUpdatedAt,
    retry,
    retryApiMeta,
  };
}
