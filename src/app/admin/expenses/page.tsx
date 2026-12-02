import { Receipt, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { ConfirmAction } from "@/components/data/confirm-action";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { deleteExpenseAction } from "@/features/expenses/actions";
import { ExpenseDialog } from "@/features/expenses/components/expense-dialog";
import { SalaryRun } from "@/features/expenses/components/salary-run";
import { listExpenses } from "@/features/expenses/queries";
import { requireStaff } from "@/lib/auth/session";
import { todayInBaghdad } from "@/lib/i18n/dates";
import { formatDate, formatMoney } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { EXPENSE_CATEGORIES, reportRange } from "@/lib/validation/finance";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.expenses.title };
}

type SP = Promise<{ from?: string; to?: string; category?: string }>;

export default async function ExpensesPage({ searchParams }: { searchParams: SP }) {
  const session = await requireStaff("/admin/expenses");
  const { t, locale } = await getI18n();
  if (!session.can("expenses.read")) return <ForbiddenState />;
  const sp = await searchParams;
  const { from, to } = reportRange(sp, todayInBaghdad());
  const allCats = ["salary", ...EXPENSE_CATEGORIES] as const;
  const category = (allCats as readonly string[]).includes(sp.category ?? "")
    ? (sp.category as (typeof allCats)[number])
    : null;
  const { rows, total } = await listExpenses({ from, to, category });
  const canWrite = session.can("expenses.write");

  return (
    <>
      <PageHeader
        title={t.expenses.title}
        description={t.expenses.subtitle}
        actions={
          canWrite && (
            <>
              <SalaryRun />
              <ExpenseDialog />
            </>
          )
        }
      />
      <Card>
        <CardContent className="grid gap-4">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <div className="grid gap-1">
              <Label htmlFor="from">{t.expenses.from}</Label>
              <Input id="from" name="from" type="date" dir="ltr" defaultValue={from} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="to">{t.expenses.to}</Label>
              <Input id="to" name="to" type="date" dir="ltr" defaultValue={to} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="category">{t.expenses.category}</Label>
              <NativeSelect id="category" name="category" defaultValue={category ?? ""} className="w-44">
                <option value="">{t.common.all}</option>
                {allCats.map((c) => (
                  <option key={c} value={c}>
                    {t.expenses.categories[c]}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <Button type="submit" variant="secondary">
              {t.ops.apply}
            </Button>
          </form>

          {rows.length === 0 ? (
            <EmptyState icon={Receipt} title={t.expenses.empty} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.expenses.date}</TableHead>
                  <TableHead>{t.expenses.category}</TableHead>
                  <TableHead>{t.expenses.description}</TableHead>
                  <TableHead>{t.expenses.paidTo}</TableHead>
                  <TableHead>{t.expenses.amount}</TableHead>
                  {canWrite && <TableHead />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="whitespace-nowrap">{formatDate(e.expense_date, locale)}</TableCell>
                    <TableCell>
                      {t.expenses.categories[e.category as keyof typeof t.expenses.categories] ?? e.category}
                    </TableCell>
                    <TableCell>{e.description}</TableCell>
                    <TableCell>{e.paid_to ?? "—"}</TableCell>
                    <TableCell className="font-medium whitespace-nowrap">{formatMoney(e.amount, locale)}</TableCell>
                    {canWrite && (
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          {e.category !== "salary" && (
                            <ExpenseDialog
                              expenseId={e.id}
                              initial={{
                                category: e.category as (typeof EXPENSE_CATEGORIES)[number],
                                description: e.description,
                                amount: String(e.amount),
                                expenseDate: e.expense_date,
                                paidTo: e.paid_to ?? "",
                                paymentMethod: e.payment_method ?? "",
                              }}
                            />
                          )}
                          <ConfirmAction
                            trigger={
                              <Button variant="ghost" size="icon" aria-label={t.ops.delete}>
                                <Trash2 className="text-destructive" />
                              </Button>
                            }
                            description={t.expenses.deleteConfirm}
                            confirmLabel={t.ops.delete}
                            destructive
                            action={deleteExpenseAction.bind(null, e.id)}
                            success={t.common.saved}
                          />
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={4}>{t.expenses.total}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatMoney(total, locale)}</TableCell>
                  {canWrite && <TableCell />}
                </TableRow>
              </TableFooter>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
