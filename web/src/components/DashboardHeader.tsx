import { LoaderCircle, Waves } from "lucide-react";
import { useTranslation } from "react-i18next";
import { LanguageToggle } from "@/components/LanguageToggle";
import { DemoDataBadge } from "@/components/StatusBadge";
import { formatWitaTime } from "@/lib/time";
import { cn } from "@/lib/utils";

export interface DashboardHeaderProps {
  hasDemoData: boolean;
  isLoading: boolean;
  hasError: boolean;
  lastUpdatedAt: string | null;
}

function LiveStatus({
  isLoading,
  hasError,
  lastUpdatedAt,
  compact = false,
}: {
  isLoading: boolean;
  hasError: boolean;
  lastUpdatedAt: string | null;
  compact?: boolean;
}) {
  const { i18n, t } = useTranslation();
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;
  const textSize = compact ? "text-xs" : "text-sm";

  if (isLoading) {
    return (
      <p
        className={cn(
          "flex items-center gap-2 whitespace-nowrap text-muted-foreground",
          textSize,
        )}
      >
        <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
        <span>{t("header.loading")}</span>
      </p>
    );
  }

  if (hasError) {
    return (
      <p
        className={cn(
          "flex items-center gap-2 whitespace-nowrap text-muted-foreground",
          textSize,
        )}
      >
        <span
          aria-hidden="true"
          className="size-2 rounded-full border-2 border-status-unknown"
        />
        <span>{t("header.error")}</span>
      </p>
    );
  }

  return (
    <p
      className={cn(
        "flex min-w-0 items-center gap-2 whitespace-nowrap",
        textSize,
      )}
    >
      <span aria-hidden="true" className="relative flex size-2 shrink-0">
        <span className="absolute inset-0 animate-live-pulse rounded-full bg-primary" />
        <span className="relative size-2 rounded-full bg-primary" />
      </span>
      <span className="font-semibold text-foreground">{t("header.live")}</span>
      {lastUpdatedAt && (
        <span className="truncate text-muted-foreground">
          {!compact && `${t("header.lastUpdate")} `}
          <time dateTime={lastUpdatedAt} className="tabular-nums">
            {formatWitaTime(lastUpdatedAt, activeLanguage)} {t("units.timezone")}
          </time>
        </span>
      )}
    </p>
  );
}

export function DashboardHeader({
  hasDemoData,
  isLoading,
  hasError,
  lastUpdatedAt,
}: DashboardHeaderProps) {
  const { t } = useTranslation();

  return (
    <header className="relative z-30 flex min-h-14 shrink-0 items-center gap-3 border-b border-border bg-card px-4 py-2">
      <span
        aria-hidden="true"
        className="hidden size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground lg:grid"
      >
        <Waves className="size-5" />
      </span>

      <div className="min-w-0 flex-1 lg:flex lg:items-center lg:gap-3">
        <h1 className="truncate text-[15px] leading-5 font-semibold text-foreground lg:text-base">
          {t("app.title")}
        </h1>

        <span
          aria-hidden="true"
          className="hidden h-4 w-px shrink-0 bg-border-strong lg:inline-block"
        />
        <span className="hidden whitespace-nowrap text-sm text-muted-foreground lg:inline">
          {t("app.region")}
        </span>

        <div className="mt-0.5 flex min-w-0 items-center gap-2 lg:mt-0">
          <div className="lg:hidden">
            <LiveStatus
              isLoading={isLoading}
              hasError={hasError}
              lastUpdatedAt={lastUpdatedAt}
              compact
            />
          </div>
          {hasDemoData && (
            <DemoDataBadge className="h-5 px-2 text-[11px] [&_svg]:size-3 lg:h-6 lg:text-xs lg:[&_svg]:size-3.5" />
          )}
        </div>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-3 lg:gap-4">
        <div className="hidden lg:block">
          <LiveStatus
            isLoading={isLoading}
            hasError={hasError}
            lastUpdatedAt={lastUpdatedAt}
          />
        </div>
        <span
          aria-hidden="true"
          className="hidden h-6 w-px bg-border lg:inline-block"
        />
        <LanguageToggle />
      </div>
    </header>
  );
}
