import type { Metadata } from "next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";
import { requireUser } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.resetTitle };
}

/** Reached through the recovery email link, which creates a session first. */
export default async function ResetPasswordPage() {
  await requireUser("/reset-password");
  const { t } = await getI18n();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">{t.auth.resetTitle}</CardTitle>
      </CardHeader>
      <CardContent>
        <ResetPasswordForm />
      </CardContent>
    </Card>
  );
}
