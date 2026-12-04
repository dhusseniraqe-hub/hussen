import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PurchasePanel } from "@/features/ready-research/components/purchase-panel";
import { getPublishedReadyResearch } from "@/features/ready-research/queries";
import { getSession } from "@/lib/auth/session";
import { fmt, formatMoney, formatNumber } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

const UUID = /^[0-9a-f-]{36}$/;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const { t } = await getI18n();
  const item = UUID.test(id) ? await getPublishedReadyResearch(id) : null;
  return { title: item?.title ?? t.readyResearch.title, description: item?.summary.slice(0, 160) };
}

export default async function ReadyResearchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [{ t, locale }, item, session] = await Promise.all([getI18n(), getPublishedReadyResearch(id), getSession()]);
  if (!item) notFound();
  const rr = t.readyResearch;
  const contents = (item.table_of_contents ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <div className="grid gap-6">
      <Link href="/ready-research" className="text-sm text-muted-foreground hover:underline">
        {rr.viewAll}
      </Link>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="grid gap-6 lg:col-span-2">
          <div className="grid gap-3">
            <h1 className="text-2xl leading-snug font-bold">{item.title}</h1>
            <div className="flex flex-wrap gap-1">
              {item.field && <Badge variant="outline">{item.field}</Badge>}
              {item.academic_level && <Badge variant="outline">{t.academicLevels[item.academic_level]}</Badge>}
              <Badge variant="outline">{rr.languages[item.language as "ar"] ?? item.language}</Badge>
              {item.pages && <Badge variant="outline">{fmt(rr.pagesN, { n: formatNumber(item.pages, locale) })}</Badge>}
            </div>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>{rr.fields.summary}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="leading-relaxed whitespace-pre-line">{item.summary}</p>
            </CardContent>
          </Card>
          {contents.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>{rr.contents}</CardTitle>
              </CardHeader>
              <CardContent>
                <ol className="grid list-inside list-decimal gap-1 text-sm">
                  {contents.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          )}
        </div>
        <div className="grid h-fit gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-normal text-muted-foreground">{rr.price}</CardTitle>
              <p className="text-3xl font-bold">{formatMoney(item.price, locale)}</p>
            </CardHeader>
            <CardContent>
              <PurchasePanel itemId={item.id} session={session} t={t} locale={locale} />
            </CardContent>
          </Card>
          <Alert>
            <AlertTitle>{rr.integrityTitle}</AlertTitle>
            <AlertDescription>{rr.integrity}</AlertDescription>
          </Alert>
        </div>
      </div>
    </div>
  );
}
