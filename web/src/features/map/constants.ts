import type { LatLngBoundsExpression, LatLngExpression } from "leaflet";
import { BALI_BOUNDS } from "@/data/schemas";

export const DENPASAR_CENTER: LatLngExpression = [-8.665, 115.216];
export const DEFAULT_MAP_ZOOM = 13;
export const MIN_MAP_ZOOM = 10;
export const MAX_MAP_ZOOM = 18;

export const BALI_MAX_BOUNDS: LatLngBoundsExpression = [
  [BALI_BOUNDS.south, BALI_BOUNDS.west],
  [BALI_BOUNDS.north, BALI_BOUNDS.east],
];

export const OSM_TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
