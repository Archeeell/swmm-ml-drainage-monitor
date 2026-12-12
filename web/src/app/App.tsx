import { useState } from "react";
import { DashboardHeader } from "@/components/DashboardHeader";
import { DrainageMap } from "@/features/map/DrainageMap";
import { MapLegend, MapLegendChip } from "@/features/map/MapLegend";
import { useMonitoringMapData } from "@/features/map/useMonitoringMapData";

export function App() {
  const { points, apiMeta, isLoading, error, hasDemoData, lastUpdatedAt } =
    useMonitoringMapData();
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [legendExpanded, setLegendExpanded] = useState(false);

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
      <DashboardHeader
        hasDemoData={hasDemoData}
        isLoading={isLoading}
        hasError={error !== null}
        lastUpdatedAt={lastUpdatedAt}
      />

      <main className="relative min-h-0 flex-1">
        <DrainageMap
          points={points}
          selectedPointId={selectedPointId}
          onSelectPoint={setSelectedPointId}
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
      </main>
    </div>
  );
}
