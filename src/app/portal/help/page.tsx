import type { Metadata } from "next";
import { PageHeader } from "@/components/states/page-header";
import { ContactCard } from "@/features/support/components/contact-channels";
import { loadContactChannels } from "@/features/support/queries";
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
  const [channels, { data }] = await Promise.all([
    loadContactChannels(),
    supabase.from("settings").select("value").eq("key", "office.address").maybeSingle(),
  ]);
  const address = typeof data?.value === "string" ? data.value.trim() : "";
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
      <ContactCard channels={channels} chatHref="/portal/support" />
      {address && (
        <p className="text-sm text-muted-foreground" dir="auto">
          {address}
        </p>
      )}
    </div>
  );
}
