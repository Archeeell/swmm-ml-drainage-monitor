import { useCallback, useMemo, useRef, useState, type CSSProperties } from "react";
import { DashboardHeader } from "@/components/DashboardHeader";
import { ServerWakingBanner } from "@/components/ServerWakingBanner";
import {
  useApiWarmState,
  type DataSource,
  type MonitoringPoint,
} from "@/data";
import { AddPointDialog } from "@/features/add-point/AddPointDialog";
import {
  AddPointButton,
  AddPointFab,
} from "@/features/add-point/AddPointTrigger";
import { DrainageMap } from "@/features/map/DrainageMap";
import {
  MapLegend,
  MapLegendChip,
} from "@/features/map/MapLegend";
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
  const [addPointOpen, setAddPointOpen] = useState(false);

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

  const returnFocusRef = useRef<HTMLElement | null>(null);

  const handleOpenAddPoint = useCallback(() => {
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setAddPointOpen(true);
  }, []);

  const handleCloseAddPoint = useCallback(() => {
    setAddPointOpen(false);
    const target = returnFocusRef.current;
    returnFocusRef.current = null;
    window.setTimeout(() => {
      if (target && target.isConnected) {
        target.focus();
      }
    }, 0);
  }, []);

  const handleAddPointSuccess = useCallback(
    (created: MonitoringPoint) => {
      setAddPointOpen(false);
      setSelectedPointId(created.id);
      if (!isDesktop) {
        setSheetSnap("half");
      }
    },
    [isDesktop],
  );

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

  const showAddPointControls = !isLoading && error === null;
  const showMobileFab = showAddPointControls && sheetSnap !== "full";

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
      <div inert={addPointOpen} className="flex min-h-0 flex-1 flex-col">
        <DashboardHeader
          hasDemoData={hasDemoData}
          isLoading={isLoading}
          hasError={error !== null}
          lastUpdatedAt={lastUpdatedAt}
        />

        <ServerWakingBanner status={apiWarmState} onRetry={handleApiRetry} />

        {whatIf.isActive && whatIf.rainfallIntensity !== null && (
          <SimulationBanner
            rainfallIntensity={whatIf.rainfallIntensity}
            onReset={whatIf.resetSimulation}
          />
        )}

        <main ref={mainRef} className="relative min-h-0 flex-1 overflow-hidden">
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

          {showAddPointControls && isDesktop && (
            <AddPointButton
              onClick={handleOpenAddPoint}
              className="absolute top-4 left-4 z-20"
            />
          )}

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

          {showMobileFab && !isDesktop && (
            <div
              className="absolute right-4 z-20 motion-safe:transition-[bottom] motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.2,0,0,1)]"
              style={{
                bottom: sheetHeight + 28,
              }}
            >
              <AddPointFab onClick={handleOpenAddPoint} />
            </div>
          )}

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

      <AddPointDialog
        open={addPointOpen}
        onClose={handleCloseAddPoint}
        onSuccess={handleAddPointSuccess}
        dataSource={activeDataSource}
        existingPoints={points}
        bounds={apiMeta?.bounds}
        maxPoints={apiMeta?.max_points}
        isDesktop={isDesktop}
      />
    </div>
  );
}
