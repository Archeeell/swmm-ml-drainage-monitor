import { fireEvent, render, screen } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";
import { ServerWakingBanner } from "@/components/ServerWakingBanner";
import type { ApiWarmState } from "@/data";
import { LANGUAGE_STORAGE_KEY, initI18n } from "@/lib/i18n";

function renderBanner(
  status: ApiWarmState,
  lang: "en" | "id" = "en",
  onRetry = vi.fn(),
) {
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  const testI18n = initI18n(i18next.createInstance());
  return {
    onRetry,
    ...render(
      <I18nextProvider i18n={testI18n}>
        <ServerWakingBanner status={status} onRetry={onRetry} />
      </I18nextProvider>,
    ),
  };
}

describe("ServerWakingBanner", () => {
  it("renders nothing when status is idle or ready", () => {
    const idleView = renderBanner("idle");
    expect(idleView.container).toBeEmptyDOMElement();
    idleView.unmount();

    const readyView = renderBanner("ready");
    expect(readyView.container).toBeEmptyDOMElement();
  });

  it("renders informational waking banner with role=status and aria-live=polite in EN and ID", () => {
    const enView = renderBanner("waking", "en");
    const enBanner = screen.getByRole("status");
    expect(enBanner).toHaveAttribute("aria-live", "polite");
    expect(enBanner).toHaveTextContent(
      "Server is waking up, retrying automatically…",
    );
    enView.unmount();

    renderBanner("waking", "id");
    const idBanner = screen.getByRole("status");
    expect(idBanner).toHaveAttribute("aria-live", "polite");
    expect(idBanner).toHaveTextContent(
      "Server sedang bangun, mencoba lagi otomatis…",
    );
  });

  it("renders error banner with manual Try again button when failed", () => {
    const { onRetry } = renderBanner("failed", "en");
    const alertBanner = screen.getByRole("alert");
    expect(alertBanner).toHaveTextContent(
      "Could not reach the server. Please try again.",
    );

    const retryButton = screen.getByRole("button", { name: "Try again" });
    fireEvent.click(retryButton);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("renders Indonesian failed banner and Coba lagi button", () => {
    const { onRetry } = renderBanner("failed", "id");
    const alertBanner = screen.getByRole("alert");
    expect(alertBanner).toHaveTextContent(
      "Tidak dapat menghubungi server. Silakan coba lagi.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
