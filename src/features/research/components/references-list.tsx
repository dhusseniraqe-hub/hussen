"use client";

import { Copy, Download, ShieldCheck, ShieldQuestion, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useActionForm } from "@/components/forms/use-action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { CITATION_STYLE_IDS, type CitationStyleId } from "@/lib/citations/styles-list";
import { useI18n } from "@/lib/i18n/client";
import { moveReferenceAction, removeReferenceAction } from "../actions";

export type RefRow = {
  id: string;
  title: string;
  doi: string | null;
  verified: boolean;
  projectId: string | null;
  text: string;
  inText: string;
};

export function ReferencesList({
  rows,
  style,
  projects,
  projectFilter,
  basePath,
}: {
  rows: RefRow[];
  style: CitationStyleId;
  projects: { id: string; title: string }[];
  projectFilter: string;
  basePath: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const { pending, run } = useActionForm();

  const nav = (patch: Record<string, string>) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    router.push(`${basePath}?${sp}`);
  };
  const copy = (text: string) => {
    void navigator.clipboard.writeText(text);
    toast.success(t.references.copied);
  };
  const exportHref = (format: string) =>
    `/api/references/export?${new URLSearchParams({ format, ...(projectFilter ? { project: projectFilter } : {}) })}`;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <label htmlFor="ref-style" className="text-sm font-medium">
            {t.references.style}
          </label>
          <NativeSelect id="ref-style" value={style} onChange={(e) => nav({ style: e.target.value })} className="w-52">
            {CITATION_STYLE_IDS.map((s) => (
              <option key={s} value={s}>
                {t.references.styles[s]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1">
          <label htmlFor="ref-project" className="text-sm font-medium">
            {t.references.project}
          </label>
          <NativeSelect
            id="ref-project"
            value={projectFilter}
            onChange={(e) => nav({ project: e.target.value })}
            className="w-52"
          >
            <option value="">{t.references.allProjects}</option>
            <option value="none">{t.research.noProject}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="ms-auto flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={rows.length === 0}
            onClick={() => copy(rows.map((r) => r.text).join("\n\n"))}
          >
            <Copy /> {t.references.copyAll}
          </Button>
          {(["bibtex", "ris", "csv"] as const).map((f) => (
            <Button key={f} asChild variant="outline" aria-disabled={rows.length === 0}>
              <a href={exportHref(f)}>
                <Download /> {f.toUpperCase()}
              </a>
            </Button>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t.references.zotero}</p>
      <ol className="grid gap-3">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-2 rounded-lg border bg-card p-4">
            <p className="text-sm leading-relaxed select-all" dir="ltr">
              {r.text || r.title}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {r.verified ? (
                <Badge variant="secondary">
                  <ShieldCheck /> {t.research.verified}
                </Badge>
              ) : (
                <Badge variant="accent">
                  <ShieldQuestion /> {t.research.unverified}
                </Badge>
              )}
              {r.inText && (
                <span className="text-muted-foreground">
                  {t.references.inText}: <bdi dir="ltr">{r.inText}</bdi>
                </span>
              )}
              <div className="ms-auto flex items-center gap-1">
                <Button size="sm" variant="ghost" onClick={() => copy(r.text)}>
                  <Copy /> {t.references.copy}
                </Button>
                {projects.length > 0 && (
                  <NativeSelect
                    aria-label={t.references.move}
                    className="h-8 w-40 text-xs"
                    value={r.projectId ?? ""}
                    disabled={pending}
                    onChange={(e) =>
                      run(() => moveReferenceAction(r.id, e.target.value || null), { success: t.common.saved })
                    }
                  >
                    <option value="">{t.research.noProject}</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </NativeSelect>
                )}
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={pending}
                  aria-label={t.references.remove}
                  onClick={() => run(() => removeReferenceAction(r.id), { success: t.references.removed })}
                >
                  <Trash2 className="text-destructive" />
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
