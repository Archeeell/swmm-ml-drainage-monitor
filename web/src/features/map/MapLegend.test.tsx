import { fireEvent, render, screen } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it } from "vitest";
import { MapLegend, MapLegendChip } from "@/features/map/MapLegend";
import { LANGUAGE_STORAGE_KEY, initI18n } from "@/lib/i18n";

const SAMPLE_THRESHOLDS = {
  metric: "overflow_rate_m3s",
  unit: "m3/s",
  warning_from: 0.001,
  flood_from: 0.05,
  provisional: true,
};

function renderWithLang(ui: React.ReactElement, lang: "id" | "en") {
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  const testI18n = initI18n(i18next.createInstance());
  return render(<I18nextProvider i18n={testI18n}>{ui}</I18nextProvider>);
}

describe("MapLegend", () => {
  it("renders all four statuses and threshold ranges in Indonesian", () => {
    renderWithLang(<MapLegend thresholds={SAMPLE_THRESHOLDS} />, "id");

    expect(
      screen.getByRole("heading", { name: "Legenda" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Aman")).toBeInTheDocument();
    expect(screen.getByText("Waspada")).toBeInTheDocument();
    expect(screen.getByText("Banjir")).toBeInTheDocument();
    expect(screen.getByText("Belum ada data")).toBeInTheDocument();
    expect(screen.getByText("< 0,001")).toBeInTheDocument();
    expect(screen.getByText("0,001–0,05")).toBeInTheDocument();
    expect(screen.getByText("≥ 0,05")).toBeInTheDocument();
  });

  it("renders all four statuses and threshold ranges in English", () => {
    renderWithLang(<MapLegend thresholds={SAMPLE_THRESHOLDS} />, "en");

    expect(screen.getByRole("heading", { name: "Legend" })).toBeInTheDocument();
    expect(screen.getByText("Safe")).toBeInTheDocument();
    expect(screen.getByText("Warning")).toBeInTheDocument();
    expect(screen.getByText("Flood")).toBeInTheDocument();
    expect(screen.getByText("No data")).toBeInTheDocument();
    expect(screen.getByText("< 0.001")).toBeInTheDocument();
    expect(screen.getByText("0.001–0.05")).toBeInTheDocument();
    expect(screen.getByText("≥ 0.05")).toBeInTheDocument();
  });

  it("renders full_ratio percentage ranges when metric is full_ratio", () => {
    renderWithLang(
      <MapLegend
        thresholds={{
          metric: "full_ratio",
          unit: "ratio",
          warning_from: 0.7,
          flood_from: 1.0,
          provisional: false,
        }}
      />,
      "id",
    );

    expect(screen.getByText("Rasio penuh saluran, %")).toBeInTheDocument();
    expect(screen.getByText("< 70%")).toBeInTheDocument();
    expect(screen.getByText("70%–100%")).toBeInTheDocument();
    expect(screen.getByText("> 100%")).toBeInTheDocument();
  });

  it("toggles mobile legend chip open and closed", () => {
    let expanded = false;
    renderWithLang(
      <MapLegendChip
        expanded={expanded}
        onExpandedChange={(next) => {
          expanded = next;
        }}
        thresholds={SAMPLE_THRESHOLDS}
      />,
      "en",
    );

    const button = screen.getByRole("button", { name: "Show legend" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    expect(expanded).toBe(true);
  });
});
