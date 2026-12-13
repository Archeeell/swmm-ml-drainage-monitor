import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getDataSource,
  type DataSource,
  type HistoryRange,
  type Reading,
} from "@/data";

export interface HistoryReadingsState {
  readings: Reading[];
  isLoading: boolean;
  error: Error | null;
  retry: () => void;
}

export interface UseHistoryReadingsOptions {
  dataSource?: DataSource;
  /** Changes whenever the point's latest reading changes, to refetch history. */
  refreshKey?: string | null;
}

interface HistoryLoadState {
  requestKey: string;
  readings: Reading[];
  isLoading: boolean;
  error: Error | null;
}

const INITIAL_STATE: HistoryLoadState = {
  requestKey: "",
  readings: [],
  isLoading: true,
  error: null,
};

/**
 * Load the readings for one point and range through the `DataSource`.
 * The request key makes data from a previous point or range disappear at once
 * instead of flashing while the new history is loading.
 */
export function useHistoryReadings(
  pointId: string,
  range: HistoryRange,
  options: UseHistoryReadingsOptions = {},
): HistoryReadingsState {
  const dataSource = useMemo(
    () => options.dataSource ?? getDataSource(),
    [options.dataSource],
  );
  const refreshKey = options.refreshKey ?? null;
  const [retryCount, setRetryCount] = useState(0);
  const requestKey = `${pointId}|${range}|${refreshKey ?? ""}|${String(retryCount)}`;
  const [state, setState] = useState<HistoryLoadState>(INITIAL_STATE);

  const retry = useCallback(() => {
    setRetryCount((count) => count + 1);
  }, []);

  useEffect(() => {
    let active = true;

    dataSource
      .getReadings(pointId, range)
      .then((nextReadings) => {
        if (!active) return;
        setState({
          requestKey,
          readings: nextReadings,
          isLoading: false,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setState({
          requestKey,
          readings: [],
          isLoading: false,
          error: err instanceof Error ? err : new Error(String(err)),
        });
      });

    return () => {
      active = false;
    };
  }, [dataSource, pointId, range, requestKey]);

  const isCurrent = state.requestKey === requestKey;

  return {
    readings: isCurrent ? state.readings : [],
    isLoading: !isCurrent || state.isLoading,
    error: isCurrent ? state.error : null,
    retry,
  };
}
