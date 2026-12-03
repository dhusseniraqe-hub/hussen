"use client";

import { Tooltip as P } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const TooltipProvider = ({ delayDuration = 200, ...props }: ComponentProps<typeof P.Provider>) => (
  <P.Provider delayDuration={delayDuration} {...props} />
);
export const Tooltip = (props: ComponentProps<typeof P.Root>) => <P.Root data-slot="tooltip" {...props} />;
export const TooltipTrigger = (props: ComponentProps<typeof P.Trigger>) => (
  <P.Trigger data-slot="tooltip-trigger" {...props} />
);

export function TooltipContent({ className, sideOffset = 6, ...props }: ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          "z-50 w-fit rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground animate-in fade-in-0 zoom-in-95",
          className,
        )}
        {...props}
      />
    </P.Portal>
  );
}
