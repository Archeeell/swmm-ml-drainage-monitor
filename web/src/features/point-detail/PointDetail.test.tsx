import { fireEvent, render, screen } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";
import {
  createMockDataSource,
  STATIC_PARAM_SPECS,
  type MonitoringPoint,
} from "@/data";
import { PointDetail } from "@/features/point-detail/PointDetail";
import { LANGUAGE_STORAGE_KEY, initI18n } from "@/lib/i18n";

const BASE_NOW = new Date("2026-12-12T08:00:00Z");

const SAMPLE_LATEST = {
  rainfall_intensity: 24.5,
  overflow_rate_m3s: 0.015,
  status: "warning" as const,
  updated_at: "2026-12-12T07:30:00Z",
  model_version: "stub-0",
  is_stub: true,
};

const SAMPLE_POINT: MonitoringPoint = {
  id: "demo-denpasar-01",
  name: "[Demo] Jl. Imam Bonjol - Tukad Badung",
  lat: -8.6705,
  lng: 115.1972,
  params: {
    land_slope: 1.4,
    catchment_area: 2.2,
    channel_width: 1.2,
    channel_roughness: 0.025,
    channel_depth: 1.1,
    imperviousness: 68,
  },
  is_active: true,
  is_demo: true,
  is_stub: true,
  created_at: "2026-12-05T08:00:00Z",
  latest: SAMPLE_LATEST,
};

function renderDetail(
  point: MonitoringPoint,
  lang: "en" | "id" = "en",
  variant: "panel" | "sheet" = "panel",
  sheetSnap: "peek" | "half" | "full" = "half",
  onClose = vi.fn(),
) {
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  const i18n = initI18n(i18next.createInstance());
  const dataSource = createMockDataSource({ now: () => BASE_NOW });
  return render(
    <I18nextProvider i18n={i18n}>
      <PointDetail
        point={point}
        thresholds={{
          metric: "overflow_rate_m3s",
          unit: "m3/s",
          warning_from: 0.001,
          flood_from: 0.05,
          provisional: true,
        }}
        dataSource={dataSource}
        variant={variant}
        sheetSnap={sheetSnap}
        onClose={onClose}
        now={BASE_NOW}
      />
    </I18nextProvider>,
  );
}

describe("PointDetail", () => {
  it("renders all schema parameters, coordinates, status, WITA time, and demo badge in EN and ID", () => {
    renderDetail(SAMPLE_POINT, "en", "panel");

    expect(
      screen.getByRole("heading", { name: SAMPLE_POINT.name }),
    ).toBeInTheDocument();
    expect(screen.getByText("-8.6705, 115.1972")).toBeInTheDocument();
    expect(screen.getByText("Warning")).toBeInTheDocument();
    expect(screen.getByText("Demo data")).toBeInTheDocument();
    expect(screen.getByText("0.015")).toBeInTheDocument();
    expect(screen.getByText("15:30 WITA")).toBeInTheDocument();
    expect(screen.queryByText("Stale data")).not.toBeInTheDocument();

    for (const spec of STATIC_PARAM_SPECS) {
      expect(screen.getByText(spec.label.en)).toBeInTheDocument();
    }

    const { unmount } = renderDetail(SAMPLE_POINT, "id", "panel");
    expect(screen.getByText("-8,6705, 115,1972")).toBeInTheDocument();
    expect(screen.getByText("Waspada")).toBeInTheDocument();
    expect(screen.getByText("Data demo")).toBeInTheDocument();
    expect(screen.getByText("15.30 WITA")).toBeInTheDocument();
    for (const spec of STATIC_PARAM_SPECS) {
      expect(screen.getByText(spec.label.id)).toBeInTheDocument();
    }
    unmount();
  });

  it("shows stale badge when the latest reading is older than 3 hours", () => {
    const stalePoint: MonitoringPoint = {
      ...SAMPLE_POINT,
      latest: {
        ...SAMPLE_LATEST,
        updated_at: "2026-12-12T04:00:00Z", // 4 hours before BASE_NOW
      },
    };

    renderDetail(stalePoint, "en", "panel");
    expect(screen.getByText("Stale data")).toBeInTheDocument();

    renderDetail(stalePoint, "id", "sheet", "half");
    expect(screen.getByText("Data kedaluwarsa")).toBeInTheDocument();
  });

  it("renders unknown status and empty reading fallback when latest is missing", () => {
    const unknownPoint: MonitoringPoint = {
      ...SAMPLE_POINT,
      latest: undefined,
    };

    renderDetail(unknownPoint, "en", "panel");
    expect(screen.getByText("No data")).toBeInTheDocument();
    expect(screen.getByText("No reading yet")).toBeInTheDocument();
    expect(
      screen.getByText("No prediction for this point yet"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Stale data")).not.toBeInTheDocument();
  });

  it("calls onClose from both panel back button and sheet close button", () => {
    const onPanelClose = vi.fn();
    renderDetail(SAMPLE_POINT, "en", "panel", "half", onPanelClose);
    fireEvent.click(screen.getByRole("button", { name: "Close point details" }));
    expect(onPanelClose).toHaveBeenCalledTimes(1);

    const onSheetClose = vi.fn();
    renderDetail(SAMPLE_POINT, "id", "sheet", "peek", onSheetClose);
    fireEvent.click(screen.getByRole("button", { name: "Tutup detail titik" }));
    expect(onSheetClose).toHaveBeenCalledTimes(1);
  });
});
