"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { formatBibliography, formatInText, workToCsl } from "@/lib/citations";
import { saveVerifiedReference } from "@/lib/integrations/research/verified-save";
import { searchScholarly } from "@/lib/scholarly";
import { normalizeDoi } from "@/lib/scholarly/normalize";
import type { ProviderError, ScholarlyWork } from "@/lib/scholarly/types";
import { RATE_LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { fieldErrors } from "@/lib/validation/auth";
import {
  citationStyleSchema,
  clientWorkSchema,
  librarySourceSchema,
  projectSchema,
  researchQuerySchema,
} from "@/lib/validation/research";
import type { Json } from "@/types/database";

const PER_PAGE = 10;
const ACCESS = ["research.use", "library.read"] as const;

export type LibraryHit = {
  id: string;
  title: string;
  year: number | null;
  doi: string | null;
  journal: string | null;
  visibility: string;
};
export type SearchActionResult = {
  works: ScholarlyWork[];
  totals: Partial<Record<string, number | null>>;
  errors: ProviderError[];
  library: LibraryHit[];
  savedDois: string[];
  quota: { used: number; limit: number | null };
  enrichedWithUnpaywall: boolean;
};

/** Federated scholarly search with per-minute rate limit and plan-based daily quota. */
export async function searchAction(input: unknown): Promise<ActionResult<SearchActionResult>> {
  const auth = await authorize([...ACCESS]);
  if (!isAuthorized(auth)) return auth;
  const parsed = researchQuerySchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;

  const { limit, windowMs } = RATE_LIMITS.search;
  if (!(await rateLimit(`scholarly:${auth.session.userId}`, limit, windowMs)).allowed) return fail("rateLimited");

  const hash = createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 32);
  const { data: quota, error: quotaError } = await auth.supabase.rpc("record_search", {
    p_query_hash: hash,
    p_providers: v.providers,
  });
  if (quotaError) return dbFail(quotaError);
  const q = quota as { allowed: boolean; used: number; limit: number | null };
  if (!q.allowed) return fail("quotaExceeded");

  const result = await searchScholarly({ ...v, perPage: PER_PAGE });

  // Office library matches (RLS: public sources for portal users, all for staff).
  let library: LibraryHit[] = [];
  if (v.page === 1 && v.field !== "author") {
    const term = v.q.replace(/[,()*%\\:"']/g, " ").trim();
    const doi = normalizeDoi(v.q);
    const query = auth.supabase.from("research_sources").select("id, title, year, doi, journal, visibility").limit(5);
    const { data } = doi ? await query.eq("doi", doi) : await query.ilike("title", `%${term}%`);
    library = (data ?? []).map((r) => ({ ...r, doi: r.doi ?? null }));
  }

  const dois = result.works.map((w) => w.doi).filter((d): d is string => Boolean(d));
  const { data: saved } = dois.length
    ? await auth.supabase.from("saved_references").select("doi").in("doi", dois)
    : { data: [] as { doi: string | null }[] };

  return ok({
    ...result,
    library,
    savedDois: (saved ?? []).map((s) => s.doi!).filter(Boolean),
    quota: { used: q.used, limit: q.limit },
  });
}

/** Look up a DOI with the providers and return the merged, provider-verified record. */
async function verifyDoi(doi: string): Promise<ScholarlyWork | null> {
  const res = await searchScholarly({
    q: doi,
    field: "doi",
    yearFrom: null,
    yearTo: null,
    type: null,
    openAccess: false,
    subject: null,
    page: 1,
    perPage: 1,
    providers: ["crossref", "openalex"],
  });
  return res.works.find((w) => w.doi === doi) ?? null;
}

const saveSchema = z.object({ work: clientWorkSchema, projectId: z.uuid().nullable().optional() });

/**
 * Save a reference. With a DOI the metadata is re-fetched from Crossref/OpenAlex on the
 * server and stored as VERIFIED; the browser's copy is never trusted. Without a DOI it is
 * stored as unverified (and labelled so in the UI).
 */
export async function saveReferenceAction(input: unknown): Promise<ActionResult<{ verified: boolean }>> {
  const auth = await authorize([...ACCESS]);
  if (!isAuthorized(auth)) return auth;
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const { work, projectId = null } = parsed.data;
  const doi = normalizeDoi(work.doi);

  if (doi) {
    const verified = await verifyDoi(doi);
    if (!verified) return fail("notVerifiable");
    try {
      await saveVerifiedReference({
        ownerId: auth.session.userId,
        csl: workToCsl(verified) as unknown as Json,
        doi,
        title: verified.title,
        providers: verified.sources,
        projectId,
      });
    } catch (e) {
      return fail(e instanceof Error && e.message === "forbidden" ? "forbidden" : "generic");
    }
    revalidatePath("/portal/references");
    return ok({ verified: true });
  }

  const { error } = await auth.supabase.from("saved_references").insert({
    csl_json: workToCsl({ ...work, doi: null } as ScholarlyWork) as unknown as Json,
    title: work.title,
    project_id: projectId,
  });
  if (error) return dbFail(error);
  revalidatePath("/portal/references");
  return ok({ verified: false });
}

const formatWorkSchema = z.object({ work: clientWorkSchema, style: citationStyleSchema });

/** Format a search result for preview (display only; nothing is stored). */
export async function formatWorkAction(
  input: unknown,
): Promise<ActionResult<{ bibliography: string; inText: string }>> {
  const auth = await authorize([...ACCESS]);
  if (!isAuthorized(auth)) return auth;
  const parsed = formatWorkSchema.safeParse(input);
  if (!parsed.success) return fail("invalid");
  const item = workToCsl(parsed.data.work as ScholarlyWork);
  return ok({
    bibliography: formatBibliography([item], parsed.data.style)[0] ?? "",
    inText: formatInText(item, parsed.data.style),
  });
}

// ------------------------------------------------------------------ references
export async function removeReferenceAction(id: string): Promise<ActionResult> {
  const auth = await authorize([...ACCESS]);
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(id).success) return fail("invalid");
  const { data, error } = await auth.supabase.from("saved_references").delete().eq("id", id).select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidatePath("/portal/references");
  return ok();
}

export async function moveReferenceAction(id: string, projectId: string | null): Promise<ActionResult> {
  const auth = await authorize([...ACCESS]);
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(id).success || (projectId && !z.uuid().safeParse(projectId).success)) return fail("invalid");
  const { data, error } = await auth.supabase
    .from("saved_references")
    .update({ project_id: projectId })
    .eq("id", id)
    .select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidatePath("/portal/references");
  return ok();
}

