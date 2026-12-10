import { fireEvent, render, screen } from "@testing-library/react";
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

describe("App i18n scaffold", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders Indonesian by default and toggles to English with persistence", () => {
    renderApp("id");

    expect(
      screen.getByRole("heading", { name: "Pemantau Luapan Drainase" }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("id");

    const enButton = screen.getByRole("button", {
      name: "Ubah bahasa ke Inggris",
    });
    fireEvent.click(enButton);

    expect(
      screen.getByRole("heading", { name: "Drainage Overflow Monitor" }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en");
  });

  it("merges Tailwind utility classes cleanly", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });
});
