import {
  BookCopy,
  BookOpen,
  CalendarDays,
  ClipboardList,
  Crown,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  LayoutDashboard,
  ListChecks,
  type LucideIcon,
  Receipt,
  ScrollText,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCog,
  Users,
  Wallet,
  BarChart3,
  Search,
  MessagesSquare,
} from "lucide-react";
import type { Permission } from "@/lib/auth/permissions";
import type { Dictionary } from "@/lib/i18n";

export type NavKey = Exclude<keyof Dictionary["nav"], "groups" | "portal">;
export type NavGroupKey = keyof Dictionary["nav"]["groups"];

export type NavItem = {
  key: NavKey;
  href: string;
  icon: LucideIcon;
  /** Visible when the user has ANY of these permissions. */
  anyOf: Permission[];
  /** Set while the module is not implemented yet; rendered disabled with a phase badge. */
  phase?: number;
};

export type NavGroup = { key: NavGroupKey; items: NavItem[] };

export const ADMIN_NAV: NavGroup[] = [
  {
    key: "overview",
    items: [{ key: "dashboard", href: "/admin", icon: LayoutDashboard, anyOf: ["dashboard.view"] }],
  },
  {
    key: "operations",
    items: [
      { key: "customers", href: "/admin/customers", icon: Users, anyOf: ["customers.read"] },
      {
        key: "orders",
        href: "/admin/orders",
        icon: ClipboardList,
        anyOf: ["orders.read_all", "orders.read_assigned"],
      },
      { key: "services", href: "/admin/services", icon: Sparkles, anyOf: ["services.read"] },
      { key: "readyResearch", href: "/admin/ready-research", icon: BookCopy, anyOf: ["services.read"] },
      { key: "support", href: "/admin/support", icon: MessagesSquare, anyOf: ["support.manage"] },
      { key: "tasks", href: "/admin/tasks", icon: ListChecks, anyOf: ["tasks.read_all", "dashboard.view"] },
      { key: "employees", href: "/admin/employees", icon: UserCog, anyOf: ["employees.read"] },
      { key: "calendar", href: "/admin/calendar", icon: CalendarDays, anyOf: ["calendar.read"] },
    ],
  },
  {
    key: "finance",
    items: [
      { key: "invoices", href: "/admin/invoices", icon: FileText, anyOf: ["finance.read"] },
      { key: "payments", href: "/admin/payments", icon: Wallet, anyOf: ["finance.read"] },
      { key: "expenses", href: "/admin/expenses", icon: Receipt, anyOf: ["expenses.read"] },
      { key: "reports", href: "/admin/reports", icon: BarChart3, anyOf: ["reports.view"] },
      {
        key: "subscriptions",
        href: "/admin/subscriptions",
        icon: Crown,
        anyOf: ["subscriptions.manage", "reports.view"],
      },
    ],
  },
  {
    key: "knowledge",
    items: [
      { key: "documents", href: "/admin/documents", icon: FolderOpen, anyOf: ["documents.read"] },
      { key: "library", href: "/admin/library", icon: BookOpen, anyOf: ["library.read"] },
      { key: "research", href: "/admin/research", icon: Search, anyOf: ["library.read"] },
      { key: "import", href: "/admin/import", icon: FileSpreadsheet, anyOf: ["import.run"] },
    ],
  },
  {
    key: "system",
    items: [
      { key: "users", href: "/admin/users", icon: ShieldCheck, anyOf: ["users.read"] },
      { key: "settings", href: "/admin/settings", icon: Settings, anyOf: ["settings.read"] },
      { key: "audit", href: "/admin/audit", icon: ScrollText, anyOf: ["audit.read"] },
    ],
  },
];

/** Groups/items visible to a user with the given permissions (empty groups removed). */
export function visibleNav(permissions: ReadonlySet<string> | readonly string[]): NavGroup[] {
  const set = permissions instanceof Set ? permissions : new Set(permissions as readonly string[]);
  return ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.anyOf.some((p) => set.has(p))) })).filter(
    (g) => g.items.length > 0,
  );
}

/** Route prefixes that are implemented (used to decide whether search results are navigable). */
export function implementedPrefixes(): string[] {
  return ADMIN_NAV.flatMap((g) => g.items)
    .filter((i) => !i.phase && i.href !== "/admin")
    .map((i) => i.href);
}

/** Phase in which a given admin route becomes available (undefined = available now). */
export function phaseForHref(href: string): number | undefined {
  const item = ADMIN_NAV.flatMap((g) => g.items).find((i) => i.href !== "/admin" && href.startsWith(i.href));
  return item?.phase;
}

export function isActive(pathname: string, href: string): boolean {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}
