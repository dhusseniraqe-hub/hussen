import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { grantableRoles, PERMISSIONS, ROLE_PERMISSIONS, ROLE_RANK, ROLES, STAFF_ROLES } from "@/lib/auth/permissions";
import { ADMIN_NAV, visibleNav } from "@/lib/navigation/admin-nav";

const MIGRATIONS = resolve(__dirname, "../../supabase/migrations");
const migration = readFileSync(resolve(MIGRATIONS, "20261202000200_identity_rbac.sql"), "utf8");
/** Later migrations add permissions (and grant them) with the same statement shapes. */
const allMigrations = readdirSync(MIGRATIONS)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(resolve(MIGRATIONS, f), "utf8"));

describe("RBAC catalogue mirrors the database migration", () => {
  it("every permission in TS exists in SQL and vice versa", () => {
    const sqlPerms = [...allMigrations.join("\n").matchAll(/^\s*\('([a-z_]+\.[a-z_]+)',\s*'[a-z_]+',/gm)]
      .map((m) => m[1])
      .sort();
    expect([...PERMISSIONS].sort()).toEqual(sqlPerms);
  });

  it("every role in TS exists in SQL with the same rank", () => {
    const sqlRoles = Object.fromEntries(
      [...migration.matchAll(/\(\d+,\s*'([a-z_]+)',\s*'[^']+',\s*'[^']+',\s*(true|false),\s*(\d+)\)/g)].map((m) => [
        m[1],
        Number(m[3]),
      ]),
    );
    expect(sqlRoles).toEqual(ROLE_RANK);
  });

  it("explicit role permission arrays match the SQL arrays", () => {
    for (const [roleId, role] of [
      [3, "accountant"],
      [4, "academic_specialist"],
      [5, "employee"],
    ] as const) {
      const sql = allMigrations
        .flatMap((m) => [...m.matchAll(new RegExp(`select ${roleId}, unnest\\(array\\[([\\s\\S]*?)\\]\\)`, "g"))])
        .flatMap((b) => [...b[1]!.matchAll(/'([a-z_.]+)'/g)].map((m) => m[1]))
        .sort();
      expect([...ROLE_PERMISSIONS[role]].sort(), role).toEqual(sql);
    }
  });
});

describe("role model", () => {
  it("portal roles hold no staff permissions", () => {
    for (const role of ["student", "researcher"] as const) {
      expect(ROLE_PERMISSIONS[role]).toEqual(["portal.access", "research.use", "ai.use"]);
    }
  });
  it("only super_admin can manage roles", () => {
    const holders = ROLES.filter((r) => ROLE_PERMISSIONS[r].includes("roles.manage"));
    expect(holders).toEqual(["super_admin"]);
  });
  it("employees cannot see finance", () => {
    const p = ROLE_PERMISSIONS.employee;
    expect(p.some((x) => x.startsWith("finance.") || x.startsWith("expenses."))).toBe(false);
  });
  it("staff roles all have dashboard.view (used to detect pending MFA)", () => {
    for (const r of STAFF_ROLES) expect(ROLE_PERMISSIONS[r]).toContain("dashboard.view");
  });
});

describe("grantableRoles (mirrors public.assign_role)", () => {
  it("super admin may grant every role", () => {
    expect(grantableRoles(["super_admin"], new Set(ROLE_PERMISSIONS.super_admin))).toEqual([...ROLES]);
  });
  it("office manager may grant only lower-ranked roles", () => {
    const g = grantableRoles(["office_manager"], new Set(ROLE_PERMISSIONS.office_manager));
    expect(g).not.toContain("super_admin");
    expect(g).not.toContain("office_manager");
    expect(g).toContain("employee");
  });
  it("users without users.manage cannot grant anything", () => {
    expect(grantableRoles(["accountant"], new Set(ROLE_PERMISSIONS.accountant))).toEqual([]);
  });
});

describe("admin navigation", () => {
  it("students see no admin navigation", () => {
    expect(visibleNav(ROLE_PERMISSIONS.student)).toEqual([]);
  });
  it("employees do not see finance or system modules", () => {
    const keys = visibleNav(ROLE_PERMISSIONS.employee).flatMap((g) => g.items.map((i) => i.key));
    expect(keys).not.toContain("payments");
    expect(keys).not.toContain("users");
    expect(keys).toContain("dashboard");
  });
  it("every nav item references known permissions", () => {
    for (const item of ADMIN_NAV.flatMap((g) => g.items)) {
      for (const p of item.anyOf) expect(PERMISSIONS).toContain(p);
    }
  });
});
