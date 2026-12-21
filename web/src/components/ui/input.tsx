import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends ComponentProps<"input"> {
  invalid?: boolean;
}

export function Input({ className, invalid, ...props }: InputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(
        "h-10 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-sm text-foreground tabular-nums",
        "outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-muted-foreground",
        "hover:border-border-strong focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/30",
        "aria-invalid:border-status-flood aria-invalid:focus-visible:ring-status-flood/30",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
