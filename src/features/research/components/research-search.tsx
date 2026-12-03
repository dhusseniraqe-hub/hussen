"use client";

import { BookmarkCheck, BookmarkPlus, ExternalLink, Library, LockOpen, Quote, Search } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-error";
import { useOpsError } from "@/components/forms/use-action-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { CITATION_STYLE_IDS, type CitationStyleId } from "@/lib/citations/styles-list";
import { useI18n } from "@/lib/i18n/client";
import { fmt, formatNumber } from "@/lib/i18n/format";
import { PROVIDERS, type ProviderId, type ScholarlyWork } from "@/lib/scholarly/types";
import { WORK_TYPES } from "@/lib/validation/research";
import {
  addToLibraryAction,
  formatWorkAction,
  saveReferenceAction,
  searchAction,
  type SearchActionResult,
} from "../actions";

type Form = {
  q: string;
  field: "all" | "title" | "author" | "doi";
  yearFrom: string;
  yearTo: string;
  type: string;
  subject: string;
  openAccess: boolean;
  providers: ProviderId[];
};

const authorLine = (w: ScholarlyWork) => {
  const names = w.authors.map((a) => a.literal ?? [a.given, a.family].filter(Boolean).join(" "));
  return names.length > 6 ? `${names.slice(0, 6).join("، ")} …` : names.join("، ");
};

