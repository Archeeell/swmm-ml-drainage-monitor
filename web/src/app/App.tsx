import { useCallback, useMemo, useRef, useState, type CSSProperties } from "react";
import { DashboardHeader } from "@/components/DashboardHeader";
import { ServerWakingBanner } from "@/components/ServerWakingBanner";
import { useApiWarmState, type DataSource } from "@/data";
import { DrainageMap } from "@/features/map/DrainageMap";
import { MapLegend, MapLegendChip } from "@/features/map/MapLegend";
import { useMonitoringMapData } from "@/features/map/useMonitoringMapData";
import {
  getSheetHeight,
  type SheetSnap,
} from "@/features/point-detail/sheetSnaps";
import { PointPanel } from "@/features/point-detail/PointPanel";
import { SimulationBanner } from "@/features/what-if/SimulationBanner";
import { useWhatIf } from "@/features/what-if/useWhatIf";
import { useElementSize, useIsDesktop } from "@/lib/hooks";

export interface AppProps {
  dataSource?: DataSource;
}

export function App({ dataSource }: AppProps = {}) {
  const {
    dataSource: activeDataSource,
    points,
    apiMeta,
    isLoading,
    error,
    hasDemoData,
    lastUpdatedAt,
    retry,
    retryApiMeta,
  } = useMonitoringMapData(dataSource);

  const apiWarmState = useApiWarmState(activeDataSource);
  const whatIf = useWhatIf(activeDataSource);
  const displayPoints = useMemo(
    () => whatIf.applyPredictions(points),
    [whatIf, points],
  );

  const handleApiRetry = useCallback(() => {
    if (whatIf.isActive && whatIf.error !== null) {
      whatIf.retry();
      if (apiMeta === null) {
        retryApiMeta();
      }
      return;
    }
    retryApiMeta();
  }, [whatIf, apiMeta, retryApiMeta]);

  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [legendExpanded, setLegendExpanded] = useState(false);
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>("peek");

  const isDesktop = useIsDesktop();
  const mainRef = useRef<HTMLElement>(null);
  const mainSize = useElementSize(mainRef);

  const containerHeight =
    mainSize?.height ??
    (typeof window !== "undefined" ? Math.max(320, window.innerHeight - 56) : 640);

  const selectedPoint = useMemo(
    () =>
      displayPoints.find((point) => point.is_active && point.id === selectedPointId) ??
      null,
    [displayPoints, selectedPointId],
  );

  const handleSelectPoint = useCallback(
    (pointId: string | null) => {
      setSelectedPointId(pointId);
      if (!isDesktop) {
        setSheetSnap(pointId !== null ? "half" : "peek");
      }
    },
    [isDesktop],
  );

  const handleClosePoint = useCallback(() => {
    setSelectedPointId(null);
    if (!isDesktop) {
      setSheetSnap("peek");
    }
  }, [isDesktop]);

  const sheetHeight = isDesktop
    ? 0
    : getSheetHeight(sheetSnap, containerHeight);

  const panPaddingTopLeft = useMemo<[number, number]>(
    () => (isDesktop ? [48, 48] : [32, 72]),
    [isDesktop],
  );

  const panPaddingBottomRight = useMemo<[number, number]>(
    () => (isDesktop ? [424, 48] : [32, sheetHeight + 24]),
    [isDesktop, sheetHeight],
  );

  const mapStyle = useMemo(
    () =>
      ({
        "--map-bottom-inset": `${String(sheetHeight)}px`,
      }) as CSSProperties,
    [sheetHeight],
  );

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
      <DashboardHeader
        hasDemoData={hasDemoData}
        isLoading={isLoading}
        hasError={error !== null}
        lastUpdatedAt={lastUpdatedAt}
      />

      <ServerWakingBanner status={apiWarmState} onRetry={handleApiRetry} />

      <main ref={mainRef} className="relative min-h-0 flex-1">
        {whatIf.isActive && whatIf.rainfallIntensity !== null && (
          <SimulationBanner
            rainfallIntensity={whatIf.rainfallIntensity}
            onReset={whatIf.resetSimulation}
          />
        )}

        <DrainageMap
          points={displayPoints}
          selectedPointId={selectedPointId}
          onSelectPoint={handleSelectPoint}
          isLoading={isLoading}
          error={error}
          onRetry={retry}
          panPaddingTopLeft={panPaddingTopLeft}
          panPaddingBottomRight={panPaddingBottomRight}
          style={mapStyle}
        />

        <div className="hidden lg:block">
          <MapLegend
            thresholds={apiMeta?.thresholds}
            className="absolute bottom-4 left-4 z-20"
          />
        </div>

        <div className="lg:hidden">
          <MapLegendChip
            expanded={legendExpanded}
            onExpandedChange={setLegendExpanded}
            thresholds={apiMeta?.thresholds}
            className="absolute top-4 left-4 z-20"
          />
        </div>

        <PointPanel
          isDesktop={isDesktop}
          isLoading={isLoading}
          error={error}
          points={displayPoints}
          selectedPoint={selectedPoint}
          thresholds={apiMeta?.thresholds}
          dataSource={activeDataSource}
          whatIf={whatIf}
          isApiWaking={apiWarmState === "waking"}
          onClosePoint={handleClosePoint}
          onRetry={retry}
          sheetSnap={sheetSnap}
          onSheetSnapChange={setSheetSnap}
          containerHeight={containerHeight}
        />
      </main>
    </div>
  );
}
