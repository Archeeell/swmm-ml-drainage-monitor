import { fireEvent, render, screen } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";
import { SimulationBanner } from "@/features/what-if/SimulationBanner";
import { LANGUAGE_STORAGE_KEY, initI18n } from "@/lib/i18n";

function renderBanner(
  rainfallIntensity = 80,
  lang: "en" | "id" = "en",
  onReset = vi.fn(),
) {
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  const testI18n = initI18n(i18next.createInstance());
  return {
    onReset,
    ...render(
      <I18nextProvider i18n={testI18n}>
        <SimulationBanner rainfallIntensity={rainfallIntensity} onReset={onReset} />
      </I18nextProvider>,
    ),
  };
}

describe("SimulationBanner", () => {
  it("renders English banner with visible reset label as accessible name", () => {
    const { onReset } = renderBanner(80, "en");
    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent("Simulation mode active");
    expect(banner).toHaveTextContent(
      "Predictions shown are based on 80 mm/h rainfall intensity, not live data.",
    );

    const resetButton = screen.getByRole("button", { name: "Exit simulation" });
    expect(resetButton).toHaveAttribute("title", "Return to live data");
    fireEvent.click(resetButton);
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("renders Indonesian banner with locale-formatted rainfall and reset label", () => {
    const { onReset } = renderBanner(80.5, "id");
    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent("Mode simulasi aktif");
    expect(banner).toHaveTextContent(
      "Prediksi yang ditampilkan berdasarkan intensitas hujan 80,5 mm/h, bukan data langsung.",
    );

    const resetButton = screen.getByRole("button", {
      name: "Keluar dari simulasi",
    });
    expect(resetButton).toHaveAttribute("title", "Kembali ke data langsung");
    fireEvent.click(resetButton);
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
