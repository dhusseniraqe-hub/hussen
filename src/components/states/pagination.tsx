import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/lib/i18n";
import { fmt } from "@/lib/i18n/format";

/** Server-rendered pagination via ?page=N links (keeps other query params). */
export function Pagination({
  t,
  page,
  total,
  pageSize,
  basePath,
  params,
}: {
  t: Dictionary;
  page: number;
  total: number;
  pageSize: number;
  basePath: string;
  params: Record<string, string | undefined>;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const href = (p: number) => {
    const sp = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])));
    sp.set("page", String(p));
    return `${basePath}?${sp.toString()}`;
  };
  return (
    <nav className="flex items-center justify-between gap-2 pt-4 text-sm" aria-label="pagination">
      <span className="text-muted-foreground">{fmt(t.common.pageOf, { page, total: pages })}</span>
      <div className="flex gap-2">
        {page > 1 ? (
          <Button asChild variant="outline" size="sm">
            <Link href={href(page - 1)} rel="prev">
              <ChevronRight className="ltr:rotate-180" aria-hidden /> {t.common.previous}
            </Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>
            <ChevronRight className="ltr:rotate-180" aria-hidden /> {t.common.previous}
          </Button>
        )}
        {page < pages ? (
          <Button asChild variant="outline" size="sm">
            <Link href={href(page + 1)} rel="next">
              {t.common.next} <ChevronLeft className="ltr:rotate-180" aria-hidden />
            </Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>
            {t.common.next} <ChevronLeft className="ltr:rotate-180" aria-hidden />
          </Button>
        )}
      </div>
    </nav>
  );
}
