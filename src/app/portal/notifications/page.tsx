import type { Metadata } from "next";
import { NotificationsPageView } from "@/features/notifications/page-view";
import { requirePortalUser } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.notifications.title };
}

export default async function NotificationsPage() {
  await requirePortalUser("/portal/notifications");
  return <NotificationsPageView />;
}
