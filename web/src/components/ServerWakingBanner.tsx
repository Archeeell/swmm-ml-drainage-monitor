import { CircleAlert, LoaderCircle, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { ApiWarmState } from "@/data";
import { cn } from "@/lib/utils";

export interface ServerWakingBannerProps {
  status: ApiWarmState;
  onRetry?: () => void;
  className?: string;
}

/**
 * Full-width informational banner below the header for FastAPI cold starts.
 *
 * Matches the Figma Make `DashboardBanners` design:
 * - `waking`: informational (primary-soft), `role="status"`, `aria-live="polite"`, spinner.
 * - `failed`: error (status-flood-soft), `role="alert"`, manual "Try again" button.
 * - `idle` / `ready`: renders nothing.
 */
export function ServerWakingBanner({
  status,
  onRetry,
  className,
}: ServerWakingBannerProps) {
  const { t } = useTranslation();

  if (status === "idle" || status === "ready") {
    return null;
  }

  if (status === "waking") {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "relative z-20 flex min-h-11 shrink-0 items-center gap-3 border-b border-primary-border bg-primary-soft px-4 py-2 text-sm font-medium text-primary",
          className,
        )}
      >
        <LoaderCircle
          aria-hidden="true"
          className="size-4 shrink-0 animate-spin"
        />
        <p className="min-w-0 flex-1 leading-5">{t("server.waking")}</p>
      </div>
    );
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={cn(
        "relative z-20 flex min-h-11 shrink-0 items-center gap-3 border-b border-status-flood-border bg-status-flood-soft px-4 py-2 text-sm font-medium text-status-flood",
        className,
      )}
    >
      <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
      <p className="min-w-0 flex-1 leading-5">{t("server.failed")}</p>
      {onRetry && (
        <Button
          type="button"
          variant="danger"
          size="sm"
          onClick={onRetry}
          className="shrink-0"
        >
          <RefreshCw aria-hidden="true" className="size-3.5" />
          {t("server.tryAgain")}
        </Button>
      )}
    </div>
  );
}
