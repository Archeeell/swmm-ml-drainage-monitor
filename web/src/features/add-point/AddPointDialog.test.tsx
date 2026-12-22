import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DataSourceError,
  STATIC_PARAM_SPECS,
  createMockDataSource,
  type DataSource,
} from "@/data";
import { AddPointDialog } from "@/features/add-point/AddPointDialog";
import { LANGUAGE_STORAGE_KEY, initI18n } from "@/lib/i18n";

function renderDialog(
  options: {
    lang?: "id" | "en";
    dataSource?: DataSource;
    onClose?: () => void;
    onSuccess?: (point: { id: string }) => void;
    isDesktop?: boolean;
    maxPoints?: number;
    initialCoordinates?: { lat: number; lng: number } | null;
  } = {},
) {
  const {
    lang = "en",
    dataSource = createMockDataSource(),
    onClose = vi.fn(),
    onSuccess = vi.fn(),
    isDesktop = true,
    maxPoints = 20,
    initialCoordinates = null,
  } = options;

  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  const testI18n = initI18n(i18next.createInstance());

  const existingPoints = [
    {
      id: "demo-1",
      name: "[Demo] Point 1",
      lat: -8.665,
      lng: 115.216,
      params: {
        land_slope: 1.2,
        catchment_area: 3.4,
        channel_width: 0.8,
        channel_roughness: 0.025,
        channel_depth: 0.9,
        imperviousness: 70,
      },
      is_active: true,
      is_demo: true,
      is_stub: true,
      created_at: "2026-12-01T00:00:00Z",
    },
  ];

  const result = render(
    <I18nextProvider i18n={testI18n}>
      <AddPointDialog
        open
        onClose={onClose}
        onSuccess={onSuccess}
        dataSource={dataSource}
        existingPoints={existingPoints}
        maxPoints={maxPoints}
        isDesktop={isDesktop}
        initialCoordinates={initialCoordinates}
      />
    </I18nextProvider>,
  );

  return { ...result, dataSource, onClose, onSuccess };
}

