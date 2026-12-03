import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MfaForm } from "@/features/auth/components/mfa-form";
import { homeFor, requireUser } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";
import { safeRedirectPath } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.mfa.title };
}

export default async function MfaPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const session = await requireUser("/auth/mfa");
  const { t } = await getI18n();
  const next = safeRedirectPath((await searchParams).next, homeFor(session));
  if (session.aal.current === "aal2") redirect(next);

  return (
    <main id="main" className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="grid w-full max-w-md gap-6">
        <Logo name={t.common.appName} className="justify-center" />
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">{t.auth.mfa.title}</CardTitle>
          </CardHeader>
          <CardContent>
            <MfaForm next={next} />
          </CardContent>
        </Card>
        <form action="/auth/signout" method="post" className="text-center">
          <button type="submit" className="text-sm text-muted-foreground hover:underline">
            {t.common.signOut}
          </button>
        </form>
      </div>
    </main>
  );
}
