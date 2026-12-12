import { ClockAlert, Database, FlaskConical } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import type { StatusCode } from "@/data/schemas";
import { getStatusMeta } from "@/lib/status";
import { cn } from "@/lib/utils";

type BadgeSize = "sm" | "md" | "lg";

export function StatusBadge({
  status,
  size = "md",
  className,
}: {
  status: StatusCode;
  size?: BadgeSize;
  className?: string;
}) {
  const { t } = useTranslation();
  const meta = getStatusMeta(status);
  const Icon = meta.icon;

  return (
    <Badge tone={meta.code} size={size} className={className}>
      <Icon aria-hidden="true" />
      {t(meta.labelKey)}
    </Badge>
  );
}

export function DemoDataBadge({
  size = "md",
  className,
}: {
  size?: BadgeSize;
  className?: string;
}) {
  const { t } = useTranslation();

  return (
    <Badge
      tone="demo"
      size={size}
      title={t("app.demoDataHint")}
      className={className}
    >
      <Database aria-hidden="true" />
      {t("badges.demoData")}
    </Badge>
  );
}

export function SimulationBadge({
  size = "md",
  className,
}: {
  size?: BadgeSize;
  className?: string;
}) {
  const { t } = useTranslation();

  return (
    <Badge tone="simulation" size={size} className={className}>
      <FlaskConical aria-hidden="true" />
      {t("badges.simulated")}
    </Badge>
  );
}

export function StaleBadge({
  size = "md",
  className,
}: {
  size?: BadgeSize;
  className?: string;
}) {
  const { t } = useTranslation();

  return (
    <Badge
      tone="neutral"
      size={size}
      title={t("badges.staleDataHint")}
      className={cn("border-border-strong text-foreground", className)}
    >
      <ClockAlert aria-hidden="true" />
      {t("badges.staleData")}
    </Badge>
  );
}
