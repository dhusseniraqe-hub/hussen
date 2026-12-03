"use client";

import { X } from "lucide-react";
import { Dialog as P } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Sheet = (props: ComponentProps<typeof P.Root>) => <P.Root data-slot="sheet" {...props} />;
export const SheetTrigger = (props: ComponentProps<typeof P.Trigger>) => (
  <P.Trigger data-slot="sheet-trigger" {...props} />
);
export const SheetTitle = ({ className, ...props }: ComponentProps<typeof P.Title>) => (
  <P.Title className={cn("font-semibold", className)} {...props} />
);

/** Side sheet that opens from the inline-start edge (right in RTL, left in LTR). */
export function SheetContent({
  className,
  children,
  closeLabel = "Close",
  ...props
}: ComponentProps<typeof P.Content> & { closeLabel?: string }) {
  return (
    <P.Portal>
      <P.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
      <P.Content
        data-slot="sheet-content"
        className={cn(
          "fixed inset-y-0 start-0 z-50 flex h-full w-72 max-w-[85vw] flex-col border-e bg-sidebar text-sidebar-foreground shadow-lg",
          "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0",
          className,
        )}
        {...props}
      >
        {children}
        <P.Close className="absolute end-3 top-3 rounded-xs opacity-70 hover:opacity-100 focus:ring-2 focus:ring-ring focus:outline-hidden">
          <X className="size-4" />
          <span className="sr-only">{closeLabel}</span>
        </P.Close>
      </P.Content>
    </P.Portal>
  );
}
