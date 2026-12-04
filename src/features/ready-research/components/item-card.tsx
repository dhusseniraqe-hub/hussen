import { BookCopy } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { fmt, formatMoney, formatNumber } from "@/lib/i18n/format";
import type { Enums } from "@/types/database";

export type ReadyResearchSummary = {
  id: string;
  title: string;
  field: string | null;
  academic_level: Enums<"academic_level"> | null;
  language: string;
  pages: number | null;
  summary: string;
  price: number;
};

export function ReadyResearchCard({
  item,
  href,
  t,
  locale,
}: {
  item: ReadyResearchSummary;
  href: string;
  t: Dictionary;
  locale: Locale;
}) {
  const rr = t.readyResearch;
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex items-start gap-2 text-base leading-snug">
          <BookCopy className="mt-0.5 size-4 shrink-0 text-secondary" aria-hidden />
          <Link href={href} className="hover:underline">
            {item.title}
          </Link>
        </CardTitle>
        <CardDescription className="line-clamp-3">{item.summary}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-1">
        {item.field && <Badge variant="outline">{item.field}</Badge>}
        {item.academic_level && <Badge variant="outline">{t.academicLevels[item.academic_level]}</Badge>}
        <Badge variant="outline">{rr.languages[item.language as "ar"] ?? item.language}</Badge>
        {item.pages && <Badge variant="outline">{fmt(rr.pagesN, { n: formatNumber(item.pages, locale) })}</Badge>}
      </CardContent>
      <CardFooter className="mt-auto flex items-center justify-between gap-2">
        <span className="font-semibold">{formatMoney(item.price, locale)}</span>
        <Link href={href} className="text-sm text-secondary hover:underline">
          {rr.details}
        </Link>
      </CardFooter>
    </Card>
  );
}
