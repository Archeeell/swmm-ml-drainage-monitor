import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createMockDataSource,
  type DataSource,
  type WhatIfPredictResponse,
} from "@/data";
import { useWhatIf } from "@/features/what-if/useWhatIf";

function makeResponse(rainfall: number): WhatIfPredictResponse {
  return {
    rainfall_intensity: rainfall,
    out_of_range: false,
    model: { kind: "stub", version: "stub-0", is_stub: true },
    computed_at: "2026-12-16T00:00:00Z",
    predictions: [
      {
        point_id: "demo-denpasar-01",
        overflow_rate_m3s: rainfall / 1000,
        status: rainfall >= 50 ? "flood" : "warning",
      },
    ],
  };
}

describe("useWhatIf", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps last successful prediction visible while a new debounced request is pending/waking", async () => {
    vi.useFakeTimers();
    const base = createMockDataSource();
    let resolveSecond: ((value: WhatIfPredictResponse) => void) | null = null;
    const predictWhatIf = vi
      .fn<DataSource["predictWhatIf"]>()
      .mockResolvedValueOnce(makeResponse(50))
      .mockImplementationOnce(
        () =>
          new Promise<WhatIfPredictResponse>((resolve) => {
            resolveSecond = resolve;
          }),
      );

    const ds: DataSource = { ...base, predictWhatIf };
    const { result } = renderHook(() => useWhatIf(ds));

    await act(async () => {
      result.current.startSimulation(50);
      await Promise.resolve();
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.predictions?.rainfall_intensity).toBe(50);

    act(() => {
      result.current.updateRainfall(90);
    });

    // While debouncing and then waiting for the slow backend, 50 mm/h result stays visible
    expect(result.current.isLoading).toBe(true);
    expect(result.current.predictions?.rainfall_intensity).toBe(50);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(predictWhatIf).toHaveBeenCalledTimes(2);
    expect(result.current.isLoading).toBe(true);
    expect(result.current.predictions?.rainfall_intensity).toBe(50);

    await act(async () => {
      resolveSecond?.(makeResponse(90));
      await Promise.resolve();
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.predictions?.rainfall_intensity).toBe(90);
  });

  it("cancels in-flight predict requests when slider changes and on unmount", async () => {
    vi.useFakeTimers();
    const base = createMockDataSource();
    const signals: AbortSignal[] = [];

    const predictWhatIf = vi.fn<DataSource["predictWhatIf"]>(
      (_rainfall, _pointIds, options) => {
        if (options?.signal) {
          signals.push(options.signal);
        }
        return new Promise<WhatIfPredictResponse>(() => {});
      },
    );

    const ds: DataSource = { ...base, predictWhatIf };
    const { result, unmount } = renderHook(() => useWhatIf(ds));

    act(() => {
      result.current.startSimulation(50);
    });
    expect(signals).toHaveLength(1);
    expect(signals[0]?.aborted).toBe(false);

    // Slider changes -> cancels previous in-flight request
    act(() => {
      result.current.updateRainfall(75);
    });
    expect(signals[0]?.aborted).toBe(true);

    // Debounce fires second request
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(signals).toHaveLength(2);
    expect(signals[1]?.aborted).toBe(false);

    // Unmount cancels remaining in-flight request
    unmount();
    expect(signals[1]?.aborted).toBe(true);
  });
});
