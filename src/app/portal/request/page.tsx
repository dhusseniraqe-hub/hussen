import type { Metadata } from "next";
import { PageHeader } from "@/components/states/page-header";
import { RequestForm } from "@/features/portal/components/request-form";
import { portalServices } from "@/features/portal/queries";
import { requirePortalUser } from "@/lib/auth/session";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.request.title };
}

export default async function RequestPage({ searchParams }: { searchParams: Promise<{ service?: string }> }) {
  const session = await requirePortalUser("/portal/request");
  const { t } = await getI18n();
  const services = await portalServices();
  const slug = (await searchParams).service;
  const initial = services.find((s) => s.slug === slug)?.id ?? "";
  return (
    <>
      <PageHeader title={t.request.title} description={t.request.subtitle} />
      <RequestForm services={services} initialServiceId={initial} defaultLevel={session.profile.academic_level ?? ""} />
    </>
  );
}
