import "leaflet/dist/leaflet.css";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  MapContainer,
  TileLayer,
  ZoomControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
import type { MonitoringPoint } from "@/data";
import {
  BALI_MAX_BOUNDS,
  DEFAULT_MAP_ZOOM,
  DENPASAR_CENTER,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  OSM_TILE_URL,
} from "@/features/map/constants";
import { DrainageMarker } from "@/features/map/DrainageMarker";
import { cn } from "@/lib/utils";

export interface DrainageMapProps {
  points: readonly MonitoringPoint[];
  selectedPointId: string | null;
  onSelectPoint: (pointId: string | null) => void;
  className?: string;
}

function MapInteractionController({
  selectedPoint,
  onBackgroundClick,
}: {
  selectedPoint: MonitoringPoint | null;
  onBackgroundClick: () => void;
}) {
  const map = useMap();

  useMapEvents({
    click: () => {
      onBackgroundClick();
    },
  });

  useEffect(() => {
    if (!selectedPoint) return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    map.panInside([selectedPoint.lat, selectedPoint.lng], {
      padding: [48, 48],
      animate: !prefersReducedMotion,
    });
  }, [map, selectedPoint]);

  return null;
}

export function DrainageMap({
  points,
  selectedPointId,
  onSelectPoint,
  className,
}: DrainageMapProps) {
  const { i18n, t } = useTranslation();
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;

  const activePoints = useMemo(
    () => points.filter((point) => point.is_active),
    [points],
  );

  const selectedPoint = useMemo(
    () => activePoints.find((point) => point.id === selectedPointId) ?? null,
    [activePoints, selectedPointId],
  );

  const attributionHtml = useMemo(() => {
    const osmLink = `<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">${t("map.attributionLink")}</a>`;
    return t("map.attribution", { source: osmLink });
  }, [t]);

  return (
    <div
      role="region"
      aria-label={t("map.label")}
      className={cn("relative isolate h-full w-full bg-bg", className)}
    >
      <MapContainer
        center={DENPASAR_CENTER}
        zoom={DEFAULT_MAP_ZOOM}
        minZoom={MIN_MAP_ZOOM}
        maxZoom={MAX_MAP_ZOOM}
        maxBounds={BALI_MAX_BOUNDS}
        maxBoundsViscosity={1.0}
        zoomControl={false}
        className="h-full w-full"
      >
        <TileLayer
          key={`osm-${activeLanguage}`}
          url={OSM_TILE_URL}
          attribution={attributionHtml}
        />
        <ZoomControl
          key={`zoom-${activeLanguage}`}
          position="topright"
          zoomInTitle={t("map.zoomIn")}
          zoomOutTitle={t("map.zoomOut")}
        />
        <MapInteractionController
          selectedPoint={selectedPoint}
          onBackgroundClick={() => {
            onSelectPoint(null);
          }}
        />
        {activePoints.map((point) => (
          <DrainageMarker
            key={point.id}
            point={point}
            selected={point.id === selectedPointId}
            onSelect={(id) => {
              onSelectPoint(id);
            }}
          />
        ))}
      </MapContainer>
    </div>
  );
}
