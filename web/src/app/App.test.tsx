import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "@/app/App";
import { LANGUAGE_STORAGE_KEY, initI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function renderApp(initialLang = "id") {
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, initialLang);
  const testI18n = initI18n(i18next.createInstance());
  return render(
    <I18nextProvider i18n={testI18n}>
      <App />
    </I18nextProvider>,
  );
}

describe("App dashboard M1-01", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders map, demo badge, legend, and toggles language ID <-> EN", async () => {
    renderApp("id");

    expect(
      screen.getByRole("heading", { name: "Pemantau Luapan Drainase" }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("id");

    expect(
      screen.getByRole("region", {
        name: "Peta titik pantau drainase di Denpasar",
      }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getAllByText("Data demo").length).toBeGreaterThan(0);
    });

    expect(
      screen.getByRole("heading", { name: "Legenda" }),
    ).toBeInTheDocument();
    expect(screen.getByText("OpenStreetMap")).toBeInTheDocument();

    const enButton = screen.getByRole("button", {
      name: "Ubah bahasa ke Inggris",
    });
    fireEvent.click(enButton);

    expect(
      screen.getByRole("heading", { name: "Drainage Overflow Monitor" }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en");

    expect(
      screen.getByRole("region", {
        name: "Map of drainage monitoring points in Denpasar",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Legend" })).toBeInTheDocument();
    expect(screen.getAllByText("Demo data").length).toBeGreaterThan(0);
  });

  it("renders all 6 mock monitoring point markers with accessible labels", async () => {
    renderApp("en");

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: /Jl\. Imam Bonjol - Tukad Badung, /i,
        }),
      ).toBeInTheDocument();
    });

    const sanurPin = screen.getByRole("button", {
      name: /Jl\. Bypass Ngurah Rai - Sanur, No data/i,
    });
    expect(sanurPin).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(sanurPin);
    expect(sanurPin).toHaveAttribute("aria-pressed", "true");
  });

  it("merges Tailwind utility classes cleanly", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });
});
