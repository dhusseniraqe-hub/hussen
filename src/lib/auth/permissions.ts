/**
 * RBAC catalogue — mirrors supabase/migrations/20261202000200_identity_rbac.sql.
 * The database is the source of truth (RLS + public.my_permissions()); this file
 * gives the UI and server code type-safe permission names. A unit test keeps both in sync.
 */
export const PERMISSIONS = [
  "dashboard.view",
  "customers.read",
  "customers.write",
  "customers.archive",
  "orders.read_all",
  "orders.read_assigned",
  "orders.write",
  "orders.assign",
  "services.read",
  "services.manage",
  "employees.read",
  "employees.manage",
  "tasks.read_all",
  "tasks.manage",
  "finance.read",
  "finance.write",
  "payments.confirm",
  "expenses.read",
  "expenses.write",
  "documents.read",
  "documents.write",
  "documents.delete",
  "library.read",
  "library.manage",
  "calendar.read",
  "calendar.write",
  "reports.view",
  "reports.export",
  "import.run",
  "users.read",
  "users.manage",
  "roles.manage",
  "settings.read",
  "settings.manage",
  "audit.read",
  "subscriptions.manage",
  "support.manage",
  "portal.access",
  "research.use",
  "ai.use",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLES = [
  "super_admin",
  "office_manager",
  "accountant",
  "academic_specialist",
  "employee",
  "researcher",
  "student",
] as const;

export type Role = (typeof ROLES)[number];

export const STAFF_ROLES: readonly Role[] = [
  "super_admin",
  "office_manager",
  "accountant",
  "academic_specialist",
  "employee",
];

export const ROLE_RANK: Record<Role, number> = {
  super_admin: 100,
  office_manager: 80,
  accountant: 50,
  academic_specialist: 50,
  employee: 40,
  researcher: 10,
  student: 10,
};

const PORTAL: Permission[] = ["portal.access", "research.use", "ai.use"];
const ADMIN_ALL = PERMISSIONS.filter((p) => !PORTAL.includes(p));

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  super_admin: ADMIN_ALL,
  office_manager: ADMIN_ALL.filter((p) => p !== "roles.manage"),
  accountant: [
    "dashboard.view",
    "customers.read",
    "orders.read_all",
    "services.read",
    "finance.read",
    "finance.write",
    "payments.confirm",
    "expenses.read",
    "expenses.write",
    "documents.read",
    "calendar.read",
    "reports.view",
    "reports.export",
  ],
  academic_specialist: [
    "dashboard.view",
    "customers.read",
    "orders.read_all",
    "orders.write",
    "services.read",
    "tasks.read_all",
    "tasks.manage",
    "documents.read",
    "documents.write",
    "library.read",
    "library.manage",
    "calendar.read",
    "calendar.write",
    "support.manage",
  ],
  employee: [
    "dashboard.view",
    "customers.read",
    "orders.read_assigned",
    "services.read",
    "documents.read",
    "documents.write",
    "library.read",
    "calendar.read",
    "calendar.write",
    "support.manage",
  ],
  researcher: PORTAL,
  student: PORTAL,
};

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}

export function isStaffRole(role: string): boolean {
  return (STAFF_ROLES as readonly string[]).includes(role);
}

/** Roles the actor may grant/revoke (mirrors public.assign_role rules). */
export function grantableRoles(actorRoles: readonly string[], actorPermissions: ReadonlySet<string>): Role[] {
  if (!actorPermissions.has("users.manage")) return [];
  if (actorPermissions.has("roles.manage")) return [...ROLES];
  const myRank = Math.max(0, ...actorRoles.map((r) => ROLE_RANK[r as Role] ?? 0));
  return ROLES.filter((r) => ROLE_RANK[r] < myRank);
}
