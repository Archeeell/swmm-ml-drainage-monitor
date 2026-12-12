export const SHEET_SNAPS = ["peek", "half", "full"] as const;
export type SheetSnap = (typeof SHEET_SNAPS)[number];

export const PEEK_HEIGHT = 112;

export function getSheetHeight(
  snap: SheetSnap,
  containerHeight: number,
): number {
  if (containerHeight <= 0) {
    if (snap === "peek") return PEEK_HEIGHT;
    if (snap === "half") return 320;
    return 560;
  }
  if (snap === "peek") {
    return Math.min(PEEK_HEIGHT, containerHeight);
  }
  if (snap === "half") {
    return Math.max(PEEK_HEIGHT, Math.round(containerHeight * 0.5));
  }
  return Math.max(PEEK_HEIGHT, containerHeight - 8);
}
