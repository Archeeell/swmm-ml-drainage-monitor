import { useEffect, useMemo, useRef } from "react";
import L, { type Marker as LeafletMarker } from "leaflet";
import { useTranslation } from "react-i18next";
import { Marker, Tooltip } from "react-leaflet";
import type { MonitoringPoint } from "@/data";
import { getPointStatus, getStatusMeta } from "@/lib/status";
import { renderLeafletPinHtml } from "@/lib/statusMarkerSvg";

export interface DrainageMarkerProps {
  point: MonitoringPoint;
  selected: boolean;
  onSelect: (pointId: string) => void;
}

export function DrainageMarker({
  point,
  selected,
  onSelect,
}: DrainageMarkerProps) {
  const { t } = useTranslation();
  const markerRef = useRef<LeafletMarker | null>(null);
  const status = getPointStatus(point);
  const statusMeta = getStatusMeta(status);
  const statusLabel = t(statusMeta.labelKey);
  const StatusIcon = statusMeta.icon;

  const icon = useMemo(
    () =>
      L.divIcon({
        html: renderLeafletPinHtml(status, selected),
        className: "drainage-marker-icon",
        iconSize: [44, 44],
        iconAnchor: [22, 22],
      }),
    [status, selected],
  );

  useEffect(() => {
    const marker = markerRef.current;
    const el = marker?.getElement();
    if (!marker || !el) return;

    el.setAttribute("aria-label", `${point.name}, ${statusLabel}`);
    el.setAttribute("aria-pressed", String(selected));
    el.setAttribute("data-selected", String(selected));

    const handleFocus = () => {
      marker.openTooltip();
    };
    const handleBlur = () => {
      marker.closeTooltip();
    };

    el.addEventListener("focus", handleFocus);
    el.addEventListener("blur", handleBlur);
    return () => {
      el.removeEventListener("focus", handleFocus);
      el.removeEventListener("blur", handleBlur);
    };
  }, [point.name, statusLabel, selected]);

  const eventHandlers = useMemo(
    () => ({
      click: () => {
        onSelect(point.id);
      },
    }),
    [onSelect, point.id],
  );

  return (
    <Marker
      ref={markerRef}
      position={[point.lat, point.lng]}
      icon={icon}
      zIndexOffset={selected ? 500 : 0}
      eventHandlers={eventHandlers}
    >
      <Tooltip
        direction="top"
        offset={[0, selected ? -22 : -18]}
        opacity={1}
        className="drainage-map-tooltip"
      >
        <div className="max-w-[240px]">
          <p className="truncate text-[13px] leading-5 font-semibold">
            {point.name}
          </p>
          <p className="flex items-center gap-1.5 text-xs leading-5 opacity-90">
            <StatusIcon aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{statusLabel}</span>
          </p>
        </div>
      </Tooltip>
    </Marker>
  );
}