function fillValidParameters(lang: "en" | "id" = "en") {
  const values: Record<string, string> = {
    land_slope: "1.5",
    catchment_area: "2.0",
    channel_width: "0.7",
    channel_roughness: "0.025",
    channel_depth: "0.8",
    imperviousness: "65",
  };
  for (const spec of STATIC_PARAM_SPECS) {
    const label = spec.label[lang];
    const input = screen.getByLabelText(new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    fireEvent.change(input, { target: { value: values[spec.key] ?? "" } });
  }
}

describe("AddPointDialog", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders all static parameter fields generated from shared/params.schema.json", () => {
    renderDialog({ lang: "en" });

    for (const spec of STATIC_PARAM_SPECS) {
      expect(
        screen.getByLabelText(
          new RegExp(`^${spec.label.en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
        ),
      ).toBeInTheDocument();
    }
    expect(screen.getByLabelText("Point name")).toBeInTheDocument();
    expect(screen.getByLabelText("Admin passcode")).toBeInTheDocument();
    expect(
      screen.getByRole("application", { name: "Location picker map" }),
    ).toBeInTheDocument();
  });

  it("shows localized field-level errors on empty and out-of-range submission (ID)", async () => {
    renderDialog({ lang: "id" });

    fireEvent.click(screen.getByRole("button", { name: "Simpan titik" }));

    await waitFor(() => {
      expect(screen.getByText("Pilih lokasi pada peta")).toBeInTheDocument();
      expect(screen.getByText("Masukkan nama titik")).toBeInTheDocument();
      expect(screen.getByText("Masukkan kode admin")).toBeInTheDocument();
    });

    const slopeInput = screen.getByLabelText(/Kemiringan lahan/);
    fireEvent.change(slopeInput, { target: { value: "99" } });

    await waitFor(() => {
      expect(
        screen.getByText(/Nilai harus antara 0,1 dan 5,0/),
      ).toBeInTheDocument();
    });
  });

  it("picks coordinates via keyboard Enter on the map and creates a point", async () => {
    const onSuccess = vi.fn();
    renderDialog({ lang: "en", onSuccess });

    const picker = screen.getByRole("application", {
      name: "Location picker map",
    });
    picker.focus();
    fireEvent.keyDown(picker, { key: "Enter" });

    await waitFor(() => {
      expect(screen.getByText(/-8\.6650/)).toBeInTheDocument();
      expect(screen.getByText(/115\.2160/)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Point name"), {
      target: { value: "Jl. Gunung Agung - Test" },
    });
    fillValidParameters("en");
    fireEvent.change(screen.getByLabelText("Admin passcode"), {
      target: { value: "secret123" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save point" }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
    expect(onSuccess).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Jl. Gunung Agung - Test",
      }),
    );
  });

  it("shows localized passcode error when backend rejects with unauthorized", async () => {
    const base = createMockDataSource();
    const unauthorizedSource: DataSource = {
      ...base,
      createPoint: vi.fn().mockRejectedValue(
        new DataSourceError("unauthorized", "bad passcode", undefined, 401),
      ),
    };

    renderDialog({
      lang: "id",
      dataSource: unauthorizedSource,
      initialCoordinates: { lat: -8.665, lng: 115.216 },
    });

    fireEvent.change(screen.getByLabelText("Nama titik"), {
      target: { value: "Titik Uji" },
    });
    fillValidParameters("id");
    fireEvent.change(screen.getByLabelText("Kode admin"), {
      target: { value: "wrong" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Simpan titik" }));

    await waitFor(() => {
      expect(screen.getByText("Kode admin salah")).toBeInTheDocument();
    });
  });

  it("maps backend field validation errors onto schema inputs", async () => {
    const base = createMockDataSource();
    const invalidSource: DataSource = {
      ...base,
      createPoint: vi.fn().mockRejectedValue(
        new DataSourceError(
          "validation_error",
          "invalid",
          { "params.land_slope": "out_of_range" },
          422,
        ),
      ),
    };

    renderDialog({
      lang: "en",
      dataSource: invalidSource,
      initialCoordinates: { lat: -8.665, lng: 115.216 },
    });

    fireEvent.change(screen.getByLabelText("Point name"), {
      target: { value: "Test Point" },
    });
    fillValidParameters("en");
    fireEvent.change(screen.getByLabelText("Admin passcode"), {
      target: { value: "valid-code" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save point" }));

    await waitFor(() => {
      expect(
        screen.getByText(/Value must be between 0\.1 and 5\.0/),
      ).toBeInTheDocument();
    });
  });

  it("blocks saving when point limit is reached", () => {
    renderDialog({ lang: "en", maxPoints: 1 });

    expect(
      screen.getByText("Maximum number of points reached"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save point" })).toBeDisabled();
  });

  it("toggles passcode visibility and accepts Indonesian comma decimals", async () => {
    const onSuccess = vi.fn();
    renderDialog({
      lang: "id",
      onSuccess,
      initialCoordinates: { lat: -8.665, lng: 115.216 },
    });

    const passcodeInput = screen.getByLabelText("Kode admin");
    expect(passcodeInput).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Tampilkan kode" }));
    expect(passcodeInput).toHaveAttribute("type", "text");

    fireEvent.change(screen.getByLabelText("Nama titik"), {
      target: { value: "Titik Koma" },
    });
    fireEvent.change(screen.getByLabelText(/Kemiringan lahan/), {
      target: { value: "1,5" },
    });
    fireEvent.change(screen.getByLabelText(/Luas tangkapan/), {
      target: { value: "2,2" },
    });
    fireEvent.change(screen.getByLabelText(/Lebar saluran/), {
      target: { value: "0,75" },
    });
    fireEvent.change(screen.getByLabelText(/Kekasaran saluran/), {
      target: { value: "0,025" },
    });
    fireEvent.change(screen.getByLabelText(/Kedalaman saluran/), {
      target: { value: "0,85" },
    });
    fireEvent.change(screen.getByLabelText(/Area kedap air/), {
      target: { value: "65" },
    });
    fireEvent.change(passcodeInput, { target: { value: "ok-pass" } });

    fireEvent.click(screen.getByRole("button", { name: "Simpan titik" }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
    expect(onSuccess).toHaveBeenCalledWith(
      expect.objectContaining({
        params: {
          land_slope: 1.5,
          catchment_area: 2.2,
          channel_width: 0.75,
          channel_roughness: 0.025,
          channel_depth: 0.85,
          imperviousness: 65,
        },
      }),
    );
  });

  it("generates inputs, localized labels, units, and range hints dynamically from custom specs", async () => {
    const customSpecs = [
      {
        key: "culvert_diameter",
        label: { en: "Culvert diameter", id: "Diameter gorong-gorong" },
        unit: "m",
        min: 0.5,
        max: 2.5,
        step: 0.25,
      },
      {
        key: "roughness_index",
        label: { en: "Roughness index", id: "Indeks kekasaran" },
        unit: "",
        min: 1,
        max: 10,
        step: 1,
      },
    ] as const;

    const createPoint = vi.fn().mockResolvedValue({
      id: "custom-1",
      point: {
        id: "custom-1",
        name: "Custom Point",
        lat: -8.665,
        lng: 115.216,
        params: {
          land_slope: 1.5,
          catchment_area: 2.0,
          channel_width: 0.7,
          channel_roughness: 0.025,
          channel_depth: 0.8,
          imperviousness: 65,
        },
        is_active: true,
        is_demo: true,
        is_stub: true,
        created_at: "2026-12-01T00:00:00Z",
      },
    });
    const base = createMockDataSource();
    const customSource: DataSource = { ...base, createPoint };
    const onSuccess = vi.fn();

    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, "id");
    const testI18n = initI18n(i18next.createInstance());

    render(
      <I18nextProvider i18n={testI18n}>
        <AddPointDialog
          open
          onClose={vi.fn()}
          onSuccess={onSuccess}
          dataSource={customSource}
          existingPoints={[]}
          isDesktop
          specs={customSpecs}
          initialCoordinates={{ lat: -8.665, lng: 115.216 }}
        />
      </I18nextProvider>,
    );

    expect(
      screen.getByLabelText(/Diameter gorong-gorong/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Indeks kekasaran/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Kemiringan lahan/)).not.toBeInTheDocument();
    expect(screen.getByText("Rentang 0,50–2,50 m")).toBeInTheDocument();
    expect(screen.getByText("Rentang 1–10")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Nama titik"), {
      target: { value: "Titik Kustom" },
    });
    fireEvent.change(screen.getByLabelText(/Diameter gorong-gorong/), {
      target: { value: "3,0" },
    });
    fireEvent.change(screen.getByLabelText(/Indeks kekasaran/), {
      target: { value: "5" },
    });
    fireEvent.change(screen.getByLabelText("Kode admin"), {
      target: { value: "secret" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Simpan titik" }));

    await waitFor(() => {
      expect(
        screen.getByText(/Nilai harus antara 0,50 dan 2,50/),
      ).toBeInTheDocument();
    });
    expect(createPoint).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Diameter gorong-gorong/), {
      target: { value: "1,25" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Simpan titik" }));

    await waitFor(() => {
      expect(createPoint).toHaveBeenCalledWith(
        {
          name: "Titik Kustom",
          lat: -8.665,
          lng: 115.216,
          params: {
            culvert_diameter: 1.25,
            roughness_index: 5,
          },
        },
        "secret",
      );
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it("wires aria-invalid and aria-describedby to hint and error elements for generated fields", async () => {
    renderDialog({ lang: "en" });

    const firstSpec = STATIC_PARAM_SPECS[0];
    expect(firstSpec).toBeDefined();
    if (!firstSpec) return;

    const input = screen.getByLabelText(new RegExp(`^${firstSpec.label.en}`));
    const initialDescribedBy = input.getAttribute("aria-describedby") ?? "";
    expect(initialDescribedBy).toContain("-hint");
    expect(initialDescribedBy).not.toContain("-error");

    fireEvent.click(screen.getByRole("button", { name: "Save point" }));

    await waitFor(() => {
      expect(input).toHaveAttribute("aria-invalid", "true");
    });
    const errorDescribedBy = input.getAttribute("aria-describedby") ?? "";
    const ids = errorDescribedBy.split(/\s+/).filter(Boolean);
    expect(ids.some((id) => id.endsWith("-hint"))).toBe(true);
    expect(ids.some((id) => id.endsWith("-error"))).toBe(true);
    for (const id of ids) {
      expect(document.getElementById(id)).toBeInTheDocument();
    }
  });
});
