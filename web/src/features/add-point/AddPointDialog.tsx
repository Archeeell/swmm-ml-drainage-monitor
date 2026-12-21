import { zodResolver } from "@hookform/resolvers/zod";
import {
  Ban,
  Check,
  CircleAlert,
  Crosshair,
  Eye,
  EyeOff,
  Hourglass,
  LoaderCircle,
  MousePointerClick,
  X,
} from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import type { FieldErrors } from "react-hook-form";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  BALI_BOUNDS,
  DataSourceError,
  STATIC_PARAM_SPECS,
  type Bounds,
  type DataSource,
  type MonitoringPoint,
  type ParamSpec,
} from "@/data";
import { LocationPickerMap } from "@/features/add-point/LocationPickerMap";
import {
  buildAddPointFormSchema,
  buildInitialAddPointValues,
  toCreatePointInput,
  type AddPointFormValues,
} from "@/features/add-point/schema";
import { formatCoordinate, formatNumber, getStepPrecision } from "@/lib/format";
import { normalizeLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const DEFAULT_MAX_POINTS = 20;

export interface AddPointDialogProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (point: MonitoringPoint) => void;
  dataSource: DataSource;
  existingPoints: readonly MonitoringPoint[];
  bounds?: Bounds;
  maxPoints?: number;
  isDesktop: boolean;
  specs?: readonly ParamSpec[];
  /** Optional coordinates pre-picked from clicking the main dashboard map. */
  initialCoordinates?: { lat: number; lng: number } | null;
}

function joinIds(...ids: Array<string | false | undefined>): string | undefined {
  const joined = ids.filter(Boolean).join(" ");
  return joined.length > 0 ? joined : undefined;
}

function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p
      id={id}
      className="flex items-start gap-1 text-[13px] leading-5 font-medium text-status-flood"
    >
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function FormAlert({
  id,
  icon,
  title,
  body,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div
      id={id}
      role="alert"
      className="flex items-start gap-3 rounded-lg border border-status-flood-border bg-status-flood-soft p-3"
    >
      <span
        aria-hidden="true"
        className="mt-0.5 shrink-0 text-status-flood [&_svg]:size-5"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-sm leading-5 font-semibold text-status-flood">
          {title}
        </p>
        <p className="text-sm leading-5 text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

function FormField({
  id,
  label,
  unit,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  unit?: string;
  hint?: string;
  error?: string;
  children: (describedBy: string | undefined) => ReactNode;
}) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>
        {label}
        {unit ? <span className="sr-only"> ({unit})</span> : null}
      </Label>
      <div className="flex flex-col gap-1">
        {children(joinIds(hint ? hintId : false, error ? errorId : false))}
        {hint && (
          <p id={hintId} className="text-xs leading-4 text-muted-foreground">
            {hint}
          </p>
        )}
        {error && <FieldError id={errorId}>{error}</FieldError>}
      </div>
    </div>
  );
}

function formatSpecRange(spec: ParamSpec, language: string): string {
  const digits = getStepPrecision(spec.step);
  const opts: Intl.NumberFormatOptions = {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  };
  const min = formatNumber(spec.min, language, opts);
  const max = formatNumber(spec.max, language, opts);
  return `${min}–${max}${spec.unit ? ` ${spec.unit}` : ""}`;
}

export function AddPointDialog(props: AddPointDialogProps) {
  if (!props.open) {
    return null;
  }
  return <AddPointDialogContent {...props} />;
}

