import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/states/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DocChat } from "@/features/ai/components/doc-chat";
import { DisableAIButton } from "@/features/ai/components/doc-ai-controls";
import { myAIDocument } from "@/features/ai/queries";
import { requirePortalUser } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.ai.extra.chat.title };
}

export default async function AIDocumentChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const session = await requirePortalUser(`/portal/ai/documents/${id}`);
  if (!session.can("ai.use")) notFound();
  const { t } = await getI18n();
  const doc = await myAIDocument(session.userId, id);
  if (!doc) notFound();
  if (!doc.ai_processing_consent || doc.ai_status !== "ready") redirect("/portal/ai/documents");

  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <Button asChild variant="ghost" size="sm" className="justify-self-start">
        <Link href="/portal/ai/documents">
          <ArrowRight className="ltr:rotate-180" /> {t.ai.docs.back}
        </Link>
      </Button>
      <PageHeader
        title={doc.title}
        description={t.ai.extra.chat.body}
        actions={<DisableAIButton documentId={doc.id} />}
      />
      <Card>
        <CardContent className="pt-6">
          <DocChat documentId={doc.id} />
        </CardContent>
      </Card>
    </div>
  );
}
