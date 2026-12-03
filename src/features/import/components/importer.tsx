"use client";

import { Download, Eye, Upload } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useOpsError } from "@/components/forms/use-action-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/format";
import type { ImportEntity } from "@/lib/import/entities";
import { commitImportAction, previewImportAction, type ImportPreview } from "../actions";

export function Importer({ entities }: { entities: ImportEntity[] }) {
  const { t } = useI18n();
  const opsError = useOpsError();
  const fileRef = useRef<HTMLInputElement>(null);
  const [entity, setEntity] = useState<ImportEntity>(entities[0]!);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const importErrors = t.importer.errors as Record<string, string>;

  const formData = () => {
    const f = fileRef.current?.files?.[0];
    if (!f) return null;
    const fd = new FormData();
    fd.set("entity", entity);
    fd.set("file", f);
    return fd;
  };

  const issueText = (issue: string) => {
    if (issue === "dupInFile" || issue === "dupInDb") return t.importer[issue];
    const [field, key] = issue.split(":");
    const msg =
      (t.validation as Record<string, string>)[key ?? ""] ??
      (t.importer as unknown as Record<string, string>)[key ?? ""] ??
      key;
    return `${field}: ${msg}`;
  };

  const runPreview = () => {
    const fd = formData();
    if (!fd) return setError(t.validation.required);
    setError(null);
    startTransition(async () => {
      const res = await previewImportAction(fd);
      if (!res.ok || !res.data) {
        setPreview(null);
        return setError(importErrors[res.ok ? "parse" : res.error] ?? opsError(res.ok ? "generic" : res.error));
      }
      setPreview(res.data);
    });
  };

  const runImport = () => {
    const fd = formData();
    if (!fd) return;
    startTransition(async () => {
      const res = await commitImportAction(fd);
      if (!res.ok || !res.data)
        return setError(importErrors[res.ok ? "parse" : res.error] ?? opsError(res.ok ? "generic" : res.error));
      toast.success(fmt(t.importer.done, { n: res.data.inserted, s: res.data.skipped }));
      setPreview(null);
      if (fileRef.current) fileRef.current.value = "";
    });
  };

  const keyCols = preview ? Object.keys(preview.rows[0]?.cells ?? {}).slice(0, 4) : [];

  return (
    <div className="grid gap-6">
      <div className="grid gap-4 sm:grid-cols-[14rem_1fr_auto] sm:items-end">
        <div className="grid gap-2">
          <Label htmlFor="imp-entity">{t.importer.entity}</Label>
          <NativeSelect
            id="imp-entity"
            value={entity}
            onChange={(e) => {
              setEntity(e.target.value as ImportEntity);
              setPreview(null);
            }}
          >
            {entities.map((e) => (
              <option key={e} value={e}>
                {t.importer.entities[e]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="imp-file">{t.importer.file}</Label>
          <Input id="imp-file" ref={fileRef} type="file" accept=".csv,.xlsx" onChange={() => setPreview(null)} />
        </div>
        <Button asChild variant="ghost">
          <a href={`/admin/import/template?entity=${entity}`}>
            <Download /> {t.importer.template}
          </a>
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t.importer.fileHint}</p>
      <div className="flex gap-2">
        <SubmitButton type="button" variant="secondary" pending={pending} onClick={runPreview}>
          <Eye /> {t.importer.preview}
        </SubmitButton>
      </div>
      <FormError message={error} />

      {preview && (
        <div className="grid gap-4" aria-live="polite">
          {preview.missingColumns.length > 0 && (
            <Alert variant="destructive">
              <AlertDescription>
                {fmt(t.importer.missingColumns, { cols: preview.missingColumns.join(", ") })}
              </AlertDescription>
            </Alert>
          )}
          {preview.unknownColumns.length > 0 && (
            <Alert variant="warning">
              <AlertDescription>
                {fmt(t.importer.unknownColumns, { cols: preview.unknownColumns.join(", ") })}
              </AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge variant="outline">
              {t.importer.rows}: {preview.total}
            </Badge>
            <Badge variant="secondary">
              {t.importer.valid}: {preview.valid}
            </Badge>
            <Badge variant="destructive">
              {t.importer.invalid}: {preview.invalid}
            </Badge>
            <Badge variant="accent">
              {t.importer.duplicates}: {preview.duplicates}
            </Badge>
          </div>
          <div className="max-h-[28rem] overflow-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.importer.row}</TableHead>
                  <TableHead>{t.importer.status}</TableHead>
                  {keyCols.map((c) => (
                    <TableHead key={c} dir="ltr">
                      {c}
                    </TableHead>
                  ))}
                  <TableHead>{t.importer.issues}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.rows.map((r) => (
                  <TableRow key={r.index}>
                    <TableCell className="tabular-nums">{r.index}</TableCell>
                    <TableCell>
                      <Badge
                        variant={r.state === "valid" ? "secondary" : r.state === "invalid" ? "destructive" : "accent"}
                      >
                        {t.importer.states[r.state]}
                      </Badge>
                    </TableCell>
                    {keyCols.map((c) => (
                      <TableCell key={c} className="max-w-48 truncate">
                        {r.cells[c]}
                      </TableCell>
                    ))}
                    <TableCell className="text-xs text-muted-foreground">
                      {r.issues.map(issueText).join(" · ")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div>
            <SubmitButton
              type="button"
              pending={pending}
              disabled={preview.valid === 0 || preview.missingColumns.length > 0}
              onClick={runImport}
            >
              <Upload /> {fmt(t.importer.importNow, { n: preview.valid })}
            </SubmitButton>
          </div>
        </div>
      )}
    </div>
  );
}
