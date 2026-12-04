import { BookCopy, Search } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/states/empty-state";
import { PageHeader } from "@/components/states/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ReadyResearchCard } from "@/features/ready-research/components/item-card";
import { listPublishedReadyResearch } from "@/features/ready-research/queries";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.readyResearch.title, description: t.readyResearch.subtitle };
}

export default async function ReadyResearchCatalogPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.slice(0, 100) : "";
  const { t, locale } = await getI18n();
  const items = await listPublishedReadyResearch({ q: query });
  const rr = t.readyResearch;

  return (
    <div className="grid gap-6">
      <PageHeader title={rr.title} description={rr.subtitle} />
      <form role="search" className="flex max-w-xl gap-2">
        <Input name="q" defaultValue={query} placeholder={rr.searchPlaceholder} aria-label={t.common.search} />
        <Button type="submit" variant="outline">
          <Search /> {t.common.search}
        </Button>
      </form>
      {items.length === 0 ? (
        <EmptyState icon={BookCopy} title={rr.emptyPublic} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <ReadyResearchCard key={item.id} item={item} href={`/ready-research/${item.id}`} t={t} locale={locale} />
          ))}
        </div>
      )}
      <Alert>
        <AlertTitle>{rr.integrityTitle}</AlertTitle>
        <AlertDescription>{rr.integrity}</AlertDescription>
      </Alert>
    </div>
  );
}
