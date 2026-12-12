import { fireEvent, render, screen } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vitest";
import {
  PEEK_HEIGHT,
  getSheetHeight,
} from "@/features/point-detail/sheetSnaps";
import { BottomSheet } from "@/features/point-detail/BottomSheet";
import { LANGUAGE_STORAGE_KEY, initI18n } from "@/lib/i18n";

function renderSheet(
  snap: "peek" | "half" | "full",
  onSnapChange = vi.fn(),
  lang: "en" | "id" = "en",
) {
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  const i18n = initI18n(i18next.createInstance());
  return {
    onSnapChange,
    ...render(
      <I18nextProvider i18n={i18n}>
        <BottomSheet
          snap={snap}
          onSnapChange={onSnapChange}
          containerHeight={700}
        >
          <div>Sheet Body</div>
        </BottomSheet>
      </I18nextProvider>,
    ),
  };
}

describe("BottomSheet", () => {
  it("computes peek, half, and full heights from container height", () => {
    expect(getSheetHeight("peek", 700)).toBe(PEEK_HEIGHT);
    expect(getSheetHeight("half", 700)).toBe(350);
    expect(getSheetHeight("full", 700)).toBe(692);
    expect(getSheetHeight("peek", 80)).toBe(80);
  });

  it("cycles snap state on handle click and supports ArrowUp/ArrowDown keys", () => {
    const onSnapChange = vi.fn();
    renderSheet("peek", onSnapChange, "en");

    const handle = screen.getByRole("button", {
      name: "Resize panel: collapsed",
    });

    fireEvent.click(handle);
    expect(onSnapChange).toHaveBeenLastCalledWith("half");

    fireEvent.keyDown(handle, { key: "ArrowUp" });
    expect(onSnapChange).toHaveBeenLastCalledWith("half");

    fireEvent.keyDown(handle, { key: "ArrowDown" });
    expect(onSnapChange).toHaveBeenLastCalledWith("peek");
  });

  it("announces snap labels in Indonesian", () => {
    renderSheet("half", vi.fn(), "id");
    expect(
      screen.getByRole("button", { name: "Ubah ukuran panel: setengah" }),
    ).toBeInTheDocument();
  });
});
