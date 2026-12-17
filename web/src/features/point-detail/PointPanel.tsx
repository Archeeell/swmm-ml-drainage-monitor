import { useTranslation } from "react-i18next";
import type { DataSource, MonitoringPoint, ThresholdsConfig } from "@/data";
import type { UseWhatIfResult } from "@/features/what-if/useWhatIf";
import { BottomSheet } from "@/features/point-detail/BottomSheet";
import type { SheetSnap } from "@/features/point-detail/sheetSnaps";
import {
  PanelEmptyState,
  PanelErrorState,
  PanelNoSelection,
  PanelSkeleton,
} from "@/features/point-detail/PanelStates";
import {
  PointDetail,
  type PanelVariant,
} from "@/features/point-detail/PointDetail";
import { cn } from "@/lib/utils";

export interface PointPanelProps {
  isDesktop: boolean;
  isLoading: boolean;
  error: Error | null;
  points: readonly MonitoringPoint[];
  selectedPoint: MonitoringPoint | null;
  thresholds?: ThresholdsConfig | null;
  dataSource?: DataSource;
  whatIf?: UseWhatIfResult;
  isApiWaking?: boolean;
  onClosePoint: () => void;
  onRetry: () => void;
  sheetSnap: SheetSnap;
  onSheetSnapChange: (snap: SheetSnap) => void;
  containerHeight: number;
  now?: Date;
}

function PanelBody({
  variant,
  isLoading,
  error,
  points,
  selectedPoint,
  thresholds,
  dataSource,
  whatIf,
  isApiWaking,
  onClosePoint,
  onRetry,
  sheetSnap,
  now,
}: {
  variant: PanelVariant;
  isLoading: boolean;
  error: Error | null;
  points: readonly MonitoringPoint[];
  selectedPoint: MonitoringPoint | null;
  thresholds?: ThresholdsConfig | null;
  dataSource?: DataSource;
  whatIf?: UseWhatIfResult;
  isApiWaking?: boolean;
  onClosePoint: () => void;
  onRetry: () => void;
  sheetSnap: SheetSnap;
  now?: Date;
}) {
  if (isLoading) {
    return <PanelSkeleton variant={variant} />;
  }
  if (error !== null) {
    return <PanelErrorState variant={variant} onRetry={onRetry} />;
  }
  if (points.length === 0) {
    return <PanelEmptyState variant={variant} />;
  }
  if (selectedPoint) {
    return (
      <PointDetail
        key={selectedPoint.id}
        point={selectedPoint}
        thresholds={thresholds}
        dataSource={dataSource}
        whatIf={whatIf}
        isApiWaking={isApiWaking}
        variant={variant}
        sheetSnap={sheetSnap}
        onClose={onClosePoint}
        now={now}
      />
    );
  }
  return <PanelNoSelection variant={variant} sheetSnap={sheetSnap} />;
}

export function PointPanel({
  isDesktop,
  isLoading,
  error,
  points,
  selectedPoint,
  thresholds,
  dataSource,
  whatIf,
  isApiWaking,
  onClosePoint,
  onRetry,
  sheetSnap,
  onSheetSnapChange,
  containerHeight,
  now,
}: PointPanelProps) {
  const { t } = useTranslation();

  if (isDesktop) {
    return (
      <aside
        aria-label={t("point.detailsLabel")}
        className={cn(
          "absolute top-4 right-4 bottom-8 z-20 flex w-[380px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-float",
        )}
      >
        <div
          key={selectedPoint?.id ?? "empty"}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain scrollbar-thin"
        >
          <PanelBody
            variant="panel"
            isLoading={isLoading}
            error={error}
            points={points}
            selectedPoint={selectedPoint}
            thresholds={thresholds}
            dataSource={dataSource}
            whatIf={whatIf}
            isApiWaking={isApiWaking}
            onClosePoint={onClosePoint}
            onRetry={onRetry}
            sheetSnap={sheetSnap}
            now={now}
          />
        </div>
      </aside>
    );
  }

  return (
    <BottomSheet
      snap={sheetSnap}
      onSnapChange={onSheetSnapChange}
      containerHeight={containerHeight}
    >
      <PanelBody
        variant="sheet"
        isLoading={isLoading}
        error={error}
        points={points}
        selectedPoint={selectedPoint}
        thresholds={thresholds}
        dataSource={dataSource}
        whatIf={whatIf}
        isApiWaking={isApiWaking}
        onClosePoint={onClosePoint}
        onRetry={onRetry}
        sheetSnap={sheetSnap}
        now={now}
      />
    </BottomSheet>
  );
}
