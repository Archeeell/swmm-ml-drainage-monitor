import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";
import {
  createMockDataSource,
  type DataSource,
  type HistoryRange,
  type Reading,
  type ThresholdsConfig,
} from "@/data";
import { HistoryChart } from "@/features/history/HistoryChart";
import { LANGUAGE_STORAGE_KEY, initI18n } from "@/lib/i18n";

const NOW = new Date("2026-12-13T08:00:00Z");
const POINT_ID = "demo-denpasar-01";

const THRESHOLDS: ThresholdsConfig = {
  metric: "overflow_rate_m3s",
  unit: "m3/s",
  warning_from: 0.001,
  flood_from: 0.05,
  provisional: true,
};

function buildSource(
  getReadings: (pointId: string, range: HistoryRange) => Promise<Reading[]>,
): DataSource {
  const base = createMockDataSource({ now: () => NOW });
  return { ...base, getReadings };
}

function renderChart(source: DataSource, language: "en" | "id" = "en") {
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  const testI18n = initI18n(i18next.createInstance());
  return render(
    <I18nextProvider i18n={testI18n}>
      <HistoryChart
        pointId={POINT_ID}
        thresholds={THRESHOLDS}
        dataSource={source}
        variant="panel"
      />
    </I18nextProvider>,
  );
}

describe("HistoryChart", () => {
  it("renders the 24 h history, threshold legend, and range selector in English", async () => {
    const base = createMockDataSource({ now: () => NOW });
    const getReadings = vi.fn((pointId: string, range: HistoryRange) =>
      base.getReadings(pointId, range),
    );
    const source: DataSource = { ...base, getReadings };

    renderChart(source, "en");

    expect(
      screen.getByRole("heading", { name: "Overflow history" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "History time range" }),
    ).toBeInTheDocument();

    await screen.findByRole("img", { name: /readings from/ });
    expect(screen.getByText(/Warning 0\.001 m3\/s/)).toBeInTheDocument();
    expect(screen.getByText(/Flood 0\.050 m3\/s/)).toBeInTheDocument();

    const sevenDays = screen.getByRole("button", { name: "7 d" });
    expect(sevenDays).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(sevenDays);

    await waitFor(() => {
      expect(getReadings).toHaveBeenLastCalledWith(POINT_ID, "7d");
    });
    expect(sevenDays).toHaveAttribute("aria-pressed", "true");
    await screen.findByRole("img", { name: /readings from/ });
  });

  it("renders Indonesian labels and formatted threshold values", async () => {
    const base = createMockDataSource({ now: () => NOW });
    const source: DataSource = {
      ...base,
      getReadings: (pointId, range) => base.getReadings(pointId, range),
    };

    renderChart(source, "id");

    expect(
      screen.getByRole("heading", { name: "Riwayat luapan" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "24 jam" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await screen.findByRole("img", { name: /pembacaan dari/ });
    expect(screen.getByText(/Waspada 0,001 m3\/s/)).toBeInTheDocument();
    expect(screen.getByText(/Banjir 0,050 m3\/s/)).toBeInTheDocument();
  });

  it("shows the empty state when the range has no readings", async () => {
    const source = buildSource(() => Promise.resolve([]));

    renderChart(source, "en");
    expect(
      await screen.findByText("No readings in this period"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "History appears here after the worker records readings for this point.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows an error state and recovers on retry", async () => {
    const base = createMockDataSource({ now: () => NOW });
    let attempt = 0;
    const getReadings = vi.fn((pointId: string, range: HistoryRange) => {
      attempt += 1;
      if (attempt === 1) {
        return Promise.reject(new Error("readings unavailable"));
      }
      return base.getReadings(pointId, range);
    });
    const source: DataSource = { ...base, getReadings };

    renderChart(source, "en");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("History unavailable")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByRole("img", { name: /readings from/ });
    expect(getReadings).toHaveBeenCalledTimes(2);
  });

  it("shows a loading status while readings are pending", () => {
    const source = buildSource(() => new Promise(() => {}));

    renderChart(source, "en");
    expect(screen.getByText("Loading history...")).toBeInTheDocument();
  });
});
