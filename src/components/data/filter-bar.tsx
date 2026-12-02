import { Search } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Dictionary } from "@/lib/i18n";

/** GET form for list filters: works without JavaScript and keeps state in the URL. */
export function FilterBar({
  t,
  basePath,
  q,
  placeholder,
  children,
}: {
  t: Dictionary;
  basePath: string;
  q: string;
  placeholder: string;
  children?: ReactNode;
}) {
  return (
    <form method="get" action={basePath} role="search" className="flex flex-wrap items-end gap-2">
      <div className="relative min-w-56 flex-1">
        <Search
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input name="q" defaultValue={q} placeholder={placeholder} className="ps-9" aria-label={t.common.search} />
      </div>
      {children}
      <Button type="submit" variant="secondary">
        {t.ops.apply}
      </Button>
      <Button asChild variant="ghost">
        <Link href={basePath}>{t.ops.reset}</Link>
      </Button>
    </form>
  );
}