function CiteDialog({ work }: { work: ScholarlyWork }) {
  const { t } = useI18n();
  const [style, setStyle] = useState<CitationStyleId>("apa");
  const [out, setOut] = useState<{ bibliography: string; inText: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const load = (s: CitationStyleId) =>
    startTransition(async () => {
      const res = await formatWorkAction({ work, style: s });
      setOut(res.ok && res.data ? res.data : null);
    });
  return (
    <Dialog onOpenChange={(o) => o && load(style)}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          <Quote /> {t.research.cite}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{t.research.cite}</DialogTitle>
        </DialogHeader>
        <NativeSelect
          aria-label={t.references.style}
          value={style}
          onChange={(e) => {
            const s = e.target.value as CitationStyleId;
            setStyle(s);
            load(s);
          }}
        >
          {CITATION_STYLE_IDS.map((s) => (
            <option key={s} value={s}>
              {t.references.styles[s]}
            </option>
          ))}
        </NativeSelect>
        <div className="grid gap-2 rounded-md bg-muted p-3 text-sm" aria-busy={pending}>
          <p className="select-all" dir="ltr">
            {out?.bibliography ?? "…"}
          </p>
          {out?.inText && (
            <p className="text-xs text-muted-foreground">
              {t.references.inText}:{" "}
              <bdi dir="ltr" className="select-all">
                {out.inText}
              </bdi>
            </p>
          )}
        </div>
        <Button
          variant="outline"
          disabled={!out}
          onClick={() => {
            void navigator.clipboard.writeText(out?.bibliography ?? "");
            toast.success(t.references.copied);
          }}
        >
          {t.references.copy}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

export function ResearchSearch({
  projects,
  canManageLibrary,
  initialQuota,
}: {
  projects: { id: string; title: string }[];
  canManageLibrary: boolean;
  initialQuota: { used: number; limit: number | null };
}) {
  const { t, locale } = useI18n();
  const opsError = useOpsError();
  const [form, setForm] = useState<Form>({
    q: "",
    field: "all",
    yearFrom: "",
    yearTo: "",
    type: "",
    subject: "",
    openAccess: false,
    providers: ["openalex", "crossref", "semanticscholar"],
  });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SearchActionResult | null>(null);
  const [quota, setQuota] = useState(initialQuota);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [projectId, setProjectId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const run = (p: number) => {
    setError(null);
    startTransition(async () => {
      const res = await searchAction({ ...form, page: p, type: form.type });
      if (!res.ok || !res.data) {
        const map: Record<string, string> = { quotaExceeded: t.research.quotaExceeded };
        return setError(res.ok ? opsError("generic") : (map[res.error] ?? opsError(res.error)));
      }
      setData(res.data);
      setQuota(res.data.quota);
      setSaved(new Set(res.data.savedDois));
      setPage(p);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  };

  const save = (w: ScholarlyWork) => {
    setBusyKey(w.key);
    startTransition(async () => {
      const res = await saveReferenceAction({ work: w, projectId: projectId || null });
      setBusyKey(null);
      if (!res.ok) return void toast.error(opsError(res.error));
      if (w.doi) setSaved((s) => new Set(s).add(w.doi!));
      toast.success(
        res.data?.verified
          ? `${t.research.saved} · ${t.research.verified}`
          : `${t.research.saved} · ${t.research.unverified}`,
      );
    });
  };

  const addLib = (w: ScholarlyWork) => {
    if (!w.doi) return;
    setBusyKey(`lib:${w.key}`);
    startTransition(async () => {
      const res = await addToLibraryAction(w.doi!);
      setBusyKey(null);
      if (!res.ok) return void toast.error(res.error === "duplicate" ? t.library.duplicate : opsError(res.error));
      toast.success(t.research.addedToLibrary);
    });
  };

  const total = data ? Math.max(0, ...Object.values(data.totals).map((n) => n ?? 0)) : 0;
  const providerName = (p: string) => t.research.providers[p as ProviderId] ?? p;

  return (
    <div className="grid gap-6">
      <form
        role="search"
        className="grid gap-4 rounded-xl border bg-card p-4 shadow-xs"
        onSubmit={(e) => {
          e.preventDefault();
          run(1);
        }}
      >
        <div className="flex flex-wrap gap-2">
          <NativeSelect
            aria-label={t.research.field}
            value={form.field}
            onChange={(e) => set("field", e.target.value as Form["field"])}
            className="w-32"
          >
            {(["all", "title", "author", "doi"] as const).map((f) => (
              <option key={f} value={f}>
                {t.research.fields[f]}
              </option>
            ))}
          </NativeSelect>
          <div className="relative min-w-60 flex-1">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={form.q}
              onChange={(e) => set("q", e.target.value)}
              placeholder={t.research.placeholder}
              aria-label={t.research.placeholder}
              className="ps-9"
              dir="auto"
              minLength={2}
              maxLength={300}
            />
          </div>
          <Button type="submit" disabled={pending || form.q.trim().length < 2}>
            {t.research.search}
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="grid gap-1">
            <Label htmlFor="r-from">{t.research.yearFrom}</Label>
            <Input
              id="r-from"
              type="number"
              min={1500}
              max={2100}
              dir="ltr"
              value={form.yearFrom}
              onChange={(e) => set("yearFrom", e.target.value)}
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="r-to">{t.research.yearTo}</Label>
            <Input
              id="r-to"
              type="number"
              min={1500}
              max={2100}
              dir="ltr"
              value={form.yearTo}
              onChange={(e) => set("yearTo", e.target.value)}
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="r-type">{t.research.type}</Label>
            <NativeSelect id="r-type" value={form.type} onChange={(e) => set("type", e.target.value)}>
              <option value="">{t.research.anyType}</option>
              {WORK_TYPES.map((ty) => (
                <option key={ty} value={ty}>
                  {t.research.types[ty]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="r-subject">{t.research.subject}</Label>
            <Input
              id="r-subject"
              value={form.subject}
              maxLength={100}
              onChange={(e) => set("subject", e.target.value)}
              dir="auto"
            />
          </div>
          <Label className="self-end pb-2 font-normal">
            <input
              type="checkbox"
              className="size-4 accent-secondary"
              checked={form.openAccess}
              onChange={(e) => set("openAccess", e.target.checked)}
            />
            <LockOpen className="size-4" aria-hidden /> {t.research.openAccess}
          </Label>
        </div>
        <fieldset className="flex flex-wrap items-center gap-3 text-sm">
          <legend className="sr-only">{t.research.sources}</legend>
          <span className="text-muted-foreground">{t.research.sources}:</span>
          {PROVIDERS.map((p) => (
            <Label key={p} className="font-normal">
              <input
                type="checkbox"
                className="size-4 accent-secondary"
                checked={form.providers.includes(p)}
                onChange={(e) =>
                  set("providers", e.target.checked ? [...form.providers, p] : form.providers.filter((x) => x !== p))
                }
              />
              {providerName(p)}
            </Label>
          ))}
          <span className="ms-auto text-xs text-muted-foreground">
            {quota.limit === null
              ? t.research.quotaUnlimited
              : fmt(t.research.quota, { used: quota.used, limit: quota.limit })}
          </span>
        </fieldset>
        <p className="text-xs text-muted-foreground">{t.research.integrity}</p>
      </form>

      <FormError message={error} />

      {data && (
        <section aria-live="polite" aria-busy={pending} className="grid gap-4">
          {data.errors.length > 0 && (
            <Alert variant="warning">
              <AlertDescription>
                {data.errors
                  .map((e) => fmt(t.research.providerErrors[e.kind], { p: providerName(e.provider) }))
                  .join(" · ")}
              </AlertDescription>
            </Alert>
          )}
          {data.library.length > 0 && (
            <Card>
              <CardContent className="grid gap-2">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <Library className="size-4" aria-hidden /> {t.research.officeLibrary}
                </p>
                <ul className="grid gap-1 text-sm">
                  {data.library.map((l) => (
                    <li key={l.id} dir="auto">
                      {l.title} {l.year ? `(${l.year})` : ""} {l.journal ? `· ${l.journal}` : ""}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {total > 0 ? fmt(t.research.about, { n: formatNumber(total, locale) }) : null} ·{" "}
              {fmt(t.research.page, { n: page })}
              {data.enrichedWithUnpaywall ? ` · ${t.research.unpaywall}` : ""}
            </p>
            {projects.length > 0 && (
              <NativeSelect
                aria-label={t.research.saveTo}
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-56"
              >
                <option value="">{t.research.noProject}</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </NativeSelect>
            )}
          </div>

          {data.works.length === 0 ? (
            <p className="py-10 text-center text-muted-foreground">{t.research.noResults}</p>
          ) : (
            <ol className="grid gap-3">
              {data.works.map((w) => {
                const isSaved = Boolean(w.doi && saved.has(w.doi));
                return (
                  <li key={w.key}>
                    <article className="grid gap-2 rounded-xl border bg-card p-4 shadow-xs" dir="auto">
                      <h3 className="text-base leading-snug font-semibold">
                        {w.url ? (
                          <a
                            href={w.url}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="hover:underline"
                          >
                            {w.title}
                          </a>
                        ) : (
                          w.title
                        )}
                      </h3>
                      {w.authors.length > 0 && <p className="text-sm text-muted-foreground">{authorLine(w)}</p>}
                      <p className="text-sm">
                        {[w.venue, w.year, w.volume ? `${w.volume}${w.issue ? `(${w.issue})` : ""}` : null, w.pages]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge variant="outline">{t.research.types[w.type]}</Badge>
                        {w.citationCount !== null && (
                          <Badge variant="muted">
                            {fmt(t.research.citations, { n: formatNumber(w.citationCount, locale) })}
                          </Badge>
                        )}
                        {w.isOpenAccess && (
                          <Badge variant="secondary">
                            <LockOpen /> OA
                          </Badge>
                        )}
                        {w.doi && (
                          <a
                            href={`https://doi.org/${w.doi}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-muted-foreground hover:underline"
                            dir="ltr"
                          >
                            doi:{w.doi}
                          </a>
                        )}
                        <span className="text-muted-foreground">
                          {t.research.foundIn}: {w.sources.map(providerName).join("، ")}
                        </span>
                      </div>
                      {w.abstract && (
                        <details className="text-sm">
                          <summary className="cursor-pointer text-secondary">{t.research.abstract}</summary>
                          <p className="mt-2 leading-relaxed text-muted-foreground">{w.abstract}</p>
                        </details>
                      )}
                      <div className="flex flex-wrap gap-1">
                        <Button
                          size="sm"
                          variant={isSaved ? "secondary" : "outline"}
                          disabled={isSaved || busyKey === w.key}
                          onClick={() => save(w)}
                        >
                          {isSaved ? <BookmarkCheck /> : <BookmarkPlus />}{" "}
                          {isSaved ? t.research.alreadySaved : t.research.save}
                        </Button>
                        <CiteDialog work={w} />
                        {w.oaUrl && (
                          <Button asChild size="sm" variant="ghost">
                            <a href={w.oaUrl} target="_blank" rel="noopener noreferrer nofollow">
                              <LockOpen /> {t.research.openAccessLink}
                            </a>
                          </Button>
                        )}
                        {w.url && (
                          <Button asChild size="sm" variant="ghost">
                            <a href={w.url} target="_blank" rel="noopener noreferrer nofollow">
                              <ExternalLink /> {t.research.publisherLink}
                            </a>
                          </Button>
                        )}
                        {canManageLibrary && w.doi && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyKey === `lib:${w.key}`}
                            onClick={() => addLib(w)}
                          >
                            <Library /> {t.research.addToLibrary}
                          </Button>
                        )}
                      </div>
                    </article>
                  </li>
                );
              })}
            </ol>
          )}
          <nav className="flex justify-between gap-2" aria-label="pagination">
            <Button variant="outline" disabled={page <= 1 || pending} onClick={() => run(page - 1)}>
              {t.research.previous}
            </Button>
            <Button
              variant="outline"
              disabled={pending || data.works.length === 0 || page >= 50}
              onClick={() => run(page + 1)}
            >
              {t.research.next}
            </Button>
          </nav>
        </section>
      )}
    </div>
  );
}
