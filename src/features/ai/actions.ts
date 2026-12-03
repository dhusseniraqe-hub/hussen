"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import { formatBibliography, type CslItem } from "@/lib/citations";
import {
  checkAnswerDois,
  checkReference,
  splitReferenceList,
  type DoiCheck,
  type ReferenceCheck,
} from "@/lib/ai/integrity";
import { documentQAPrompt, TOOL_PROMPTS, type ToolPlan } from "@/lib/ai/prompts";
import { runMetered } from "@/lib/ai/run";
import { embedQuery, ingestDocument } from "@/lib/ai/server-ops";
import {
  AI_TOOL_SCHEMAS,
  documentQuestionSchema,
  isAIToolId,
  referenceCheckSchema,
  type AIToolId,
} from "@/lib/ai/tool-defs";
import type { AISource } from "@/lib/ai/types";
import { searchScholarly } from "@/lib/scholarly";
import { RATE_LIMITS, rateLimit } from "@/lib/security/rate-limit";

export type AnswerSource = {
  id: string;
  title: string;
  doi: string | null;
  url: string | null;
  year: number | null;
  page: number | null;
};

export type AIAnswer = {
  text: string;
  /** Distinct sources the answer actually cited, in first-cited order. */
  cited: { source: AnswerSource; quotes: string[] }[];
  /** All sources supplied to the model (for grounded tools). */
  sources: AnswerSource[];
  doiChecks: DoiCheck[];
  stopReason: "end" | "max_tokens" | "refusal" | "other";
  testMode: boolean;
};

async function aiAuth() {
  const auth = await authorize("ai.use");
  if (!isAuthorized(auth)) return auth;
  const { limit, windowMs } = RATE_LIMITS.ai;
  if (!(await rateLimit(`ai:${auth.session.userId}`, limit, windowMs)).allowed) return fail("rateLimited");
  return auth;
}

function collectCited(citations: { sourceId: string; citedText: string }[], sources: AnswerSource[]) {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const out = new Map<string, { source: AnswerSource; quotes: string[] }>();
  for (const c of citations) {
    const source = byId.get(c.sourceId);
    if (!source) continue; // citations can only point to supplied sources
    const entry = out.get(source.id) ?? { source, quotes: [] };
    const quote = c.citedText.trim().slice(0, 400);
    if (quote && !entry.quotes.includes(quote) && entry.quotes.length < 3) entry.quotes.push(quote);
    out.set(source.id, entry);
  }
  return [...out.values()];
}

const toolSchema = z.object({ tool: z.string(), input: z.unknown() });

