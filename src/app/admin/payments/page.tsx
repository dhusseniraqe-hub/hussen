import { Wallet } from "lucide-react";
import type { Metadata } from "next";
import { FilterBar } from "@/components/data/filter-bar";
import { EmptyState } from "@/components/states/empty-state";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Pagination } from "@/components/states/pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { PaymentsTable } from "@/features/finance/components/payments-table";
import { FINANCE_PAGE_SIZE, listPayments } from "@/features/finance/queries";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";
import { listParams } from "@/lib/validation/operations";
import { Constants, type Enums } from "@/types/database";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.payments.title };
}

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function PaymentsPage({ searchParams }: { searchParams: SP }) {
  const session = await requireStaff("/admin/payments");
  const { t } = await getI18n();
  if (!session.can("finance.read")) return <ForbiddenState />;
  const { q, page, one } = listParams(await searchParams);
  const status = (Constants.public.Enums.payment_status as readonly string[]).includes(one("status"))
    ? (one("status") as Enums<"payment_status">)
    : null;
  const { rows, total } = await listPayments({ status, q, page });

  return (
    <>
      <PageHeader title={t.payments.title} description={t.payments.subtitle} />
      <Alert className="mb-4">
        <AlertDescription>{t.payments.gatewaysNote}</AlertDescription>
      </Alert>
      <Card>
        <CardContent className="grid gap-4">
          <FilterBar
            t={t}
            basePath="/admin/payments"
            q={q}
            placeholder={`${t.payments.number} / ${t.payments.reference}`}
          >
            <NativeSelect name="status" defaultValue={status ?? ""} aria-label={t.payments.status} className="w-44">
              <option value="">{t.payments.filters.all}</option>
              {Constants.public.Enums.payment_status.map((s) => (
                <option key={s} value={s}>
                  {t.payments.statuses[s]}
                </option>
              ))}
            </NativeSelect>
          </FilterBar>
          {rows.length === 0 ? (
            <EmptyState icon={Wallet} title={t.payments.empty} />
          ) : (
            <PaymentsTable
              payments={rows}
              showContext
              canAttach={session.can("finance.write") && session.can("documents.write")}
              canConfirm={session.can("payments.confirm")}
              canWrite={session.can("finance.write")}
            />
          )}
          <Pagination
            t={t}
            page={page}
            total={total}
            pageSize={FINANCE_PAGE_SIZE}
            basePath="/admin/payments"
            params={{ q: q || undefined, status: status ?? undefined }}
          />
        </CardContent>
      </Card>
    </>
  );
}
