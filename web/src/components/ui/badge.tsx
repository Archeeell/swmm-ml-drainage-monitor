import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border font-medium [&_svg]:shrink-0",
  {
    variants: {
      tone: {
        neutral: "border-border bg-subtle text-muted-foreground",
        demo: "border-dashed border-border-strong bg-card text-muted-foreground",
        simulation: "border-sim-border bg-sim-soft text-sim",
        safe: "border-status-safe-border bg-status-safe-soft text-status-safe",
        warning:
          "border-status-warning-border bg-status-warning-soft text-status-warning",
        flood:
          "border-status-flood-border bg-status-flood-soft text-status-flood",
        unknown:
          "border-status-unknown-border bg-status-unknown-soft text-status-unknown",
      },
      size: {
        sm: "h-5 px-2 text-[11px] [&_svg]:size-3",
        md: "h-6 px-2 text-xs [&_svg]:size-3.5",
        lg: "h-7 px-2.5 text-[13px] [&_svg]:size-4",
      },
    },
    defaultVariants: {
      tone: "neutral",
      size: "md",
    },
  },
);

export interface BadgeProps
  extends ComponentProps<"span">, VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, size, ...props }: BadgeProps) {
  return (
    <span
      className={cn(badgeVariants({ tone, size }), className)}
      {...props}
    />
  );
}
