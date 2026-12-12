import {
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import {
  SHEET_SNAPS,
  getSheetHeight,
  type SheetSnap,
} from "@/features/point-detail/sheetSnaps";
import { usePrefersReducedMotion } from "@/lib/hooks";
import { cn } from "@/lib/utils";

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function snapAt(index: number): SheetSnap {
  const clampedIndex = clamp(index, 0, SHEET_SNAPS.length - 1);
  return SHEET_SNAPS[clampedIndex] ?? "peek";
}

export interface BottomSheetProps {
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  containerHeight: number;
  children: ReactNode;
  className?: string;
}

export function BottomSheet({
  snap,
  onSnapChange,
  containerHeight,
  children,
  className,
}: BottomSheetProps) {
  const { t } = useTranslation();
  const reducedMotion = usePrefersReducedMotion();
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startHeight: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);

  const minHeight = getSheetHeight("peek", containerHeight);
  const halfHeight = getSheetHeight("half", containerHeight);
  const maxHeight = getSheetHeight("full", containerHeight);
  const snapHeights: readonly [number, number, number] = [
    minHeight,
    halfHeight,
    maxHeight,
  ];
  const height = dragHeight ?? getSheetHeight(snap, containerHeight);
  const index = SHEET_SNAPS.indexOf(snap);

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: height,
      moved: false,
    };
    if (typeof event.currentTarget.setPointerCapture === "function") {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(dy) < 4) return;
    drag.moved = true;
    setDragHeight(clamp(drag.startHeight - dy, minHeight, maxHeight));
  };

  const handlePointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (drag.moved) {
      const released = clamp(
        drag.startHeight - (event.clientY - drag.startY),
        minHeight,
        maxHeight,
      );
      let nearestIndex = 0;
      let nearestDist = Infinity;
      snapHeights.forEach((value, i) => {
        const dist = Math.abs(value - released);
        if (dist < nearestDist) {
          nearestDist = dist;
          nearestIndex = i;
        }
      });
      suppressClick.current = true;
      onSnapChange(snapAt(nearestIndex));
    }
    setDragHeight(null);
  };

  const handleClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    onSnapChange(snapAt((index + 1) % SHEET_SNAPS.length));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowUp") {
      event.preventDefault();
      onSnapChange(snapAt(index + 1));
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      onSnapChange(snapAt(index - 1));
    }
  };

  return (
    <section
      aria-label={t("sheet.label")}
      data-snap={snap}
      className={cn(
        "absolute inset-x-0 bottom-0 z-30 mx-auto flex max-w-[640px] flex-col rounded-t-xl border border-b-0 border-border bg-card shadow-[0_-12px_32px_-16px_rgb(15_23_42/0.28)]",
        className,
      )}
      style={{
        height: Math.max(height, 0),
        transition:
          dragHeight !== null || reducedMotion
            ? "none"
            : "height 200ms cubic-bezier(0.2, 0, 0, 1)",
      }}
    >
      <button
        type="button"
        aria-label={`${t("sheet.resize")}: ${t(`sheet.snaps.${snap}`)}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragRef.current = null;
          setDragHeight(null);
        }}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        className="flex h-6 w-full shrink-0 cursor-grab touch-none items-center justify-center rounded-t-xl outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset active:cursor-grabbing"
      >
        <span aria-hidden="true" className="h-1 w-10 rounded-full bg-border-strong" />
      </button>
      <div
        className={cn(
          "min-h-0 flex-1 overscroll-contain scrollbar-thin",
          snap === "peek" && dragHeight === null
            ? "overflow-hidden"
            : "overflow-y-auto",
        )}
      >
        {children}
      </div>
    </section>
  );
}