/** Run one AI research tool. Grounded tools fetch real records first; DOIs in answers are verified. */
export async function runToolAction(raw: unknown): Promise<ActionResult<AIAnswer>> {
  const auth = await aiAuth();
  if (!isAuthorized(auth)) return auth;
  const outer = toolSchema.safeParse(raw);
  if (!outer.success || !isAIToolId(outer.data.tool)) return fail("invalid");
  const tool: AIToolId = outer.data.tool;
  const parsed = AI_TOOL_SCHEMAS[tool].safeParse(outer.data.input);
  if (!parsed.success) return fail("validation");
  const input = parsed.data as never;
  const plan: ToolPlan = TOOL_PROMPTS[tool](input);

  let modelSources: AISource[] = [];
  let sources: AnswerSource[] = [];

  if (tool === "gap_explorer") {
    const v = parsed.data as z.infer<(typeof AI_TOOL_SCHEMAS)["gap_explorer"]>;
    const hash = createHash("sha256").update(`ai-gap:${v.topic}`).digest("hex").slice(0, 32);
    const { data: quota, error } = await auth.supabase.rpc("record_search", {
      p_query_hash: hash,
      p_providers: ["openalex", "crossref"],
    });
    if (error) return dbFail(error);
    if (!(quota as { allowed: boolean }).allowed) return fail("quotaExceeded");
    const res = await searchScholarly({
      q: v.topic,
      field: "all",
      yearFrom: null,
      yearTo: null,
      type: null,
      openAccess: false,
      subject: null,
      page: 1,
      perPage: 12,
      providers: ["openalex", "crossref"],
    });
    const works = res.works.slice(0, 12);
    if (works.length === 0) return fail("noSources");
    sources = works.map((w, i) => ({ id: `w${i}`, title: w.title, doi: w.doi, url: w.url, year: w.year, page: null }));
    modelSources = works.map((w, i) => ({
      id: `w${i}`,
      title: w.title,
      text: [
        `Title: ${w.title}`,
        `Authors: ${
          w.authors
            .map((a) => a.literal ?? [a.given, a.family].filter(Boolean).join(" "))
            .slice(0, 6)
            .join("; ") || "n/a"
        }`,
        `Year: ${w.year ?? "n/a"} · Venue: ${w.venue ?? "n/a"} · Type: ${w.type}${w.doi ? ` · DOI: ${w.doi}` : ""}`,
        `Abstract: ${w.abstract ? w.abstract.slice(0, 1800) : "not available (metadata only)"}`,
      ].join("\n"),
    }));
  }

  if (tool === "literature_review") {
    const v = parsed.data as z.infer<(typeof AI_TOOL_SCHEMAS)["literature_review"]>;
    let q = auth.supabase
      .from("saved_references")
      .select("id, title, doi, csl_json, verified")
      .order("created_at", { ascending: true })
      .limit(40);
    if (v.projectId) q = q.eq("project_id", v.projectId);
    const { data: refs } = await q;
    if (!refs || refs.length === 0) return fail("noSources");
    sources = refs.map((r) => {
      const csl = r.csl_json as CslItem & { issued?: { "date-parts"?: number[][] }; URL?: string };
      return {
        id: `r:${r.id}`,
        title: r.title,
        doi: r.doi,
        url: csl.URL ?? null,
        year: csl.issued?.["date-parts"]?.[0]?.[0] ?? null,
        page: null,
      };
    });
    modelSources = refs.map((r) => {
      const csl = r.csl_json as CslItem & { abstract?: string };
      let entry = r.title;
      try {
        entry = formatBibliography([{ ...csl, id: r.id }], "apa")[0] ?? r.title;
      } catch {
        /* keep title */
      }
      return {
        id: `r:${r.id}`,
        title: r.title,
        text: `Reference (APA): ${entry}\nVerified against a scholarly database: ${r.verified ? "yes" : "no"}\nAbstract: ${
          csl.abstract ? String(csl.abstract).slice(0, 1800) : "not available (metadata only)"
        }`,
      };
    });
  }

  const res = await runMetered(auth.supabase, tool, { ...plan, sources: modelSources });
  if (!res.ok || !res.data) return res.ok ? fail("aiFailed") : res;
  const doiChecks = await checkAnswerDois(
    res.data.text,
    sources.map((s) => s.doi).filter((d): d is string => Boolean(d)),
  );
  return ok({
    text: res.data.text,
    cited: collectCited(res.data.citations, sources),
    sources,
    doiChecks,
    stopReason: res.data.stopReason,
    testMode: res.data.testMode,
  });
}

/** Question answering over one consented, processed document, with page citations. */
export async function askDocumentAction(raw: unknown): Promise<ActionResult<AIAnswer>> {
  const auth = await aiAuth();
  if (!isAuthorized(auth)) return auth;
  const parsed = documentQuestionSchema.safeParse(raw);
  if (!parsed.success) return fail("validation");
  const { documentId, question } = parsed.data;

  const { data: doc } = await auth.supabase
    .from("documents")
    .select("id, title, owner_profile_id, ai_processing_consent, ai_status")
    .eq("id", documentId)
    .maybeSingle();
  if (!doc || doc.owner_profile_id !== auth.session.userId) return fail("forbidden");
  if (!doc.ai_processing_consent) return fail("consent");
  if (doc.ai_status !== "ready") return fail("notReady");

  const embedding = await embedQuery(question);
  const { data: chunks, error } = await auth.supabase.rpc("match_document_chunks", {
    p_document_id: doc.id,
    p_query: question,
    ...(embedding ? { p_query_embedding: embedding } : {}),
    p_limit: 8,
  });
  if (error) return dbFail(error);
  if (!chunks || chunks.length === 0) return fail("noSources");

  const ordered = [...chunks].sort((a, b) => a.chunk_index - b.chunk_index);
  const sources: AnswerSource[] = ordered.map((c) => ({
    id: `c:${c.id}`,
    title: doc.title,
    doi: null,
    url: null,
    year: null,
    page: c.page_number,
  }));
  const modelSources: AISource[] = ordered.map((c) => ({
    id: `c:${c.id}`,
    title: `${doc.title} — ${c.page_number ? `page ${c.page_number}` : `section ${c.chunk_index + 1}`}`,
    text: c.content,
  }));

  const plan = documentQAPrompt(question, doc.title);
  const res = await runMetered(auth.supabase, "chat_document", { ...plan, sources: modelSources });
  if (!res.ok || !res.data) return res.ok ? fail("aiFailed") : res;
  return ok({
    text: res.data.text,
    cited: collectCited(res.data.citations, sources),
    sources: [],
    doiChecks: await checkAnswerDois(res.data.text, []),
    stopReason: res.data.stopReason,
    testMode: res.data.testMode,
  });
}

