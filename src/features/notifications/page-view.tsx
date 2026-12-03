import { PageHeader } from "@/components/states/page-header";
import { getI18n } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import type { NotificationItem } from "./actions";
import { NotificationsList } from "./components/notifications-list";

export async function NotificationsPageView() {
  const { t } = await getI18n();
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, type, title, link, data, read_at, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.notifications.title} />
      <NotificationsList items={(data ?? []) as NotificationItem[]} />
    </div>
  );
}
