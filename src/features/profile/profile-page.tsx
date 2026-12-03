import { PageHeader } from "@/components/states/page-header";
import type { SessionContext } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { PrivacyCard } from "./components/privacy-card";
import { ProfileForm } from "./components/profile-form";
import { loadProfileOptions } from "./queries";

/** Shared server view for /admin/profile and /portal/profile. */
export async function ProfilePageView({ session, returnTo }: { session: SessionContext; returnTo: string }) {
  const { t } = await getI18n();
  const supabase = await createClient();
  const [options, factors] = await Promise.all([loadProfileOptions(), supabase.auth.mfa.listFactors()]);
  const mfaEnabled = (factors.data?.totp ?? []).some((f) => f.status === "verified");

  return (
    <>
      <PageHeader title={t.profile.title} description={t.profile.subtitle} />
      <ProfileForm
        profile={session.profile}
        email={session.email}
        options={options}
        mfaEnabled={mfaEnabled}
        mfaHref={`/auth/mfa?next=${encodeURIComponent(returnTo)}`}
      />
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <PrivacyCard deletionRequestedAt={session.profile.deletion_requested_at} />
      </div>
    </>
  );
}
