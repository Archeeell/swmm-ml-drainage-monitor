import { useCallback, useEffect, useRef, useState } from "react";
import type { DataSource } from "@/data/DataSource";
import type { MonitoringPoint, WhatIfPredictResponse } from "@/data/schemas";

export interface WhatIfState {
  isActive: boolean;
  rainfallIntensity: number | null;
  predictions: WhatIfPredictResponse | null;
  isLoading: boolean;
  error: Error | null;
}

export interface UseWhatIfResult extends WhatIfState {
  startSimulation: (rainfall: number) => void;
  updateRainfall: (rainfall: number) => void;
  resetSimulation: () => void;
  applyPredictions: (points: MonitoringPoint[]) => MonitoringPoint[];
}

const DEBOUNCE_MS = 300;

/**
 * What-if simulation hook with debounced API calls and in-flight request cancellation.
 *
 * Rules:
 * - Never writes to Firestore (what-if is ephemeral)
 * - Debounces predict calls by ~300ms
 * - Cancels in-flight requests when new rainfall value arrives
 * - Handles out_of_range from backend (no predictions shown)
 */
export function useWhatIf(dataSource: DataSource): UseWhatIfResult {
  const [state, setState] = useState<WhatIfState>({
    isActive: false,
    rainfallIntensity: null,
    predictions: null,
    isLoading: false,
    error: null,
  });

  const debounceTimerRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastRequestIdRef = useRef(0);

  const cancelPendingRequest = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  const predict = useCallback(
    (rainfall: number) => {
      cancelPendingRequest();

      const requestId = ++lastRequestIdRef.current;
      setState((prev) => ({ ...prev, isLoading: true, error: null }));

      abortControllerRef.current = new AbortController();

      dataSource
        .predictWhatIf(rainfall)
        .then((response) => {
          // Only apply if this is still the latest request
          if (requestId === lastRequestIdRef.current) {
            setState((prev) => ({
              ...prev,
              predictions: response,
              isLoading: false,
              error: null,
            }));
          }
        })
        .catch((error: unknown) => {
          // Only set error if this is still the latest request and not aborted
          if (
            requestId === lastRequestIdRef.current &&
            error instanceof Error &&
            error.name !== "AbortError"
          ) {
            setState((prev) => ({
              ...prev,
              predictions: null,
              isLoading: false,
              error,
            }));
          }
        });
    },
    [dataSource, cancelPendingRequest],
  );

  const startSimulation = useCallback(
    (rainfall: number) => {
      setState({
        isActive: true,
        rainfallIntensity: rainfall,
        predictions: null,
        isLoading: true,
        error: null,
      });
      predict(rainfall);
    },
    [predict],
  );

  const updateRainfall = useCallback(
    (rainfall: number) => {
      if (!state.isActive) {
        return;
      }

      setState((prev) => ({
        ...prev,
        rainfallIntensity: rainfall,
        isLoading: true,
      }));

      cancelPendingRequest();

      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        predict(rainfall);
      }, DEBOUNCE_MS);
    },
    [state.isActive, predict, cancelPendingRequest],
  );

  const resetSimulation = useCallback(() => {
    cancelPendingRequest();
    setState({
      isActive: false,
      rainfallIntensity: null,
      predictions: null,
      isLoading: false,
      error: null,
    });
  }, [cancelPendingRequest]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cancelPendingRequest();
    };
  }, [cancelPendingRequest]);

  /**
   * Apply what-if predictions to the live points list.
   * Returns a new array with predictions overridden by simulation results.
   */
  const applyPredictions = useCallback(
    (points: MonitoringPoint[]): MonitoringPoint[] => {
      if (!state.isActive || !state.predictions || state.predictions.out_of_range) {
        return points;
      }

      const predictionMap = new Map(
        state.predictions.predictions.map((p) => [p.point_id, p]),
      );

      return points.map((point) => {
        const prediction = predictionMap.get(point.id);
        if (!prediction || !point.latest || !state.predictions) {
          return point;
        }

        // Override only the prediction values, keep metadata like updated_at
        return {
          ...point,
          latest: {
            ...point.latest,
            rainfall_intensity: state.predictions.rainfall_intensity,
            overflow_rate_m3s: prediction.overflow_rate_m3s,
            status: prediction.status,
          },
        };
      });
    },
    [state.isActive, state.predictions],
  );

  return {
    ...state,
    startSimulation,
    updateRainfall,
    resetSimulation,
    applyPredictions,
  };
}
