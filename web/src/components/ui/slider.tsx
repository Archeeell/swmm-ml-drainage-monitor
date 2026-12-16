import * as React from "react";
import { cn } from "@/lib/utils";

export interface SliderProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> {
  value: number[];
  onValueChange?: (value: number[]) => void;
}

/**
 * Accessible slider component using native HTML range input.
 * Follows the shadcn/ui pattern with Tailwind styling.
 */
const Slider = React.forwardRef<HTMLInputElement, SliderProps>(
  ({ className, value, onValueChange, min, max, step, disabled, ...props }, ref) => {
    const currentValue = value[0] ?? 0;

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const newValue = parseFloat(e.target.value);
      onValueChange?.([newValue]);
    };

    return (
      <input
        ref={ref}
        type="range"
        value={currentValue}
        onChange={handleChange}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        className={cn(
          "w-full h-2 rounded-lg appearance-none cursor-pointer",
          "bg-secondary",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          "[&::-webkit-slider-thumb]:appearance-none",
          "[&::-webkit-slider-thumb]:h-5",
          "[&::-webkit-slider-thumb]:w-5",
          "[&::-webkit-slider-thumb]:rounded-full",
          "[&::-webkit-slider-thumb]:bg-primary",
          "[&::-webkit-slider-thumb]:border-2",
          "[&::-webkit-slider-thumb]:border-background",
          "[&::-webkit-slider-thumb]:shadow-sm",
          "[&::-webkit-slider-thumb]:transition-colors",
          "[&::-webkit-slider-thumb]:hover:bg-primary/90",
          "[&::-webkit-slider-thumb]:focus:outline-none",
          "[&::-webkit-slider-thumb]:focus:ring-2",
          "[&::-webkit-slider-thumb]:focus:ring-ring",
          "[&::-webkit-slider-thumb]:focus:ring-offset-2",
          "[&::-webkit-slider-thumb]:disabled:bg-muted",
          "[&::-moz-range-thumb]:h-5",
          "[&::-moz-range-thumb]:w-5",
          "[&::-moz-range-thumb]:rounded-full",
          "[&::-moz-range-thumb]:bg-primary",
          "[&::-moz-range-thumb]:border-2",
          "[&::-moz-range-thumb]:border-background",
          "[&::-moz-range-thumb]:shadow-sm",
          "[&::-moz-range-thumb]:transition-colors",
          "[&::-moz-range-thumb]:hover:bg-primary/90",
          "[&::-moz-range-thumb]:focus:outline-none",
          "[&::-moz-range-thumb]:focus:ring-2",
          "[&::-moz-range-thumb]:focus:ring-ring",
          "[&::-moz-range-thumb]:focus:ring-offset-2",
          "[&::-moz-range-thumb]:disabled:bg-muted",
          className,
        )}
        {...props}
      />
    );
  },
);
Slider.displayName = "Slider";

export { Slider };
