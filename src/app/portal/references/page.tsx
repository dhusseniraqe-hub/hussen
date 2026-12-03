import { BookMarked } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/states/empty-state";
import { PageHeader } from "@/components/states/page-header";
import { Button } from "@/components/ui/button";
import { ReferencesList } from "@/features/research/components/references-list";
import { formatSaved, myProjects, myReferences } from "@/features/research/queries";
import { requirePortalUser } from "@/lib/auth/session";
import { CITATION_STYLE_IDS, type CitationStyleId } from "@/lib/citations/styles-list";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.references.title };
}

export default async function ReferencesPage({
  searchParams,
}: {
  searchParams: Promise<{ style?: string; project?: string }>;
}) {
  await requirePortalUser("/portal/references");
  const { t } = await getI18n();
  const sp = await searchParams;
  const style: CitationStyleId = (CITATION_STYLE_IDS as readonly string[]).includes(sp.style ?? "")
    ? (sp.style as CitationStyleId)
    : "apa";
  const project = sp.project === "none" || /^[0-9a-f-]{36}$/.test(sp.project ?? "") ? sp.project! : "";
  const [rows, projects] = await Promise.all([myReferences(project || null), myProjects()]);
  const formatted = new Map(formatSaved(rows, style).map((f) => [f.id, f]));

  return (
    <>
      <PageHeader title={t.references.title} description={t.references.subtitle} />
      {rows.length === 0 && !project ? (
        <EmptyState
          icon={BookMarked}
          title={t.references.empty}
          description={t.references.emptyHint}
          action={
            <Button asChild>
              <Link href="/portal/research">{t.research.title}</Link>
            </Button>
          }
        />
      ) : (
        <ReferencesList
          basePath="/portal/references"
          style={style}
          projectFilter={project}
          projects={projects.map((p) => ({ id: p.id, title: p.title }))}
          rows={rows.map((r) => ({
            id: r.id,
            title: r.title,
            doi: r.doi,
            verified: r.verified,
            projectId: r.project_id,
            text: formatted.get(r.id)?.text ?? "",
            inText: formatted.get(r.id)?.inText ?? "",
          }))}
        />
      )}
    </>
  );
}
