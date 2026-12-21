import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface AddPointTriggerProps {
  onClick: () => void;
  className?: string;
}

/** Desktop: floating primary button at the top-left of the map. */
export function AddPointButton({ onClick, className }: AddPointTriggerProps) {
  const { t } = useTranslation();
  return (
    <Button
      type="button"
      onClick={onClick}
      className={cn("shadow-float", className)}
    >
      <Plus aria-hidden="true" className="size-4" />
      <span>{t("addPoint.open")}</span>
    </Button>
  );
}

/** Mobile: floating action button placed above the bottom sheet. */
export function AddPointFab({ onClick, className }: AddPointTriggerProps) {
  const { t } = useTranslation();
  return (
    <Button
      type="button"
      size="icon"
      aria-label={t("addPoint.open")}
      title={t("addPoint.open")}
      onClick={onClick}
      className={cn("size-12 rounded-full shadow-float", className)}
    >
      <Plus aria-hidden="true" className="size-6" />
    </Button>
  );
}
