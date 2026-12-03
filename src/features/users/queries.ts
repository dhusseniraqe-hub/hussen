import "server-only";
import { createClient } from "@/lib/supabase/server";

export const USERS_PAGE_SIZE = 20;

export type UserRow = {
  id: string;
  full_name: string;
  email: string | null;
  account_type: string;
  is_active: boolean;
  deletion_requested_at: string | null;
  created_at: string;
  roles: string[];
};

/** Strip characters that have meaning in PostgREST filter syntax. */
export function sanitizeSearch(q: string): string {
  return q
    .replace(/[,()*%\\:"']/g, " ")
    .trim()
    .slice(0, 80);
}

export async function listUsers({
  q,
  filter,
  page,
}: {
  q: string;
  filter: "all" | "staff" | "portal" | "deletion";
  page: number;
}) {
  const supabase = await createClient();
  const from = (page - 1) * USERS_PAGE_SIZE;
  let query = supabase
    .from("profiles")
    .select("id, full_name, email, account_type, is_active, deletion_requested_at, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, from + USERS_PAGE_SIZE - 1);

  const term = sanitizeSearch(q);
  if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%`);
  if (filter === "staff") query = query.eq("account_type", "staff");
  if (filter === "deletion") query = query.not("deletion_requested_at", "is", null);
  if (filter === "portal") query = query.in("account_type", ["student", "researcher"]);

  const { data: profiles, count, error } = await query;
  if (error) throw new Error("users_query_failed");

  const ids = (profiles ?? []).map((p) => p.id);
  const [{ data: userRoles }, { data: roles }] = await Promise.all([
    ids.length
      ? supabase.from("user_roles").select("user_id, role_id").in("user_id", ids)
      : Promise.resolve({ data: [] as { user_id: string; role_id: number }[] }),
    supabase.from("roles").select("id, code, rank").order("rank", { ascending: false }),
  ]);
  const codeById = new Map((roles ?? []).map((r) => [r.id, r.code]));
  const rankByCode = new Map((roles ?? []).map((r) => [r.code, r.rank]));

  const rows: UserRow[] = (profiles ?? []).map((p) => ({
    ...p,
    roles: (userRoles ?? [])
      .filter((ur) => ur.user_id === p.id)
      .map((ur) => codeById.get(ur.role_id) ?? "")
      .filter(Boolean)
      .sort((a, b) => (rankByCode.get(b) ?? 0) - (rankByCode.get(a) ?? 0)),
  }));

  return { rows, total: count ?? 0 };
}
