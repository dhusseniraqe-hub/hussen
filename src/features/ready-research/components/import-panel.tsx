"use client";

import { CheckCircle2, CircleAlert, FileUp, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-error";
import { useOpsError } from "@/components/forms/use-action-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { uploadOfficeDocument } from "@/features/documents/upload-client";
import { MAX_UPLOAD_BYTES } from "@/lib/files/policy";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/format";
import { autofillReadyResearchAIAction, importReadyResearchAction } from "../actions";

export const MAX_IMPORT_FILES = 20;

type Status = "queued" | "uploading" | "reading" | "ai" | "done" | "failed";
type Row = { key: string; file: File; status: Status; id?: string; title?: string; notes: string[]; error?: string };

/**
 * Bulk import: each Word file → upload (scan) → draft from the file's own details →
 * optional AI suggestions. Files are processed one after another; a failure in one
 * file never stops the others, and every step is a real server call.
 */
export function ReadyResearchImport({ ai }: { ai: "live" | "test" | "disabled" }) {
  const { t } = useI18n();
  const rr = t.readyResearch;
  const im = rr.import;
  const names = rr.fieldNames as Record<string, string>;
  const opsError = useOpsError();
  const docErrors = t.documents.errors as Record<string, string>;
  const message = (code: string) => docErrors[code] ?? opsError(code);
  const router = useRouter();
  const ids = useId();
  const [rows, setRows] = useState<Row[]>([]);
  const [price, setPrice] = useState("");
  const [useAI, setUseAI] = useState(ai !== "disabled");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (key: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch, notes: patch.notes ?? r.notes } : r)));
  const list = (fields: string[]) => fields.map((f) => names[f] ?? f).join("، ");

  const pick = (files: FileList | null) => {
    setError(null);
    const all = Array.from(files ?? []);
    if (all.length > MAX_IMPORT_FILES) setError(fmt(im.tooMany, { n: MAX_IMPORT_FILES }));
    setRows(
      all.slice(0, MAX_IMPORT_FILES).map((file, i) => {
        const bad = !/\.docx$/i.test(file.name) ? im.notWord : file.size > MAX_UPLOAD_BYTES ? im.tooLarge : null;
        return {
          key: `${i}-${file.name}`,
          file,
          status: bad ? "failed" : "queued",
          error: bad ?? undefined,
          notes: [],
        };
      }),
    );
  };

  const start = async () => {
    setError(null);
    const queue = rows.filter((r) => r.status === "queued");
    if (queue.length === 0) return setError(im.noFiles);
    setRunning(true);
    for (const row of queue) {
      update(row.key, { status: "uploading" });
      const up = await uploadOfficeDocument(row.file, {
        title: row.file.name.replace(/\.docx$/i, "").slice(0, 300) || "Word",
        category: "research",
        visibility: "internal",
      });
      if (!up.ok) {
        update(row.key, { status: "failed", error: message(up.error) });
        continue;
      }
      update(row.key, { status: "reading" });
      const res = await importReadyResearchAction({ documentId: up.documentId, price: price || null });
      if (!res.ok || !res.data) {
        update(row.key, { status: "failed", error: message(res.ok ? "generic" : res.error) });
        continue;
      }
      const { id, title, missing } = res.data;
      const notes: string[] = [];
      if (useAI && ai !== "disabled") {
        update(row.key, { status: "ai", id, title });
        const sug = await autofillReadyResearchAIAction(id);
        if (!sug.ok || !sug.data) notes.push(fmt(im.aiError, { error: message(sug.ok ? "generic" : sug.error) }));
        else if (sug.data.testMode) notes.push(im.aiTestDone);
        else if (sug.data.filled.length) notes.push(fmt(im.aiFilled, { fields: list(sug.data.filled) }));
        else notes.push(im.aiNothing);
        const stillMissing = missing.filter((f) => !(sug.ok && sug.data?.filled.includes(f)));
        if (stillMissing.length) notes.push(fmt(im.missing, { fields: list(stillMissing) }));
      } else if (missing.length) {
        notes.push(fmt(im.missing, { fields: list(missing) }));
      }
      update(row.key, { status: "done", id, title, notes });
    }
    setRunning(false);
    toast.success(im.doneAll);
    router.refresh();
  };

  return (
    <div className="grid gap-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor={`${ids}-files`}>{im.files}</Label>
          <Input
            id={`${ids}-files`}
            type="file"
            multiple
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            disabled={running}
            onChange={(e) => pick(e.target.files)}
          />
          <p className="text-sm text-muted-foreground">{fmt(im.filesHint, { n: MAX_IMPORT_FILES })}</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${ids}-price`}>{im.defaultPrice}</Label>
          <Input
            id={`${ids}-price`}
            inputMode="numeric"
            value={price}
            disabled={running}
            onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ""))}
          />
          <p className="text-sm text-muted-foreground">{im.defaultPriceHint}</p>
        </div>
      </div>

      <div className="grid gap-2 rounded-md border p-4">
        <div className="flex items-center gap-3">
          <Switch
            id={`${ids}-ai`}
            checked={useAI && ai !== "disabled"}
            disabled={ai === "disabled" || running}
            onCheckedChange={setUseAI}
          />
          <Label htmlFor={`${ids}-ai`}>{im.useAI}</Label>
        </div>
        <p className="text-sm text-muted-foreground">{im.aiNote}</p>
        {ai === "disabled" && (
          <Alert variant="warning">
            <AlertDescription>{im.aiDisabled}</AlertDescription>
          </Alert>
        )}
        {ai === "test" && (
          <Alert variant="warning">
            <AlertDescription>{im.aiTest}</AlertDescription>
          </Alert>
        )}
      </div>

      <FormError message={error} />
      <div>
        <Button onClick={start} disabled={running || rows.every((r) => r.status !== "queued")}>
          {running ? <Loader2 className="animate-spin" /> : <FileUp />} {im.start}
        </Button>
      </div>

      {rows.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.documents.file}</TableHead>
              <TableHead>{rr.status}</TableHead>
              <TableHead>{rr.fields.title}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.key}>
                <TableCell dir="ltr" className="max-w-56 truncate text-start">
                  {r.file.name}
                </TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-1">
                    {r.status === "done" ? (
                      <CheckCircle2 className="size-4 text-secondary" aria-hidden />
                    ) : r.status === "failed" ? (
                      <CircleAlert className="size-4 text-destructive" aria-hidden />
                    ) : r.status !== "queued" ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : null}
                    {im.statuses[r.status]}
                  </span>
                  {r.error && <p className="text-sm text-destructive">{r.error}</p>}
                  {r.notes.map((n) => (
                    <p key={n} className="text-sm text-muted-foreground">
                      {n}
                    </p>
                  ))}
                </TableCell>
                <TableCell>
                  {r.id ? (
                    <Link href={`/admin/ready-research/${r.id}`} className="font-medium hover:underline">
                      {r.title} — {im.review}
                    </Link>
                  ) : (
                    "—"
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
