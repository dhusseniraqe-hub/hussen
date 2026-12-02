import type { Metadata } from "next";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { ResearchPageView } from "@/features/research/page-view";
import { requirePortalUser } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.research.title };
}

export default async function ResearchPage() {
  const session = await requirePortalUser("/portal/research");
  if (!session.can("research.use")) return <ForbiddenState />;
  return <ResearchPageView session={session} />;
}
