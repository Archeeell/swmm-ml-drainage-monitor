import type { StatusCode } from "@/data/schemas";
import { STATUS_META } from "@/lib/status";

function escapeAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function getInnerSvgMarkup(status: StatusCode, glyph: boolean): string {
  const color = STATUS_META[status].colorVar;

  switch (status) {
    case "safe":
      return [
        `<circle cx="12" cy="12" r="10.25" fill="${color}" stroke="#ffffff" stroke-width="2" />`,
        glyph
          ? `<path d="M7.7 12.3l2.9 2.9 5.7-6" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />`
          : "",
      ].join("");

    case "warning":
      return [
        `<path d="M12 1.6 23 21.1H1Z" fill="${color}" stroke="#ffffff" stroke-width="2" stroke-linejoin="round" />`,
        glyph
          ? `<path d="M12 8.6v5.2" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" /><circle cx="12" cy="17.3" r="1.4" fill="#ffffff" />`
          : "",
      ].join("");

    case "flood":
      return [
        `<path d="M12 0.9 23.1 12 12 23.1 0.9 12Z" fill="${color}" stroke="#ffffff" stroke-width="2" stroke-linejoin="round" />`,
        glyph
          ? `<path d="M12 6.4c-1.8 2.3-3.2 4.2-3.2 6a3.2 3.2 0 0 0 6.4 0c0-1.8-1.4-3.7-3.2-6Z" fill="#ffffff" />`
          : "",
      ].join("");

    case "unknown":
      return [
        `<circle cx="12" cy="12" r="11" fill="#ffffff" />`,
        `<circle cx="12" cy="12" r="8.6" fill="#ffffff" stroke="${color}" stroke-width="2.6" />`,
        glyph
          ? `<path d="M10.1 10.1a2 2 0 1 1 2.8 1.8c-.6.3-.9.7-.9 1.3v.3M12 15.9v.1" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />`
          : "",
      ].join("");
  }
}

export function renderStatusMarkerSvg(
  status: StatusCode,
  options?: { size?: number; glyph?: boolean },
): string {
  const size = options?.size ?? 24;
  const glyph = options?.glyph ?? true;
  const inner = getInnerSvgMarkup(status, glyph);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${String(size)}" height="${String(size)}" aria-hidden="true" style="overflow:visible;display:block">${inner}</svg>`;
}

export function renderLeafletPinHtml(
  status: StatusCode,
  selected: boolean,
): string {
  const ring = selected
    ? `<span aria-hidden="true" class="pointer-events-none absolute -inset-1 rounded-full bg-primary/15 ring-2 ring-primary"></span>`
    : "";
  const svg = renderStatusMarkerSvg(status, { size: 32, glyph: true });

  return `<div class="relative grid size-11 place-items-center" data-status="${escapeAttr(status)}">${ring}<span class="drainage-marker-pin relative grid place-items-center">${svg}</span></div>`;
}
