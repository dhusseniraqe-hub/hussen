import { NextResponse, type NextRequest } from "next/server";
import { customerStatement, financeReport, operationsReport } from "@/features/reports/queries";
import { financeSheets, operationsSheets, statementSheet } from "@/features/reports/sheets";
import { getSession } from "@/lib/auth/session";
import { toCsv, toXlsx, type Sheet } from "@/lib/files/tabular";
import { getDictionary } from "@/lib/i18n";
import { LOCALE_META } from "@/lib/i18n/config";
import { todayInBaghdad } from "@/lib/i18n/dates";
import { getLocale } from "@/lib/i18n/server";
import { RATE_LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { reportRange } from "@/lib/validation/finance";

/** GET /admin/reports/export?tab=finance|operations|statement&format=xlsx|csv&from&to&customer */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session?.isStaff || !session.can("reports.export") || session.needsMfa) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const { limit, windowMs } = RATE_LIMITS.mutation;
  if (!(await rateLimit(`export:${session.userId}`, limit, windowMs)).allowed) {
    return new NextResponse("Too many requests", { status: 429 });
  }

  const sp = request.nextUrl.searchParams;
  const tab = sp.get("tab");
  const format = sp.get("format") === "csv" ? "csv" : "xlsx";
  const locale = await getLocale();
  const t = getDictionary(locale);
  const { from, to } = reportRange(
    { from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined },
    todayInBaghdad(),
  );

  let sheets: Sheet[];
  let name: string;
  if (tab === "finance") {
    if (!session.can("finance.read")) return new NextResponse("Forbidden", { status: 403 });
    sheets = financeSheets(await financeReport(from, to), t);
    name = `finance_${from}_${to}`;
  } else if (tab === "operations") {
    sheets = operationsSheets(await operationsReport(from, to), t, locale);
    name = `operations_${from}_${to}`;
  } else if (tab === "statement") {
    const customer = sp.get("customer") ?? "";
    if (!/^[0-9a-f-]{36}$/.test(customer) || !session.can("finance.read"))
      return new NextResponse("Bad request", { status: 400 });
    const st = await customerStatement(customer);
    if (!st.customer) return new NextResponse("Not found", { status: 404 });
    sheets = statementSheet(st.rows, t, t.reports.statement);
    name = `statement_${st.customer.customer_number ?? customer.slice(0, 8)}`;
  } else {
    return new NextResponse("Bad request", { status: 400 });
  }

  const headers = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  if (format === "csv") {
    headers.set("Content-Type", "text/csv; charset=utf-8");
    headers.set("Content-Disposition", `attachment; filename="${name}.csv"`);
    return new NextResponse(toCsv(sheets), { headers });
  }
  const buf = await toXlsx(sheets, LOCALE_META[locale].dir === "rtl");
  headers.set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  headers.set("Content-Disposition", `attachment; filename="${name}.xlsx"`);
  return new NextResponse(Buffer.from(buf), { headers });
}
