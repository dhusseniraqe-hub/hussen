"use client";

import { Eye, EyeOff, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-error";
import { useActionForm, useOpsError } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { DocumentUploader } from "@/features/documents/components/document-uploader";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/format";
import {
  attachReadyResearchFileAction,
  autofillReadyResearchAIAction,
  setReadyResearchPublishedAction,
} from "../actions";

/** Upload a new Word file (or a new version of the current one) and link it to the item. */
export function ReadyResearchFileUpload({
  itemId,
  documentId,
  title,
}: {
  itemId: string;
  documentId: string | null;
  title: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const opsError = useOpsError();
  const [, startTransition] = useTransition();
  return (
    <DocumentUploader
      documentId={documentId ?? undefined}
      preset={{ category: "research", visibility: "internal", title }}
      triggerLabel={documentId ? t.readyResearch.replaceFile : t.readyResearch.uploadFile}
      triggerVariant={documentId ? "outline" : "default"}
      onDone={(docId) =>
        startTransition(async () => {
          const res = await attachReadyResearchFileAction(itemId, docId);
          if (!res.ok) return void toast.error(opsError(res.error));
          toast.success(t.readyResearch.fileAttached);
          router.refresh();
        })
      }
    />
  );
}

export function PublishToggle({ itemId, published }: { itemId: string; published: boolean }) {
  const { t } = useI18n();
  const { pending, error, run } = useActionForm();
  return (
    <div className="grid gap-1">
      <Button
        variant={published ? "outline" : "default"}
        disabled={pending}
        onClick={() =>
          run(() => setReadyResearchPublishedAction(itemId, !published), {
            success: published ? t.readyResearch.unpublishedOk : t.readyResearch.publishedOk,
          })
        }
      >
        {published ? <EyeOff /> : <Eye />} {published ? t.readyResearch.unpublish : t.readyResearch.publish}
      </Button>
      <FormError message={error} />
    </div>
  );
}

/** Fill the empty field / level / summary from the attached Word file with the configured AI provider. */
export function AISuggestButton({ itemId }: { itemId: string }) {
  const { t } = useI18n();
  const af = t.readyResearch.autofill;
  const names = t.readyResearch.fieldNames as Record<string, string>;
  const { pending, error, run } = useActionForm();
  return (
    <div className="grid gap-1">
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          run(() => autofillReadyResearchAIAction(itemId), {
            onSuccess: (d) => {
              if (d?.testMode) toast.info(t.readyResearch.import.aiTestDone);
              else if (d?.filled.length)
                toast.success(fmt(af.filled, { fields: d.filled.map((f) => names[f] ?? f).join("، ") }));
              else toast.info(af.nothing);
            },
          })
        }
      >
        <Sparkles /> {af.suggest}
      </Button>
      <p className="text-xs text-muted-foreground">{af.suggestHint}</p>
      <FormError message={error} />
    </div>
  );
}
