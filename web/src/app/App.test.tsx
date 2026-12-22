import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/App";
import {
  createApiWarmTracker,
  createMockDataSource,
  type DataSource,
  type MonitoringPoint,
} from "@/data";
import { LANGUAGE_STORAGE_KEY, initI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function renderApp(initialLang = "id", dataSource?: DataSource) {
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, initialLang);
  const testI18n = initI18n(i18next.createInstance());
  return render(
    <I18nextProvider i18n={testI18n}>
      <App dataSource={dataSource} />
    </I18nextProvider>,
  );
}

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: width,
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: query === "(min-width: 1024px)" ? width >= 1024 : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe("App dashboard M1-01..M1-04", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setViewportWidth(1280);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders map, demo badge, legend, and toggles language ID <-> EN", async () => {
    renderApp("id", createMockDataSource());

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
    expect(screen.getByText("Pilih titik pada peta")).toBeInTheDocument();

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
    expect(screen.getByText("Select a point on the map")).toBeInTheDocument();
    expect(screen.getAllByText("Demo data").length).toBeGreaterThan(0);
  });

  it("opens point detail in desktop side panel on marker click, shows stale/unknown states, and closes", async () => {
    renderApp("en", createMockDataSource());

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: /Jl\. Hayam Wuruk - Renon, /i,
        }),
      ).toBeInTheDocument();
    });

    const stalePin = screen.getByRole("button", {
      name: /Jl\. Hayam Wuruk - Renon, /i,
    });
    fireEvent.click(stalePin);

    const sidePanel = screen.getByRole("complementary", {
      name: "Monitoring point details",
    });
    expect(sidePanel).toContainElement(
      screen.getByRole("heading", {
        name: "[Demo] Jl. Hayam Wuruk - Renon",
      }),
    );
    expect(screen.getByText("Stale data")).toBeInTheDocument();
    expect(screen.getByText("Land slope")).toBeInTheDocument();
    expect(
      screen.getByText("Channel roughness (Manning n)"),
    ).toBeInTheDocument();

    const sanurPin = screen.getByRole("button", {
      name: /Jl\. Bypass Ngurah Rai - Sanur, No data/i,
    });
    expect(sanurPin).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(sanurPin);
    expect(sanurPin).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("No reading yet")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Close point details" }),
    );
    expect(screen.getByText("Select a point on the map")).toBeInTheDocument();
  });

  it("opens point detail in mobile bottom sheet when viewport is 375px", async () => {
    setViewportWidth(375);
    renderApp("id");

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: /Jl\. Imam Bonjol - Tukad Badung, /i,
        }),
      ).toBeInTheDocument();
    });

    const sheet = screen.getByRole("region", { name: "Panel detail titik" });
    expect(sheet).toHaveAttribute("data-snap", "peek");

    fireEvent.click(
      screen.getByRole("button", {
        name: /Jl\. Imam Bonjol - Tukad Badung, /i,
      }),
    );

    expect(sheet).toHaveAttribute("data-snap", "half");
    expect(
      screen.getByRole("heading", {
        name: "[Demo] Jl. Imam Bonjol - Tukad Badung",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Kemiringan lahan")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tutup detail titik" }));
    expect(sheet).toHaveAttribute("data-snap", "peek");
  });

  it("renders loading, empty, and error states with retry for map and panel", async () => {
    const baseMock = createMockDataSource();

    // Loading state (subscription never emits immediately)
    const loadingSource: DataSource = {
      ...baseMock,
      subscribePoints: () => () => {},
      getApiMeta: () => new Promise(() => {}),
    };
    const loadingView = renderApp("en", loadingSource);
    expect(screen.getByText("Loading map...")).toBeInTheDocument();
    expect(screen.getByText("Loading point details...")).toBeInTheDocument();
    loadingView.unmount();

    // Empty state (0 points)
    const emptySource: DataSource = {
      ...baseMock,
      subscribePoints: (onData) => {
        onData([]);
        return () => {};
      },
    };
    const emptyView = renderApp("id", emptySource);
    await waitFor(() => {
      expect(
        screen.getByText("Belum ada titik pantau di peta"),
      ).toBeInTheDocument();
      expect(screen.getByText("Belum ada titik pantau")).toBeInTheDocument();
    });
    emptyView.unmount();

    // Error state -> Retry recovers
    let attempt = 0;
    const errorThenRecoverSource: DataSource = {
      ...baseMock,
      subscribePoints: (onData, onError) => {
        attempt += 1;
        if (attempt === 1) {
          onError?.(new Error("Firestore offline"));
          return () => {};
        }
        return baseMock.subscribePoints(onData, onError);
      },
      getApiMeta: vi.fn(() => baseMock.getApiMeta()),
    };

    renderApp("en", errorThenRecoverSource);

    await waitFor(() => {
      expect(screen.getByText("Map data unavailable")).toBeInTheDocument();
      expect(screen.getAllByText("Data unavailable").length).toBeGreaterThan(0);
    });

    const retryButtons = screen.getAllByRole("button", { name: "Retry" });
    expect(retryButtons.length).toBe(2);
    const firstRetry = retryButtons[0];
    expect(firstRetry).toBeDefined();
    if (firstRetry) {
      fireEvent.click(firstRetry);
    }

    await waitFor(() => {
      expect(screen.queryByText("Map data unavailable")).not.toBeInTheDocument();
      expect(screen.getByText("Select a point on the map")).toBeInTheDocument();
    });
  });

  it("shows ServerWakingBanner during cold start without blocking the live map and allows manual retry", async () => {
    vi.useFakeTimers();
    const tracker = createApiWarmTracker({ wakingThresholdMs: 3000 });
    const coldMock = createMockDataSource({
      coldStartMs: 0,
      coldStartFailAttempts: 4,
      apiWarmTracker: tracker,
      apiRetry: {
        maxAttempts: 4,
        baseDelayMs: 1200,
        maxDelayMs: 1200,
        jitterRatio: 0,
      },
    });

    renderApp("en", coldMock);

    // Live map points are visible immediately even while API is retrying
    expect(
      screen.getByRole("button", {
        name: /Jl\. Imam Bonjol - Tukad Badung, /i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Server is waking up, retrying automatically…"),
    ).not.toBeInTheDocument();

    // After 3 seconds of pending/retrying, waking banner appears
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Server is waking up, retrying automatically…",
    );

    // Exhaust remaining retry attempts (total 3 * 1200ms = 3600ms)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not reach the server. Please try again.",
    );

    // Clicking Try again retries getApiMeta and recovers (since remainingFailAttempts === 0)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      await Promise.resolve();
    });
    expect(
      screen.queryByText("Could not reach the server. Please try again."),
    ).not.toBeInTheDocument();
  });

  it("opens Add Point dialog, creates a point, and selects the new pin", async () => {
    renderApp("en", createMockDataSource());

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Add monitoring point" }),
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Add monitoring point" }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const picker = screen.getByRole("application", {
      name: "Location picker map",
    });
    picker.focus();
    fireEvent.keyDown(picker, { key: "Enter" });

    fireEvent.change(screen.getByLabelText("Point name"), {
      target: { value: "Jl. Nangka Selatan - Test" },
    });
    fireEvent.change(screen.getByLabelText(/^Land slope/), {
      target: { value: "1.2" },
    });
    fireEvent.change(screen.getByLabelText(/^Catchment area/), {
      target: { value: "2.5" },
    });
    fireEvent.change(screen.getByLabelText(/^Channel width/), {
      target: { value: "0.8" },
    });
    fireEvent.change(screen.getByLabelText(/^Channel roughness/), {
      target: { value: "0.025" },
    });
    fireEvent.change(screen.getByLabelText(/^Channel depth/), {
      target: { value: "0.9" },
    });
    fireEvent.change(screen.getByLabelText(/^Impervious area/), {
      target: { value: "70" },
    });
    fireEvent.change(screen.getByLabelText("Admin passcode"), {
      target: { value: "admin-ok" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save point" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(
      screen.getByRole("heading", { name: "Jl. Nangka Selatan - Test" }),
    ).toBeInTheDocument();
  });

  it("merges Tailwind utility classes cleanly", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });
});

// Keep unused type import check clean if MonitoringPoint is needed later
export type { MonitoringPoint };
