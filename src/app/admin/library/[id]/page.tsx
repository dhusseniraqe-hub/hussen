import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ForbiddenState } from "@/components/states/forbidden-state";
import { PageHeader } from "@/components/states/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { LibraryForm } from "@/features/research/components/library-form";
import { requireStaff } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.library.editTitle };
}

type A = { given?: string; family?: string; literal?: string };

export default async function SourcePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireStaff(`/admin/library/${id}`);
  if (!session.can("library.read")) return <ForbiddenState />;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: s } = await supabase.from("research_sources").select("*").eq("id", id).maybeSingle();
  if (!s) notFound();
  const authors = (Array.isArray(s.authors) ? (s.authors as A[]) : [])
    .map((a) => a.literal ?? [a.family, a.given].filter(Boolean).join(", "))
    .join("; ");
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={s.title} />
      <Card>
        <CardContent>
          <LibraryForm
            sourceId={s.id}
            readOnly={!session.can("library.manage")}
            initial={{
              title: s.title,
              authors,
              year: s.year?.toString() ?? "",
              journal: s.journal ?? "",
              publisher: s.publisher ?? "",
              volume: s.volume ?? "",
              issue: s.issue ?? "",
              pages: s.pages ?? "",
              doi: s.doi ?? "",
              url: s.url ?? "",
              abstract: s.abstract ?? "",
              keywords: s.keywords.join(", "),
              tags: s.tags.join(", "),
              license: s.license ?? "",
              specialization: s.specialization ?? "",
              sourceType: s.source_type,
              visibility: s.visibility,
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