const consentSchema = z.object({ documentId: z.uuid(), consent: z.literal(true) });

/**
 * Explicit, per-document consent → local extraction → chunks (and embeddings if configured).
 * Nothing is sent to an AI provider before this consent is recorded.
 */
export async function enableDocumentAIAction(raw: unknown): Promise<ActionResult<{ chunks: number }>> {
  const auth = await authorize("ai.use");
  if (!isAuthorized(auth)) return auth;
  const parsed = consentSchema.safeParse(raw);
  if (!parsed.success) return fail("consent");
  const { data, error } = await auth.supabase
    .from("documents")
    .update({ ai_processing_consent: true })
    .eq("id", parsed.data.documentId)
    .eq("owner_profile_id", auth.session.userId)
    .select("id")
    .maybeSingle();
  if (error) return dbFail(error);
  if (!data) return fail("forbidden");
  const res = await ingestDocument(auth.supabase, auth.session, data.id);
  revalidatePath("/portal/ai/documents");
  return res.ok ? ok({ chunks: res.chunks }) : fail(res.error);
}

/** Withdraw consent: the database deletes all derived chunks immediately. */
export async function disableDocumentAIAction(raw: unknown): Promise<ActionResult> {
  const auth = await authorize("ai.use");
  if (!isAuthorized(auth)) return auth;
  const parsed = z.object({ documentId: z.uuid() }).safeParse(raw);
  if (!parsed.success) return fail("invalid");
  const { data, error } = await auth.supabase
    .from("documents")
    .update({ ai_processing_consent: false })
    .eq("id", parsed.data.documentId)
    .eq("owner_profile_id", auth.session.userId)
    .select("id")
    .maybeSingle();
  if (error) return dbFail(error);
  if (!data) return fail("forbidden");
  revalidatePath("/portal/ai/documents");
  return ok();
}

/**
 * Reference-list checker — deterministic, no AI model: each entry is looked up in
 * Crossref/OpenAlex by DOI or title. Counts as one search against the daily quota.
 */
export async function checkReferencesAction(raw: unknown): Promise<ActionResult<ReferenceCheck[]>> {
  const auth = await authorize(["research.use", "ai.use"]);
  if (!isAuthorized(auth)) return auth;
  const parsed = referenceCheckSchema.safeParse(raw);
  if (!parsed.success) return fail("validation");
  const { limit, windowMs } = RATE_LIMITS.ai;
  if (!(await rateLimit(`refcheck:${auth.session.userId}`, limit, windowMs)).allowed) return fail("rateLimited");
  const entries = splitReferenceList(parsed.data.text);
  if (entries.length === 0) return fail("validation");

  const hash = createHash("sha256").update(`refcheck:${parsed.data.text}`).digest("hex").slice(0, 32);
  const { data: quota, error } = await auth.supabase.rpc("record_search", {
    p_query_hash: hash,
    p_providers: ["crossref", "openalex"],
  });
  if (error) return dbFail(error);
  if (!(quota as { allowed: boolean }).allowed) return fail("quotaExceeded");

  const results: ReferenceCheck[] = [];
  for (let i = 0; i < entries.length; i += 4) {
    results.push(...(await Promise.all(entries.slice(i, i + 4).map((e) => checkReference(e)))));
  }
  return ok(results);
}
