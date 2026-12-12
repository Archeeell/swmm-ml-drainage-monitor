import type { StatusCode } from "@/data/schemas";
import { STATUS_META } from "@/lib/status";
import { cn } from "@/lib/utils";

export interface StatusMarkerProps {
  status: StatusCode;
  size?: number;
  glyph?: boolean;
  className?: string;
}

/**
 * Status marker shapes matching DESIGN.md & Figma Make:
 * safe = circle + check, warning = triangle + !, flood = diamond + drop, unknown = hollow circle + ?.
 * White outline keeps markers legible on OSM tiles.
 */
export function StatusMarker({
  status,
  size = 20,
  glyph = true,
  className,
}: StatusMarkerProps) {
  const color = STATUS_META[status].colorVar;

  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      className={cn("shrink-0 overflow-visible", className)}
    >
      {status === "safe" && (
        <>
          <circle
            cx="12"
            cy="12"
            r="10.25"
            fill={color}
            stroke="var(--color-surface)"
            strokeWidth="2"
          />
          {glyph && (
            <path
              d="M7.7 12.3l2.9 2.9 5.7-6"
              fill="none"
              stroke="var(--color-surface)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </>
      )}

      {status === "warning" && (
        <>
          <path
            d="M12 1.6 23 21.1H1Z"
            fill={color}
            stroke="var(--color-surface)"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {glyph && (
            <>
              <path
                d="M12 8.6v5.2"
                stroke="var(--color-surface)"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <circle cx="12" cy="17.3" r="1.4" fill="var(--color-surface)" />
            </>
          )}
        </>
      )}

      {status === "flood" && (
        <>
          <path
            d="M12 0.9 23.1 12 12 23.1 0.9 12Z"
            fill={color}
            stroke="var(--color-surface)"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {glyph && (
            <path
              d="M12 6.4c-1.8 2.3-3.2 4.2-3.2 6a3.2 3.2 0 0 0 6.4 0c0-1.8-1.4-3.7-3.2-6Z"
              fill="var(--color-surface)"
            />
          )}
        </>
      )}

      {status === "unknown" && (
        <>
          <circle cx="12" cy="12" r="11" fill="var(--color-surface)" />
          <circle
            cx="12"
            cy="12"
            r="8.6"
            fill="var(--color-surface)"
            stroke={color}
            strokeWidth="2.6"
          />
          {glyph && (
            <path
              d="M10.1 10.1a2 2 0 1 1 2.8 1.8c-.6.3-.9.7-.9 1.3v.3M12 15.9v.1"
              fill="none"
              stroke={color}
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </>
      )}
    </svg>
  );
}
