import { useId } from "react";
import { useTranslation } from "react-i18next";
import { STATIC_PARAM_SPECS, type StaticParams } from "@/data";
import { formatParamValue } from "@/lib/format";
import { normalizeLanguage } from "@/lib/i18n";

export interface ParamListProps {
  params: StaticParams;
  className?: string;
}

export function ParamList({ params, className }: ParamListProps) {
  const { i18n, t } = useTranslation();
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;
  const lang = normalizeLanguage(activeLanguage);
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className={className}>
      <h3
        id={headingId}
        className="text-base leading-6 font-semibold text-foreground"
      >
        {t("point.parameters")}
      </h3>
      <p className="text-xs text-muted-foreground">
        {t("point.parametersHint")}
      </p>
      <dl className="mt-3 divide-y divide-border rounded-xl border border-border">
        {STATIC_PARAM_SPECS.map((spec) => {
          const rawValue = params[spec.key];
          const formattedValue =
            typeof rawValue === "number" && Number.isFinite(rawValue)
              ? formatParamValue(rawValue, spec.step, activeLanguage)
              : "—";

          return (
            <div
              key={spec.key}
              className="flex items-baseline justify-between gap-4 px-4 py-2.5"
            >
              <dt className="min-w-0 text-sm text-muted-foreground">
                {spec.label[lang]}
              </dt>
              <dd className="shrink-0 whitespace-nowrap text-sm font-semibold text-foreground tabular-nums">
                {formattedValue}
                {spec.unit && (
                  <span className="font-medium text-muted-foreground">
                    {spec.unit === "%" ? "%" : ` ${spec.unit}`}
                  </span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
