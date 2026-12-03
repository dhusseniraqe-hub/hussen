import type { Metadata } from "next";
import { NotificationsPageView } from "@/features/notifications/page-view";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.notifications.title };
}

export default async function NotificationsPage() {
  await requireStaff("/admin/notifications");
  return <NotificationsPageView />;
}
