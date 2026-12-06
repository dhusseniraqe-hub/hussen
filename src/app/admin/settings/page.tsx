import type { Metadata } from "next";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AICheckCard } from "@/features/settings/components/ai-check-card";
import { SettingsForm } from "@/features/settings/components/settings-form";
import { loadSettings } from "@/features/settings/queries";
import { aiConfig, keyFingerprint } from "@/lib/ai/config";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.settings.title };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

export default async function SettingsPage() {
  const session = await requireStaff("/admin/settings");
  const { t } = await getI18n();
  if (!session.can("settings.read")) return <ForbiddenState />;

  const s = await loadSettings();
  const readOnly = !session.can("settings.manage");
  const ai = aiConfig();

  return (
    <>
      <PageHeader title={t.settings.title} description={t.settings.subtitle} />
      {readOnly && (
        <Alert className="mb-4">
          <AlertDescription>{t.settings.readOnly}</AlertDescription>
        </Alert>
      )}
      <SettingsForm
        readOnly={readOnly}
        initial={{
          officeName: str(s["office.name"]),
          officePhone: str(s["office.phone"]),
          officeEmail: str(s["office.email"]),
          officeWhatsapp: str(s["office.whatsapp"]),
          officeTelegram: str(s["office.telegram"]),
          officeAddress: str(s["office.address"]),
          mfaRequired: s["security.admin_mfa_required"] !== false,
          depositPercent:
            typeof s["orders.default_deposit_percent"] === "number" ? s["orders.default_deposit_percent"] : 50,
        }}
      />
      {!readOnly && (
        <AICheckCard mode={ai.mode} model={ai.mode === "claude" ? ai.model : null} fingerprint={keyFingerprint()} />
      )}
    </>
  );
}
