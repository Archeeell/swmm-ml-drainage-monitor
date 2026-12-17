import { useSyncExternalStore } from "react";
import type { DataSource } from "@/data/DataSource";
import {
  getDataSourceWarmTracker,
  type ApiWarmState,
} from "@/data/apiRetry";

/**
 * Subscribe to the shared API cold-start state (`idle | waking | ready | failed`)
 * for the given data source. Live Firestore map reads are independent and never
 * affected by this state.
 */
export function useApiWarmState(dataSource?: DataSource): ApiWarmState {
  const tracker = getDataSourceWarmTracker(dataSource);
  return useSyncExternalStore(
    (listener) => tracker.subscribe(listener),
    () => tracker.getSnapshot(),
    () => "idle",
  );
}
