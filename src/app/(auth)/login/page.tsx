import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "@/features/auth/components/login-form";
import { getI18n } from "@/lib/i18n/server";
import { safeRedirectPath } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.loginTitle };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { t } = await getI18n();
  const params = await searchParams;
  const next = params.next ? safeRedirectPath(params.next, "/auth/continue") : undefined;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">{t.auth.loginTitle}</CardTitle>
        <CardDescription>{t.auth.loginSubtitle}</CardDescription>
      </CardHeader>
      <CardContent>
        <LoginForm next={next} initialError={params.error} />
      </CardContent>
    </Card>
  );
}