function AddPointDialogContent({
  open,
  onClose,
  onSuccess,
  dataSource,
  existingPoints,
  bounds = BALI_BOUNDS,
  maxPoints = DEFAULT_MAX_POINTS,
  isDesktop,
  specs = STATIC_PARAM_SPECS,
  initialCoordinates = null,
}: AddPointDialogProps) {
  const { i18n, t } = useTranslation();
  const activeLanguage = i18n.resolvedLanguage ?? i18n.language;
  const langKey = normalizeLanguage(activeLanguage);
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const descriptionId = `${baseId}-description`;
  const alertId = `${baseId}-form-alert`;
  const locationHintId = `${baseId}-location-hint`;
  const locationKeysId = `${baseId}-location-keys`;
  const locationErrorId = `${baseId}-location-error`;

  const [showPasscode, setShowPasscode] = useState(false);
  const [formAlertKind, setFormAlertKind] = useState<
    "limit" | "rate_limited" | "server" | null
  >(null);
  const [serverAlertMessage, setServerAlertMessage] = useState<string | null>(
    null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const schema = useMemo(
    () => buildAddPointFormSchema(specs, bounds),
    [specs, bounds],
  );

  const defaultValues = useMemo(() => {
    const defaults = buildInitialAddPointValues(specs);
    if (initialCoordinates) {
      defaults.lat = initialCoordinates.lat;
      defaults.lng = initialCoordinates.lng;
    }
    return defaults;
  }, [specs, initialCoordinates]);

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    control,
    formState: { errors, submitCount },
  } = useForm<AddPointFormValues>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onSubmit",
    reValidateMode: "onChange",
    shouldFocusError: false,
  });

  const lat = useWatch({ control, name: "lat" });
  const lng = useWatch({ control, name: "lng" });
  const pickedCoords =
    lat !== null && lng !== null ? { lat, lng } : null;

  const limitReached = existingPoints.length >= maxPoints;
  const saveBlocked = limitReached || isSubmitting;

  const translateFieldError = (
    message: string | undefined,
    spec?: ParamSpec,
  ): string | undefined => {
    if (!message) return undefined;
    switch (message) {
      case "location_required":
        return t("addPoint.errors.location");
      case "out_of_bounds":
        return t("addPoint.errors.outsideBali");
      case "name_required":
        return t("addPoint.errors.nameRequired");
      case "param_required":
        return t("addPoint.errors.required");
      case "param_invalid_number":
        return t("addPoint.errors.number");
      case "param_out_of_range":
        if (spec) {
          const digits = getStepPrecision(spec.step);
          const opts: Intl.NumberFormatOptions = {
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
          };
          return t("addPoint.errors.range", {
            min: formatNumber(spec.min, activeLanguage, opts),
            max: formatNumber(spec.max, activeLanguage, opts),
          });
        }
        return t("errors.out_of_range");
      case "passcode_required":
        return t("addPoint.errors.passcodeRequired");
      case "unauthorized":
        return t("addPoint.errors.passcodeWrong");
      default:
        return t("errors.validation_error");
    }
  };

  const mapServerError = (error: unknown) => {
    if (error instanceof DataSourceError) {
      switch (error.code) {
        case "unauthorized":
          setError("passcode", {
            type: "server",
            message: "unauthorized",
          });
          document.getElementById(`${baseId}-passcode`)?.focus();
          return;
        case "rate_limited":
          setFormAlertKind("rate_limited");
          setServerAlertMessage(t("errors.rate_limited"));
          return;
        case "point_limit_reached":
          setFormAlertKind("limit");
          setServerAlertMessage(null);
          return;
        case "out_of_bounds":
          setError("lat", {
            type: "server",
            message: "out_of_bounds",
          });
          return;
        case "validation_error":
        case "out_of_range": {
          if (error.fields && Object.keys(error.fields).length > 0) {
            let applied = false;
            for (const [fieldPath, code] of Object.entries(error.fields)) {
              if (fieldPath === "name") {
                setError("name", { type: "server", message: "name_required" });
                applied = true;
              } else if (fieldPath === "lat" || fieldPath === "lng") {
                setError("lat", {
                  type: "server",
                  message:
                    code === "out_of_bounds"
                      ? "out_of_bounds"
                      : "location_required",
                });
                applied = true;
              } else if (fieldPath.startsWith("params.")) {
                const key = fieldPath.slice("params.".length);
                if (specs.some((spec) => spec.key === key)) {
                  setError(`params.${key}`, {
                    type: "server",
                    message:
                      code === "out_of_range"
                        ? "param_out_of_range"
                        : "param_invalid_number",
                  });
                  applied = true;
                }
              }
            }
            if (applied) {
              return;
            }
          }
          setFormAlertKind("server");
          setServerAlertMessage(t("errors.validation_error"));
          return;
        }
        case "network_error":
          setFormAlertKind("server");
          setServerAlertMessage(t("errors.network_error"));
          return;
        case "parse_error":
          setFormAlertKind("server");
          setServerAlertMessage(t("errors.parse_error"));
          return;
        default:
          setFormAlertKind("server");
          setServerAlertMessage(t("errors.internal_error"));
          return;
      }
    }
    setFormAlertKind("server");
    setServerAlertMessage(t("errors.internal_error"));
  };

  const onValidSubmit = async (values: AddPointFormValues) => {
    setFormAlertKind(null);
    setServerAlertMessage(null);
    setIsSubmitting(true);

    try {
      const payload = toCreatePointInput(values, specs);
      const passcode = values.passcode;
      const result = await dataSource.createPoint(payload, passcode);
      // Clear passcode from form state immediately after success.
      setValue("passcode", "");
      onSuccess(result.point);
    } catch (error) {
      mapServerError(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const onInvalidSubmit = (formErrors: FieldErrors<AddPointFormValues>) => {
    if (formErrors.lat) {
      document.getElementById(`${baseId}-location`)?.focus();
      return;
    }
    if (formErrors.name) {
      document.getElementById(`${baseId}-name`)?.focus();
      return;
    }
    for (const spec of specs) {
      if (formErrors.params?.[spec.key]) {
        document.getElementById(`${baseId}-param-${spec.key}`)?.focus();
        return;
      }
    }
    if (formErrors.passcode) {
      document.getElementById(`${baseId}-passcode`)?.focus();
    }
  };

  const locationError = translateFieldError(errors.lat?.message);
  const nameError = translateFieldError(errors.name?.message);
  const passcodeError = translateFieldError(errors.passcode?.message);
  const paramErrorCount = specs.filter(
    (spec) => errors.params?.[spec.key]?.message,
  ).length;
  const totalErrorCount =
    (locationError ? 1 : 0) +
    (nameError ? 1 : 0) +
    paramErrorCount +
    (passcodeError ? 1 : 0);

  const formAlert =
    limitReached || formAlertKind === "limit" ? (
      <FormAlert
        id={alertId}
        icon={<Ban />}
        title={t("addPoint.limitTitle")}
        body={t("addPoint.limitBody", { max: maxPoints })}
      />
    ) : formAlertKind === "rate_limited" ? (
      <FormAlert
        id={alertId}
        icon={<Hourglass />}
        title={t("addPoint.rateLimitTitle")}
        body={t("addPoint.rateLimitBody")}
      />
    ) : formAlertKind === "server" && serverAlertMessage ? (
      <FormAlert
        id={alertId}
        icon={<CircleAlert />}
        title={t("common.error")}
        body={serverAlertMessage}
      />
    ) : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      describedBy={descriptionId}
      variant={isDesktop ? "centered" : "fullscreen"}
    >
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => {
          void handleSubmit(onValidSubmit, onInvalidSubmit)(event);
        }}
      >
        <header
          className={cn(
            "flex shrink-0 items-start gap-4 border-b border-border",
            isDesktop ? "px-6 py-4" : "px-4 py-3",
          )}
        >
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="text-xl leading-7 font-semibold text-foreground"
            >
              {t("addPoint.title")}
            </h2>
            <p id={descriptionId} className="mt-1 text-sm text-muted-foreground">
              {t("addPoint.description")}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("addPoint.close")}
            title={t("addPoint.close")}
            onClick={onClose}
            className="-mr-2 shrink-0"
          >
            <X className="size-4" />
          </Button>
        </header>

        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto scrollbar-thin",
            isDesktop
              ? "grid grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-6 p-6"
              : "flex flex-col gap-6 p-4 [&>*]:shrink-0",
          )}
        >
          <div className="flex min-h-0 min-w-0 flex-col gap-3">
            {formAlert}
            <fieldset className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
              <legend className="mb-1 text-base leading-6 font-semibold text-foreground">
                {t("addPoint.location")}
              </legend>
              <p
                id={locationHintId}
                className="flex items-center gap-2 text-sm font-medium text-primary"
              >
                <MousePointerClick
                  aria-hidden="true"
                  className="size-4 shrink-0"
                />
                <span>{t("addPoint.mapHint")}</span>
              </p>

              <LocationPickerMap
                id={`${baseId}-location`}
                value={pickedCoords}
                invalid={
                  errors.lat?.message === "out_of_bounds" ||
                  Boolean(locationError)
                }
                existingPoints={existingPoints}
                describedBy={joinIds(
                  locationHintId,
                  locationKeysId,
                  locationError ? locationErrorId : false,
                )}
                onPick={(coords) => {
                  setValue("lat", coords.lat, {
                    shouldValidate: submitCount > 0,
                  });
                  setValue("lng", coords.lng, {
                    shouldValidate: submitCount > 0,
                  });
                  clearErrors("lat");
                }}
                className={isDesktop ? "min-h-72 flex-1" : "h-56 shrink-0"}
              />

              <p id={locationKeysId} className="sr-only">
                {t("addPoint.mapKeyboardHint")}
              </p>

              <div
                aria-live="polite"
                className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-subtle px-3 py-2 text-sm text-foreground"
              >
                {pickedCoords ? (
                  <>
                    <Crosshair
                      aria-hidden="true"
                      className="size-4 shrink-0 text-primary"
                    />
                    <span>
                      {t("addPoint.latitude")}{" "}
                      <span className="font-semibold tabular-nums">
                        {formatCoordinate(pickedCoords.lat, activeLanguage)}
                      </span>
                    </span>
                    <span>
                      {t("addPoint.longitude")}{" "}
                      <span className="font-semibold tabular-nums">
                        {formatCoordinate(pickedCoords.lng, activeLanguage)}
                      </span>
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">
                    {t("addPoint.noLocation")}
                  </span>
                )}
              </div>

              {locationError && (
                <FieldError id={locationErrorId}>{locationError}</FieldError>
              )}
            </fieldset>
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            <FormField
              id={`${baseId}-name`}
              label={t("addPoint.name")}
              error={nameError}
            >
              {(describedBy) => (
                <Input
                  id={`${baseId}-name`}
                  autoComplete="off"
                  placeholder={t("addPoint.namePlaceholder")}
                  invalid={Boolean(nameError)}
                  aria-describedby={describedBy}
                  {...register("name")}
                />
              )}
            </FormField>

            <fieldset className="min-w-0">
              <legend className="text-base leading-6 font-semibold text-foreground">
                {t("addPoint.parameters")}
              </legend>
              <div
                className={cn(
                  "mt-3 grid gap-4",
                  isDesktop ? "grid-cols-2" : "grid-cols-1",
                )}
              >
                {specs.map((spec) => {
                  const fieldId = `${baseId}-param-${spec.key}`;
                  const paramError = translateFieldError(
                    errors.params?.[spec.key]?.message,
                    spec,
                  );
                  return (
                    <FormField
                      key={spec.key}
                      id={fieldId}
                      label={spec.label[langKey]}
                      unit={spec.unit || undefined}
                      hint={t("addPoint.rangeHint", {
                        range: formatSpecRange(spec, activeLanguage),
                      })}
                      error={paramError}
                    >
                      {(describedBy) => (
                        <div className="relative">
                          <Input
                            id={fieldId}
                            inputMode="decimal"
                            autoComplete="off"
                            invalid={Boolean(paramError)}
                            aria-describedby={describedBy}
                            className={spec.unit ? "pr-12" : undefined}
                            {...register(`params.${spec.key}`)}
                          />
                          {spec.unit && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
                            >
                              {spec.unit}
                            </span>
                          )}
                        </div>
                      )}
                    </FormField>
                  );
                })}
              </div>
            </fieldset>

            <FormField
              id={`${baseId}-passcode`}
              label={t("addPoint.passcode")}
              hint={t("addPoint.passcodeHelp")}
              error={passcodeError}
            >
              {(describedBy) => (
                <div className="relative">
                  <Input
                    id={`${baseId}-passcode`}
                    type={showPasscode ? "text" : "password"}
                    autoComplete="off"
                    invalid={Boolean(passcodeError)}
                    aria-describedby={describedBy}
                    className="pr-12"
                    {...register("passcode")}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={
                      showPasscode
                        ? t("addPoint.hidePasscode")
                        : t("addPoint.showPasscode")
                    }
                    aria-pressed={showPasscode}
                    onClick={() => {
                      setShowPasscode((prev) => !prev);
                    }}
                    className="absolute top-1 right-1 text-muted-foreground"
                  >
                    {showPasscode ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </Button>
                </div>
              )}
            </FormField>
          </div>
        </div>

        <footer
          className={cn(
            "flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border",
            isDesktop ? "px-6 py-4" : "px-4 py-3",
          )}
        >
          {totalErrorCount > 0 && (
            <p
              role="alert"
              className={cn(
                "flex items-center gap-2 text-sm font-medium text-status-flood",
                isDesktop ? "mr-auto" : "w-full",
              )}
            >
              <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
              <span>
                {totalErrorCount === 1
                  ? t("addPoint.errorSummaryOne")
                  : t("addPoint.errorSummaryMany", { count: totalErrorCount })}
              </span>
            </p>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className={cn(!isDesktop && "flex-1")}
          >
            {t("addPoint.cancel")}
          </Button>
          <Button
            type="submit"
            disabled={saveBlocked}
            aria-describedby={
              limitReached || formAlertKind === "limit" ? alertId : undefined
            }
            className={cn(!isDesktop && "flex-1")}
          >
            {isSubmitting ? (
              <LoaderCircle
                aria-hidden="true"
                className="size-4 animate-spin"
              />
            ) : (
              <Check aria-hidden="true" className="size-4" />
            )}
            <span>{isSubmitting ? t("addPoint.saving") : t("addPoint.save")}</span>
          </Button>
        </footer>
      </form>
    </Dialog>
  );
}
