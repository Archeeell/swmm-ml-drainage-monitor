import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  MapContainer,
  Marker,
  TileLayer,
  ZoomControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
import L from "leaflet";
import type { MonitoringPoint } from "@/data";
import {
  BALI_MAX_BOUNDS,
  DEFAULT_MAP_ZOOM,
  DENPASAR_CENTER,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  OSM_TILE_URL,
} from "@/features/map/constants";
import { cn } from "@/lib/utils";

export interface PickedCoords {
  lat: number;
  lng: number;
}

export interface LocationPickerMapProps {
  id: string;
  value: PickedCoords | null;
  invalid?: boolean;
  existingPoints: readonly MonitoringPoint[];
  onPick: (coords: PickedCoords) => void;
  describedBy?: string;
  className?: string;
}

function createPickedIcon(invalid: boolean): L.DivIcon {
  const fillColor = invalid
    ? "var(--color-status-flood)"
    : "var(--color-primary)";
  const ringColor = invalid
    ? "var(--color-status-flood-border)"
    : "var(--color-primary-border)";
  const html = `
    <span class="relative flex size-8 items-center justify-center">
      <span style="background:${ringColor};" class="absolute inset-0 rounded-full opacity-80"></span>
      <span style="background:${fillColor};" class="relative size-4 rounded-full border-2 border-white shadow-sm"></span>
    </span>
  `;
  return L.divIcon({
    html,
    className: "location-picker-pin",
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}

function createContextDotIcon(): L.DivIcon {
  return L.divIcon({
    html: `<span class="block size-2.5 rounded-full border border-white bg-status-unknown opacity-75"></span>`,
    className: "location-picker-context-pin",
    iconSize: [10, 10],
    iconAnchor: [5, 5],
  });
}

const CONTEXT_DOT_ICON = createContextDotIcon();

function MapClickAndRefHandler({
  onPick,
  onMapReady,
}: {
  onPick: (coords: PickedCoords) => void;
  onMapReady: (map: L.Map | null) => void;
}) {
  const map = useMap();

  useEffect(() => {
    onMapReady(map);
    // Re-measure after modal opens so Leaflet renders tiles cleanly.
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 50);
    return () => {
      window.clearTimeout(timer);
      onMapReady(null);
    };
  }, [map, onMapReady]);

  useMapEvents({
    click: (event) => {
      onPick({
        lat: Number(event.latlng.lat.toFixed(6)),
        lng: Number(event.latlng.lng.toFixed(6)),
      });
    },
  });

  return null;
}

export function LocationPickerMap({
  id,
  value,
  invalid = false,
  existingPoints,
  onPick,
  describedBy,
  className,
}: LocationPickerMapProps): ReactNode {
  const { i18n, t } = useTranslation();
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;
  const mapRef = useRef<L.Map | null>(null);
  const attributionHtml = `<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">${t("map.attributionLink")}</a>`;
  const pickedIcon = createPickedIcon(invalid);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    const map = mapRef.current;
    if (!map) return;
    const center = map.getCenter();
    onPick({
      lat: Number(center.lat.toFixed(6)),
      lng: Number(center.lng.toFixed(6)),
    });
  };

  return (
    <div
      id={id}
      tabIndex={0}
      role="application"
      aria-label={t("addPoint.mapLabel")}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      onKeyDown={handleKeyDown}
      className={cn(
        "relative overflow-hidden rounded-lg border bg-bg outline-none focus-visible:ring-2 focus-visible:ring-ring",
        invalid ? "border-status-flood" : "border-input",
        className,
      )}
    >
      <MapContainer
        center={value ? [value.lat, value.lng] : DENPASAR_CENTER}
        zoom={DEFAULT_MAP_ZOOM}
        minZoom={MIN_MAP_ZOOM}
        maxZoom={MAX_MAP_ZOOM}
        maxBounds={BALI_MAX_BOUNDS}
        maxBoundsViscosity={1.0}
        zoomControl={false}
        className="h-full w-full cursor-crosshair"
      >
        <TileLayer
          key={`picker-osm-${activeLanguage}`}
          url={OSM_TILE_URL}
          attribution={t("map.attribution", { source: attributionHtml })}
        />
        <ZoomControl
          key={`picker-zoom-${activeLanguage}`}
          position="topright"
          zoomInTitle={t("map.zoomIn")}
          zoomOutTitle={t("map.zoomOut")}
        />
        <MapClickAndRefHandler
          onPick={onPick}
          onMapReady={(map) => {
            mapRef.current = map;
          }}
        />
        {existingPoints
          .filter((point) => point.is_active)
          .map((point) => (
            <Marker
              key={point.id}
              position={[point.lat, point.lng]}
              icon={CONTEXT_DOT_ICON}
              interactive={false}
              keyboard={false}
            />
          ))}
        {value && (
          <Marker
            position={[value.lat, value.lng]}
            icon={pickedIcon}
            interactive={false}
            keyboard={false}
          />
        )}
      </MapContainer>
    </div>
  );
}
