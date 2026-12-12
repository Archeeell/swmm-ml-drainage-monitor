import { useEffect, useMemo, useState } from "react";
import {
  getDataSource,
  type ApiMeta,
  type MonitoringPoint,
} from "@/data";

export interface MonitoringMapDataState {
  points: MonitoringPoint[];
  apiMeta: ApiMeta | null;
  isLoading: boolean;
  error: Error | null;
  hasDemoData: boolean;
  lastUpdatedAt: string | null;
}

export function useMonitoringMapData(): MonitoringMapDataState {
  const dataSource = useMemo(() => getDataSource("mock"), []);
  const [points, setPoints] = useState<MonitoringPoint[]>([]);
  const [apiMeta, setApiMeta] = useState<ApiMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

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

    void dataSource
      .getApiMeta()
      .then((meta) => {
        if (active) {
          setApiMeta(meta);
        }
      })
      .catch((err: unknown) => {
        if (active && err instanceof Error) {
          setError(err);
        }
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [dataSource]);

  const hasDemoData = useMemo(() => {
    if (apiMeta?.model.is_stub) return true;
    return points.some((point) => point.is_demo || point.latest?.is_stub);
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
    points,
    apiMeta,
    isLoading,
    error,
    hasDemoData,
    lastUpdatedAt,
  };
}
