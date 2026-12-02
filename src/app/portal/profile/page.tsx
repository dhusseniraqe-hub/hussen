import type { Metadata } from "next";
import { ProfilePageView } from "@/features/profile/profile-page";
import { requirePortalUser } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.profile.title };
}

export default async function PortalProfilePage() {
  const session = await requirePortalUser("/portal/profile");
  return <ProfilePageView session={session} returnTo="/portal/profile" />;
}
