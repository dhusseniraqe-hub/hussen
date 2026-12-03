"use client";

import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-error";
import { SubmitButton } from "@/components/forms/submit-button";
import { useOpsError } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { ACCEPT_ATTR, expectedMime, MAX_UPLOAD_BYTES } from "@/lib/files/policy";
import { useI18n } from "@/lib/i18n/client";
import { createClient } from "@/lib/supabase/client";
import { Constants, type Enums } from "@/types/database";
import { finalizePortalUploadAction, preparePortalUploadAction } from "@/features/portal/actions";
import { finalizeUploadAction, prepareUploadAction } from "../actions";

type Preset = {
  orderId?: string;
  customerId?: string;
  paymentId?: string;
  category?: Enums<"document_category">;
  visibility?: Enums<"document_visibility">;
  title?: string;
};

/**
 * Upload a new document (with metadata) or a new version of an existing one.
 * Flow: prepare (server) → direct upload to private storage → finalize (server verifies & scans).
 */
export function DocumentUploader({
  documentId,
  preset = {},
  triggerLabel,
  triggerVariant = "default",
  onDone,
  area = "office",
}: {
  area?: "office" | "portal";
  documentId?: string;
  preset?: Preset;
  triggerLabel?: string;
  triggerVariant?: "default" | "outline" | "ghost";
  onDone?: (documentId: string) => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const opsError = useOpsError();
  const ids = useId();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState(preset.title ?? "");
  const [category, setCategory] = useState<Enums<"document_category">>(preset.category ?? "other");
  const [visibility, setVisibility] = useState<Enums<"document_visibility">>(preset.visibility ?? "internal");
  const [tags, setTags] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const docErrors = t.documents.errors as Record<string, string>;
  const message = (code: string) => docErrors[code] ?? opsError(code);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!file) return setError(t.validation.required);
    if (!expectedMime(file.name)) return setError(docErrors.type!);
    if (file.size > MAX_UPLOAD_BYTES) return setError(docErrors.size!);
    if (!documentId && title.trim().length === 0) return setError(t.validation.required);

    startTransition(async () => {
      const prep =
        area === "portal"
          ? await preparePortalUploadAction({
              orderId: preset.orderId ?? null,
              title,
              category,
              file: { fileName: file.name, size: file.size },
            })
          : await prepareUploadAction({
              documentId: documentId ?? null,
              file: { fileName: file.name, size: file.size },
              meta: documentId
                ? undefined
                : {
                    title,
                    category,
                    visibility,
                    description: "",
                    tags,
                    orderId: preset.orderId ?? "",
                    customerId: preset.customerId ?? "",
                  },
            });
      if (!prep.ok || !prep.data) return setError(message(prep.ok ? "generic" : prep.error));

      const supabase = createClient();
      const { error: upErr } = await supabase.storage
        .from("documents")
        .uploadToSignedUrl(prep.data.path, prep.data.token, file, {
          contentType: expectedMime(file.name) ?? undefined,
        });
      if (upErr) return setError(docErrors.storage!);

      const fin =
        area === "portal"
          ? await finalizePortalUploadAction({
              documentId: prep.data.documentId,
              path: prep.data.path,
              fileName: file.name,
            })
          : await finalizeUploadAction({
              documentId: prep.data.documentId,
              path: prep.data.path,
              fileName: file.name,
              paymentId: preset.paymentId ?? null,
            });
      if (!fin.ok) return setError(message(fin.error));

      toast.success(t.documents.uploaded);
      setOpen(false);
      setFile(null);
      onDone?.(prep.data.documentId);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant} size={triggerVariant === "default" ? "default" : "sm"}>
          <Upload /> {triggerLabel ?? (documentId ? t.documents.newVersion : t.documents.upload)}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{documentId ? t.documents.newVersion : t.documents.upload}</DialogTitle>
          <DialogDescription>{t.documents.fileHint}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <FormError message={error} />
          <div className="grid gap-2">
            <Label htmlFor={`${ids}-file`}>{t.documents.file}</Label>
            <Input
              id={`${ids}-file`}
              type="file"
              accept={ACCEPT_ATTR}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setFile(f);
                if (f && !documentId && !title) setTitle(f.name.replace(/\.[^.]+$/, ""));
              }}
            />
          </div>
          {!documentId && (
            <>
              <div className="grid gap-2">
                <Label htmlFor={`${ids}-title`}>{t.documents.docTitle}</Label>
                <Input id={`${ids}-title`} value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor={`${ids}-cat`}>{t.documents.category}</Label>
                  <NativeSelect
                    id={`${ids}-cat`}
                    value={category}
                    onChange={(e) => setCategory(e.target.value as Enums<"document_category">)}
                  >
                    {Constants.public.Enums.document_category
                      .filter((c) => area === "office" || (c !== "deliverable" && c !== "contract"))
                      .map((c) => (
                        <option key={c} value={c}>
                          {t.documents.categories[c]}
                        </option>
                      ))}
                  </NativeSelect>
                </div>
                {area === "office" && (
                  <div className="grid gap-2">
                    <Label htmlFor={`${ids}-vis`}>{t.documents.visibility}</Label>
                    <NativeSelect
                      id={`${ids}-vis`}
                      value={visibility}
                      onChange={(e) => setVisibility(e.target.value as Enums<"document_visibility">)}
                    >
                      {Constants.public.Enums.document_visibility.map((v) => (
                        <option key={v} value={v}>
                          {t.documents.visibilities[v]}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                )}
              </div>
              {area === "office" && (
                <div className="grid gap-2">
                  <Label htmlFor={`${ids}-tags`}>{t.documents.tags}</Label>
                  <Input
                    id={`${ids}-tags`}
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                    placeholder={t.documents.tagsHint}
                  />
                </div>
              )}
            </>
          )}
          <SubmitButton pending={pending}>{pending ? t.documents.uploading : t.documents.upload}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}
