import type { Metadata } from "next";
import { PageHeader } from "@/components/states/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ContactButtons } from "@/features/support/components/contact-channels";
import { SupportChat } from "@/features/support/components/support-chat";
import { loadContactChannels, loadMySupportThread } from "@/features/support/queries";
import { requirePortalUser } from "@/lib/auth/session";
import { hasAnyChannel } from "@/lib/contact";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.support.title };
}

export default async function PortalSupportPage() {
  const session = await requirePortalUser("/portal/support");
  const { t } = await getI18n();
  const [thread, channels] = await Promise.all([loadMySupportThread(session.userId), loadContactChannels()]);
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <PageHeader title={t.support.title} description={t.support.subtitle} />
      <Card>
        <CardContent>
          <SupportChat
            conversationId={thread.conversationId}
            currentUserId={session.userId}
            initial={thread.messages}
            viewer="customer"
          />
        </CardContent>
      </Card>
      {hasAnyChannel(channels) && (
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">{t.support.otherChannels}</p>
          <ContactButtons channels={channels} />
        </div>
      )}
    </div>
  );
}