// ------------------------------------------------------------------ workspace
export async function createProjectAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const auth = await authorize([...ACCESS]);
  if (!isAuthorized(auth)) return auth;
  const parsed = projectSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const { data, error } = await auth.supabase.from("research_projects").insert(parsed.data).select("id").single();
  if (error || !data) return dbFail(error);
  revalidatePath("/portal/workspace");
  return ok({ id: data.id });
}

export async function setProjectArchivedAction(id: string, archived: boolean): Promise<ActionResult> {
  const auth = await authorize([...ACCESS]);
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(id).success) return fail("invalid");
  const { error } = await auth.supabase
    .from("research_projects")
    .update({ status: archived ? "archived" : "active" })
    .eq("id", id);
  if (error) return dbFail(error);
  revalidatePath("/portal/workspace");
  return ok();
}

// ------------------------------------------------------------------ office library (staff)
function workToSourceRow(w: ScholarlyWork) {
  return {
    title: w.title,
    authors: w.authors as unknown as Json,
    year: w.year,
    journal: w.venue,
    publisher: w.publisher,
    volume: w.volume,
    issue: w.issue,
    pages: w.pages,
    doi: w.doi,
    url: w.url,
    open_access_url: w.oaUrl,
    abstract: w.abstract,
    language: w.language,
    source_type: (["article", "book", "chapter", "thesis", "conference", "report", "dataset"] as const).includes(
      w.type as "article",
    )
      ? (w.type as "article")
      : ("other" as const),
    external_ids: w.externalIds as unknown as Json,
  };
}

/** Add a search result to the office library — metadata re-fetched by DOI on the server. */
export async function addToLibraryAction(doiInput: string): Promise<ActionResult<{ id: string }>> {
  const auth = await authorize("library.manage");
  if (!isAuthorized(auth)) return auth;
  const doi = normalizeDoi(doiInput);
  if (!doi) return fail("invalid");
  const work = await verifyDoi(doi);
  if (!work) return fail("notVerifiable");
  const { data, error } = await auth.supabase
    .from("research_sources")
    .insert({ ...workToSourceRow(work), visibility: "internal" })
    .select("id")
    .single();
  if (error || !data) return error?.code === "23505" ? fail("duplicate") : dbFail(error);
  revalidatePath("/admin/library");
  return ok({ id: data.id });
}

/** DOI lookup for the library form (prefill only). */
export async function lookupDoiAction(doiInput: string): Promise<ActionResult<ScholarlyWork>> {
  const auth = await authorize("library.manage");
  if (!isAuthorized(auth)) return auth;
  const doi = normalizeDoi(doiInput);
  if (!doi) return fail("invalid");
  const work = await verifyDoi(doi);
  return work ? ok(work) : fail("notVerifiable");
}

function parseAuthorList(raw: string) {
  return raw
    .split(";")
    .map((a) => a.trim())
    .filter(Boolean)
    .slice(0, 100)
    .map((a) => {
      if (!a.includes(",")) return { literal: a.slice(0, 200) };
      const [family, given] = a.split(",", 2).map((s) => s.trim().slice(0, 120));
      return { family, given };
    });
}

export async function saveLibrarySourceAction(
  id: string | null,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  const auth = await authorize("library.manage");
  if (!isAuthorized(auth)) return auth;
  if (id !== null && !z.uuid().safeParse(id).success) return fail("invalid");
  const parsed = librarySourceSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const v = parsed.data;
  const doi = v.doi ? normalizeDoi(v.doi) : null;
  if (v.doi && !doi) return fail("validation", { doi: "required" });
  const row = {
    title: v.title,
    authors: parseAuthorList(v.authors) as unknown as Json,
    year: v.year,
    journal: v.journal,
    publisher: v.publisher,
    volume: v.volume,
    issue: v.issue,
    pages: v.pages,
    doi,
    url: v.url,
    abstract: v.abstract,
    keywords: v.keywords,
    tags: v.tags,
    license: v.license,
    specialization: v.specialization,
    source_type: v.sourceType,
    visibility: v.visibility,
  };
  const { data, error } = id
    ? await auth.supabase.from("research_sources").update(row).eq("id", id).select("id").single()
    : await auth.supabase.from("research_sources").insert(row).select("id").single();
  if (error || !data) return error?.code === "23505" ? fail("duplicate") : dbFail(error);
  revalidatePath("/admin/library");
  return ok({ id: data.id });
}

export async function deleteLibrarySourceAction(id: string): Promise<ActionResult> {
  const auth = await authorize("library.manage");
  if (!isAuthorized(auth)) return auth;
  if (!z.uuid().safeParse(id).success) return fail("invalid");
  const { data, error } = await auth.supabase.from("research_sources").delete().eq("id", id).select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden");
  revalidatePath("/admin/library");
  return ok();
}
