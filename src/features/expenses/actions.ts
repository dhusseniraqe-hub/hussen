"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { fieldErrors } from "@/lib/validation/auth";
import { expenseSchema, salaryRunSchema } from "@/lib/validation/finance";

function done() {
  revalidatePath("/admin/expenses");
  revalidatePath("/admin");
}

export async function saveExpenseAction(id: string | null, input: unknown): Promise<ActionResult> {
  const auth = await authorize("expenses.write");
  if (!isAuthorized(auth)) return auth;
  if (id !== null && !z.uuid().safeParse(id).success) return fail("invalid");
  const parsed = expenseSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;
  const row = {
    category: v.category,
    description: v.description,
    amount: v.amount,
    expense_date: v.expenseDate,
    paid_to: v.paidTo,
    payment_method: v.paymentMethod,
  };
  const { error } = id
    ? await auth.supabase.from("expenses").update(row).eq("id", id).neq("category", "salary")
    : await auth.supabase.from("expenses").insert(row);
  if (error) return dbFail(error);
  done();
  return ok();
}

export async function deleteExpenseAction(id: string): Promise<ActionResult> {
  const auth = await authorize("expenses.write");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(id).success) return fail("invalid");
  const { data, error } = await auth.supabase.from("expenses").delete().eq("id", id).select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  done();
  return ok();
}

export async function generateSalariesAction(input: unknown): Promise<ActionResult<{ count: number }>> {
  const auth = await authorize("expenses.write");
  if (!isAuthorized(auth)) return auth;
  const parsed = salaryRunSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const { data, error } = await auth.supabase.rpc("generate_salaries", { p_period: `${parsed.data.period}-01` });
  if (error) return dbFail(error);
  done();
  return ok({ count: data ?? 0 });
}
