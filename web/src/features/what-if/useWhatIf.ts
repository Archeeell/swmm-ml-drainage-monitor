import { useCallback, useEffect, useRef, useState } from "react";
import { isAbortError } from "@/data/apiRetry";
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
  retry: () => void;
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
 * - Cancels in-flight requests on unmount and when the slider value changes
 * - Keeps the last successful predictions visible while pending/waking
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

  const isActiveRef = useRef(false);
  const rainfallRef = useRef<number | null>(null);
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
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setState((prev) => ({ ...prev, isLoading: true, error: null }));

      dataSource
        .predictWhatIf(rainfall, undefined, { signal: controller.signal })
        .then((response) => {
          if (requestId === lastRequestIdRef.current) {
            abortControllerRef.current = null;
            setState((prev) => ({
              ...prev,
              predictions: response,
              isLoading: false,
              error: null,
            }));
          }
        })
        .catch((error: unknown) => {
          if (
            requestId === lastRequestIdRef.current &&
            !controller.signal.aborted &&
            !isAbortError(error)
          ) {
            abortControllerRef.current = null;
            const normalized =
              error instanceof Error ? error : new Error("Prediction failed");
            setState((prev) => ({
              ...prev,
              isLoading: false,
              error: normalized,
            }));
          }
        });
    },
    [dataSource, cancelPendingRequest],
  );

  const scheduleDebouncedPredict = useCallback(
    (rainfall: number) => {
      cancelPendingRequest();
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        predict(rainfall);
      }, DEBOUNCE_MS);
    },
    [cancelPendingRequest, predict],
  );

  const startSimulation = useCallback(
    (rainfall: number) => {
      isActiveRef.current = true;
      rainfallRef.current = rainfall;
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
      if (!isActiveRef.current) {
        return;
      }

      rainfallRef.current = rainfall;
      setState((prev) => ({
        ...prev,
        rainfallIntensity: rainfall,
        isLoading: true,
        error: null,
      }));

      scheduleDebouncedPredict(rainfall);
    },
    [scheduleDebouncedPredict],
  );

  const retry = useCallback(() => {
    if (!isActiveRef.current || rainfallRef.current === null) {
      return;
    }
    predict(rainfallRef.current);
  }, [predict]);

  const resetSimulation = useCallback(() => {
    isActiveRef.current = false;
    rainfallRef.current = null;
    lastRequestIdRef.current += 1;
    cancelPendingRequest();
    setState({
      isActive: false,
      rainfallIntensity: null,
      predictions: null,
      isLoading: false,
      error: null,
    });
  }, [cancelPendingRequest]);

  // Cancel pending timers and in-flight requests on unmount
  useEffect(() => {
    return () => {
      lastRequestIdRef.current += 1;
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
            prediction_state: prediction.prediction_state ?? undefined,
            priority_order: prediction.priority_order ?? undefined,
            junctions: prediction.junctions ?? undefined,
            rain_summary: prediction.rain_summary ?? undefined,
            out_of_range_features:
              prediction.out_of_range_features ?? undefined,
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
    retry,
    resetSimulation,
    applyPredictions,
  };
}
