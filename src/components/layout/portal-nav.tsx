"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

const ITEMS = [
  { key: "home", href: "/portal" },
  { key: "services", href: "/portal/services" },
  { key: "readyResearch", href: "/portal/ready-research" },
  { key: "orders", href: "/portal/orders" },
  { key: "invoices", href: "/portal/invoices" },
  { key: "research", href: "/portal/research" },
  { key: "references", href: "/portal/references" },
  { key: "workspace", href: "/portal/workspace" },
  { key: "ai", href: "/portal/ai" },
  { key: "plans", href: "/portal/plans" },
  { key: "support", href: "/portal/support" },
  { key: "help", href: "/portal/help" },
] as const;

export function PortalNav() {
  const { t } = useI18n();
  const pathname = usePathname();
  return (
    <nav aria-label={t.portal.title} className="-mb-px flex gap-1 overflow-x-auto">
      {ITEMS.map((item) => {
        const active = item.href === "/portal" ? pathname === "/portal" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "border-b-2 px-3 py-2.5 text-sm whitespace-nowrap transition-colors",
              active
                ? "border-secondary font-medium text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.portalNav[item.key]}
          </Link>
        );
      })}
    </nav>
  );
}
