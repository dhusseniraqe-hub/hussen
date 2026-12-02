import { PageHeader } from "@/components/states/page-header";
import type { SessionContext } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";
import { ResearchSearch } from "./components/research-search";
import { myProjects, searchQuota } from "./queries";

export async function ResearchPageView({ session }: { session: SessionContext }) {
  const { t } = await getI18n();
  const [projects, quota] = await Promise.all([myProjects(), searchQuota()]);
  return (
    <>
      <PageHeader title={t.research.title} description={t.research.subtitle} />
      <ResearchSearch
        projects={projects.filter((p) => p.status === "active").map((p) => ({ id: p.id, title: p.title }))}
        canManageLibrary={session.can("library.manage")}
        initialQuota={quota}
      />
    </>
  );
}
