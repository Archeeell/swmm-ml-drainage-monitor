import { CloudOff, MapPinPlus, MousePointerClick, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { SheetSnap } from "@/features/point-detail/sheetSnaps";
import type { PanelVariant } from "@/features/point-detail/PointDetail";
import { cn } from "@/lib/utils";

const SKELETON_ROWS = [0, 1, 2, 3, 4, 5] as const;

export function PanelSkeleton({ variant }: { variant: PanelVariant }) {
  const { t } = useTranslation();

  return (
    <div
      aria-busy="true"
      className={cn(
        "flex flex-col gap-4",
        variant === "panel" ? "p-5" : "px-4 pt-1 pb-4",
      )}
    >
      <span role="status" className="sr-only">
        {t("states.loadingDetails")}
      </span>
      {variant === "panel" && <Skeleton className="h-4 w-24" />}
      <Skeleton className="h-7 w-3/4" />
      <div className="flex gap-2">
        <Skeleton className="h-7 w-24" />
        <Skeleton className="h-7 w-28" />
      </div>
      <Skeleton className="h-28 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
      <div className="flex flex-col gap-2">
        {SKELETON_ROWS.map((row) => (
          <Skeleton key={row} className="h-9 w-full" />
        ))}
      </div>
    </div>
  );
}

function CenteredMessage({
  variant,
  icon,
  title,
  body,
  action,
  tone = "primary",
  role,
}: {
  variant: PanelVariant;
  icon: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
  tone?: "primary" | "error";
  role?: "status" | "alert";
}) {
  return (
    <div
      role={role}
      className={cn(
        "flex flex-col items-center text-center",
        variant === "panel"
          ? "min-h-full justify-center px-8 py-12"
          : "px-6 pt-2 pb-6",
      )}
    >
      <span
        className={cn(
          "grid size-12 shrink-0 place-items-center rounded-full [&_svg]:size-5",
          tone === "error"
            ? "bg-status-flood-soft text-status-flood"
            : "bg-primary-soft text-primary",
        )}
      >
        {icon}
      </span>
      <h2 className="mt-3 text-base leading-6 font-semibold text-foreground">
        {title}
      </h2>
      <p className="mt-1.5 max-w-72 text-sm text-muted-foreground">{body}</p>
      {action}
    </div>
  );
}

export function PanelEmptyState({ variant }: { variant: PanelVariant }) {
  const { t } = useTranslation();

  return (
    <CenteredMessage
      variant={variant}
      role="status"
      icon={<MapPinPlus aria-hidden="true" />}
      title={t("states.emptyTitle")}
      body={t("states.emptyBody")}
    />
  );
}

export function PanelErrorState({
  variant,
  onRetry,
}: {
  variant: PanelVariant;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <CenteredMessage
      variant={variant}
      role="alert"
      tone="error"
      icon={<CloudOff aria-hidden="true" />}
      title={t("states.unavailableTitle")}
      body={t("states.unavailableBody")}
      action={
        onRetry ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetry}
            className="mt-4"
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            {t("common.retry")}
          </Button>
        ) : undefined
      }
    />
  );
}

export function PanelNoSelection({
  variant,
  sheetSnap = "peek",
}: {
  variant: PanelVariant;
  sheetSnap?: SheetSnap;
}) {
  const { t } = useTranslation();

  if (variant === "sheet" && sheetSnap === "peek") {
    return (
      <div className="mx-4 mt-0.5 flex items-center gap-3 rounded-xl border border-dashed border-border-strong bg-subtle px-3 py-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-card text-primary shadow-sm">
          <MousePointerClick aria-hidden="true" className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm leading-5 font-semibold text-foreground">
            {t("point.selectHint")}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {t("point.selectHintMobile")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col",
        variant === "panel"
          ? "min-h-full justify-center p-5"
          : "px-4 pt-1 pb-6",
      )}
    >
      <div className="flex items-start gap-3 rounded-xl border border-dashed border-border-strong bg-subtle p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-primary shadow-sm">
          <MousePointerClick aria-hidden="true" className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base leading-6 font-semibold text-foreground">
            {t("point.selectHint")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {variant === "panel"
              ? t("point.selectHintBody")
              : t("point.selectHintMobile")}
          </p>
        </div>
      </div>
    </div>
  );
}
