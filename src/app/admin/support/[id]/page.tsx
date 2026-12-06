import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SupportStatusButton } from "@/features/support/components/status-button";
import { SupportChat } from "@/features/support/components/support-chat";
import { loadSupportConversation } from "@/features/support/queries";
import { requireStaff } from "@/lib/auth/session";
import { formatDate } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.support.inbox.title };
}

export default async function SupportConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireStaff(`/admin/support/${id}`);
  const { t, locale } = await getI18n();
  if (!session.can("support.manage")) return <ForbiddenState />;
  if (!z.uuid().safeParse(id).success) notFound();
  const conv = await loadSupportConversation(id);
  if (!conv) notFound();
  const ib = t.support.inbox;
  const name = conv.customer?.full_name || conv.customer?.email || "—";

  return (
    <>
      <PageHeader
        title={name}
        description={ib.subtitle}
        actions={
          <Button asChild variant="outline">
            <Link href="/admin/support">
              <ArrowRight className="ltr:rotate-180" /> {ib.back}
            </Link>
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <Card>
          <CardContent className="grid gap-3">
            {conv.status === "closed" && (
              <Alert>
                <AlertDescription>{ib.closedNote}</AlertDescription>
              </Alert>
            )}
            <SupportChat
              conversationId={conv.conversationId}
              currentUserId={session.userId}
              initial={conv.messages}
              viewer="staff"
            />
          </CardContent>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>{ib.profile}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <dl className="grid gap-1">
              <dt className="text-muted-foreground">{ib.customer}</dt>
              <dd>{name}</dd>
              {conv.customer?.email && (
                <>
                  <dt className="text-muted-foreground">{ib.email}</dt>
                  <dd dir="ltr" className="text-start break-all">
                    {conv.customer.email}
                  </dd>
                </>
              )}
              {conv.customer?.phone && (
                <>
                  <dt className="text-muted-foreground">{ib.phone}</dt>
                  <dd dir="ltr" className="text-start">
                    {conv.customer.phone}
                  </dd>
                </>
              )}
              <dt className="text-muted-foreground">{ib.started}</dt>
              <dd>{formatDate(conv.createdAt, locale, true)}</dd>
            </dl>
            <SupportStatusButton conversationId={conv.conversationId} status={conv.status} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
