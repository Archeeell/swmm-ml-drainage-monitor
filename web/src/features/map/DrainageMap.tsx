import "leaflet/dist/leaflet.css";
import { CloudOff, LoaderCircle, MapPinOff, RefreshCw } from "lucide-react";
import { useEffect, useMemo, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import {
  MapContainer,
  TileLayer,
  ZoomControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { Button } from "@/components/ui/button";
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
import { usePrefersReducedMotion } from "@/lib/hooks";
import { cn } from "@/lib/utils";

export interface DrainageMapProps {
  points: readonly MonitoringPoint[];
  selectedPointId: string | null;
  onSelectPoint: (pointId: string | null) => void;
  isLoading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
  panPaddingTopLeft?: [number, number];
  panPaddingBottomRight?: [number, number];
  className?: string;
  style?: CSSProperties;
}

function MapInteractionController({
  selectedPoint,
  onBackgroundClick,
  paddingTopLeft,
  paddingBottomRight,
}: {
  selectedPoint: MonitoringPoint | null;
  onBackgroundClick: () => void;
  paddingTopLeft: [number, number];
  paddingBottomRight: [number, number];
}) {
  const map = useMap();
  const prefersReducedMotion = usePrefersReducedMotion();

  useMapEvents({
    click: () => {
      onBackgroundClick();
    },
  });

  useEffect(() => {
    if (!selectedPoint) return;

    map.panInside([selectedPoint.lat, selectedPoint.lng], {
      paddingTopLeft,
      paddingBottomRight,
      animate: !prefersReducedMotion,
    });
  }, [
    map,
    selectedPoint,
    paddingTopLeft,
    paddingBottomRight,
    prefersReducedMotion,
  ]);

  return null;
}

export function DrainageMap({
  points,
  selectedPointId,
  onSelectPoint,
  isLoading = false,
  error = null,
  onRetry,
  panPaddingTopLeft = [48, 48],
  panPaddingBottomRight = [48, 48],
  className,
  style,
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

  const isEmpty = !isLoading && error === null && activePoints.length === 0;

  return (
    <div
      role="region"
      aria-label={t("map.label")}
      style={style}
      className={cn(
        "drainage-map-shell relative isolate h-full w-full bg-bg",
        className,
      )}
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
          paddingTopLeft={panPaddingTopLeft}
          paddingBottomRight={panPaddingBottomRight}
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

      {isLoading && (
        <div
          role="status"
          className="absolute inset-0 z-10 flex items-center justify-center bg-bg/55 p-4 pb-28 lg:pr-[404px] lg:pb-4"
        >
          <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-float">
            <LoaderCircle
              aria-hidden="true"
              className="size-4 shrink-0 animate-spin text-primary"
            />
            <span>{t("map.loading")}</span>
          </div>
        </div>
      )}

      {!isLoading && error !== null && (
        <div
          role="alert"
          className="absolute inset-0 z-10 flex items-center justify-center bg-bg/70 p-4 pb-28 lg:pr-[404px] lg:pb-4"
        >
          <div className="flex max-w-xs flex-col items-center rounded-xl border border-border bg-card p-5 text-center shadow-float">
            <span className="grid size-11 place-items-center rounded-full bg-status-flood-soft text-status-flood">
              <CloudOff aria-hidden="true" className="size-5" />
            </span>
            <p className="mt-3 text-sm font-semibold text-foreground">
              {t("map.errorTitle")}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("map.errorBody")}
            </p>
            {onRetry && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRetry}
                className="mt-4"
              >
                <RefreshCw aria-hidden="true" className="size-3.5" />
                {t("common.retry")}
              </Button>
            )}
          </div>
        </div>
      )}

      {isEmpty && (
        <div
          role="status"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4 pb-28 lg:pr-[404px] lg:pb-4"
        >
          <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground shadow-float">
            <MapPinOff
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span>{t("map.emptyTitle")}</span>
          </div>
        </div>
      )}
    </div>
  );
}
