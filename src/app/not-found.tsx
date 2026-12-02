import Link from "next/link";
import { LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { getI18n } from "@/lib/i18n/server";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      <LogoMark className="size-14" />
      <p className="font-mono text-sm text-muted-foreground">404</p>
      <h1 className="text-2xl font-bold">{t.common.notFoundTitle}</h1>
      <p className="max-w-md text-muted-foreground">{t.common.notFoundBody}</p>
      <Button asChild>
        <Link href="/">{t.common.goHome}</Link>
      </Button>
    </main>
  );
}
