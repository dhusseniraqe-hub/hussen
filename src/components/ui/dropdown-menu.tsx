"use client";

import { Check } from "lucide-react";
import { DropdownMenu as P } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const DropdownMenu = (props: ComponentProps<typeof P.Root>) => <P.Root data-slot="dropdown-menu" {...props} />;
export const DropdownMenuTrigger = (props: ComponentProps<typeof P.Trigger>) => (
  <P.Trigger data-slot="dropdown-menu-trigger" {...props} />
);
export const DropdownMenuGroup = (props: ComponentProps<typeof P.Group>) => (
  <P.Group data-slot="dropdown-menu-group" {...props} />
);
export const DropdownMenuRadioGroup = (props: ComponentProps<typeof P.RadioGroup>) => (
  <P.RadioGroup data-slot="dropdown-menu-radio-group" {...props} />
);

export function DropdownMenuContent({ className, sideOffset = 4, ...props }: ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        className={cn(
          "z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-[8rem] overflow-x-hidden overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md",
          "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
          className,
        )}
        {...props}
      />
    </P.Portal>
  );
}

const itemBase =
  "relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none select-none focus:bg-muted data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

export function DropdownMenuItem({
  className,
  variant = "default",
  ...props
}: ComponentProps<typeof P.Item> & { variant?: "default" | "destructive" }) {
  return (
    <P.Item
      data-slot="dropdown-menu-item"
      data-variant={variant}
      className={cn(itemBase, variant === "destructive" && "text-destructive focus:bg-destructive/10", className)}
      {...props}
    />
  );
}

export function DropdownMenuRadioItem({ className, children, ...props }: ComponentProps<typeof P.RadioItem>) {
  return (
    <P.RadioItem data-slot="dropdown-menu-radio-item" className={cn(itemBase, "ps-8", className)} {...props}>
      <span className="pointer-events-none absolute start-2 flex size-3.5 items-center justify-center">
        <P.ItemIndicator>
          <Check className="size-4" />
        </P.ItemIndicator>
      </span>
      {children}
    </P.RadioItem>
  );
}

export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof P.Label>) {
  return (
    <P.Label data-slot="dropdown-menu-label" className={cn("px-2 py-1.5 text-sm font-medium", className)} {...props} />
  );
}

export function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof P.Separator>) {
  return (
    <P.Separator
      data-slot="dropdown-menu-separator"
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}
