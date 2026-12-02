import "server-only";
import { createClient } from "@/lib/supabase/server";
import { sanitizeSearch } from "@/features/users/queries";
import type { Enums, Tables } from "@/types/database";

export const CUSTOMERS_PAGE_SIZE = 25;

export type CustomerListRow = Pick<
  Tables<"customers">,
  | "id"
  | "customer_number"
  | "full_name"
  | "phone"
  | "academic_level"
  | "university_id"
  | "archived_at"
  | "created_at"
  | "profile_id"
>;

export async function listCustomers(opts: {
  q: string;
  level: Enums<"academic_level"> | null;
  universityId: string | null;
  archived: boolean;
  page: number;
}) {
  const supabase = await createClient();
  const from = (opts.page - 1) * CUSTOMERS_PAGE_SIZE;
  let query = supabase
    .from("customers")
    .select(
      "id, customer_number, full_name, phone, academic_level, university_id, archived_at, created_at, profile_id",
      {
        count: "exact",
      },
    )
    .order("created_at", { ascending: false })
    .range(from, from + CUSTOMERS_PAGE_SIZE - 1);

  query = opts.archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  const term = sanitizeSearch(opts.q);
  if (term)
    query = query.or(
      `full_name.ilike.%${term}%,phone.ilike.%${term}%,customer_number.ilike.%${term}%,email.ilike.%${term}%`,
    );
  if (opts.level) query = query.eq("academic_level", opts.level);
  if (opts.universityId) query = query.eq("university_id", opts.universityId);

  const { data, count, error } = await query;
  if (error) throw new Error("customers_query_failed");
  return { rows: (data ?? []) as CustomerListRow[], total: count ?? 0 };
}

export async function getCustomer(id: string) {
  const supabase = await createClient();
  const { data: customer } = await supabase.from("customers").select("*").eq("id", id).maybeSingle();
  if (!customer) return null;

  const [orders, linked, university, department] = await Promise.all([
    supabase
      .from("orders")
      .select("id, order_number, title, status, priority, due_date, total, remaining, created_at")
      .eq("customer_id", id)
      .order("created_at", { ascending: false })
      .limit(100),
    customer.profile_id
      ? supabase.from("profiles").select("id, full_name, email").eq("id", customer.profile_id).maybeSingle()
      : Promise.resolve({ data: null }),
    customer.university_id
      ? supabase.from("universities").select("name_ar, name_en").eq("id", customer.university_id).maybeSingle()
      : Promise.resolve({ data: null }),
    customer.department_id
      ? supabase.from("departments").select("name_ar, name_en").eq("id", customer.department_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const orderRows = orders.data ?? [];
  const active = orderRows.filter((o) => o.status !== "cancelled");
  return {
    customer,
    orders: orderRows,
    linkedProfile: linked.data,
    university: university.data,
    department: department.data,
    totals: {
      count: orderRows.length,
      billed: active.reduce((s, o) => s + Number(o.total), 0),
      remaining: active.reduce((s, o) => s + Number(o.remaining), 0),
    },
  };
}
