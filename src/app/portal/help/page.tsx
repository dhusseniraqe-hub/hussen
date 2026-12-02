import type { Metadata } from "next";
import { PageHeader } from "@/components/states/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requirePortalUser } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.help.title };
}

export default async function HelpPage() {
  await requirePortalUser("/portal/help");
  const { t } = await getI18n();
  const supabase = await createClient();
  const { data } = await supabase
    .from("settings")
    .select("key, value")
    .in("key", ["office.phone", "office.email", "office.address"]);
  const office = Object.fromEntries((data ?? []).map((s) => [s.key, typeof s.value === "string" ? s.value : ""]));
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <PageHeader title={t.help.title} description={t.help.subtitle} />
      <div className="grid gap-3">
        {t.help.faqs.map((f) => (
          <details key={f.q} className="group rounded-lg border bg-card p-4 open:shadow-sm">
            <summary className="cursor-pointer list-none font-medium marker:hidden">
              <span className="flex items-center justify-between gap-2">
                {f.q}
                <span className="text-muted-foreground transition-transform group-open:rotate-45" aria-hidden>
                  +
                </span>
              </span>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
          </details>
        ))}
      </div>
      <Card>
        <CardContent className="grid gap-1 text-sm">
          <p>{t.help.contact}</p>
          {[office["office.phone"], office["office.email"], office["office.address"]].filter(Boolean).map((v) => (
            <p key={v} className="font-medium" dir="auto">
              {v}
            </p>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
