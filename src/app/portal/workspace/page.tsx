import { FolderKanban } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/states/empty-state";
import { PageHeader } from "@/components/states/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { ProjectDialog } from "@/features/research/components/project-dialog";
import { myProjects } from "@/features/research/queries";
import { requirePortalUser } from "@/lib/auth/session";
import { fmt, formatDate } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.workspace.title };
}

export default async function WorkspacePage() {
  await requirePortalUser("/portal/workspace");
  const { t, locale } = await getI18n();
  const projects = await myProjects();
  const supabase = await createClient();
  const { data: refs } = await supabase.from("saved_references").select("project_id").not("project_id", "is", null);
  const counts = new Map<string, number>();
  for (const r of refs ?? []) counts.set(r.project_id!, (counts.get(r.project_id!) ?? 0) + 1);

  return (
    <>
      <PageHeader title={t.workspace.title} description={t.workspace.subtitle} actions={<ProjectDialog />} />
      {projects.length === 0 ? (
        <EmptyState icon={FolderKanban} title={t.workspace.empty} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <Card key={p.id} className={p.status === "archived" ? "opacity-60" : ""}>
              <CardHeader>
                <CardTitle>{p.title}</CardTitle>
                <CardDescription className="line-clamp-2">{p.description ?? p.field ?? ""}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2 text-sm">
                <Badge variant="muted">{fmt(t.workspace.refs, { n: counts.get(p.id) ?? 0 })}</Badge>
                {p.field && <Badge variant="outline">{p.field}</Badge>}
                <span className="text-xs text-muted-foreground">{formatDate(p.created_at, locale)}</span>
              </CardContent>
              <CardFooter className="mt-auto">
                <Button asChild variant="outline" size="sm">
                  <Link href={`/portal/references?project=${p.id}`}>{t.workspace.open}</Link>
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
