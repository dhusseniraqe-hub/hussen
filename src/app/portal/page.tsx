import { CircleDashed, GraduationCap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/states/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePortalUser } from "@/lib/auth/session";
import { fmt } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.portal.title };
}

export default async function PortalHome() {
  const session = await requirePortalUser("/portal");
  const { t } = await getI18n();
  const p = session.profile;
  const profileIncomplete = !p.university_id || !p.academic_level || !p.phone;
  const name = p.full_name.split(" ")[0] || "";

  return (
    <div className="grid gap-6">
      <PageHeader title={fmt(t.portal.welcome, { name })} description={t.portal.subtitle} />

      {profileIncomplete && (
        <Card className="border-accent/50 bg-accent/5">
          <CardHeader className="flex flex-row items-center gap-4">
            <GraduationCap className="size-8 shrink-0 text-accent" aria-hidden />
            <div className="grid flex-1 gap-1">
              <CardTitle>{t.portal.completeProfile}</CardTitle>
              <CardDescription>{t.portal.completeProfileBody}</CardDescription>
            </div>
            <Button asChild variant="secondary">
              <Link href="/portal/profile">{t.common.profile}</Link>
            </Button>
          </CardHeader>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t.portal.upcomingTitle}</CardTitle>
          <CardDescription>{t.portal.upcomingBody}</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2">
            {t.portal.upcoming.map((item) => (
              <li key={item.title} className="flex items-center gap-3 rounded-lg border p-4">
                <CircleDashed className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="flex-1 text-sm font-medium">{item.title}</span>
                <Badge variant="muted">{fmt(t.common.phase, { n: item.phase })}</Badge>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
