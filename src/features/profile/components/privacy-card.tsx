"use client";

import { Download, UserX } from "lucide-react";
import { ConfirmAction } from "@/components/data/confirm-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n/client";
import { formatDate } from "@/lib/i18n/format";
import { setDeletionRequestAction } from "../actions";

/** Personal data: download a copy, request (or withdraw) account deletion. */
export function PrivacyCard({ deletionRequestedAt }: { deletionRequestedAt: string | null }) {
  const { t, locale } = useI18n();
  return (
    <Card className="h-fit lg:col-start-3">
      <CardHeader>
        <CardTitle>{t.privacy.title}</CardTitle>
        <CardDescription>{t.privacy.subtitle}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Button asChild variant="outline">
          <a href="/api/me/export" download>
            <Download aria-hidden /> {t.privacy.export}
          </a>
        </Button>
        {deletionRequestedAt ? (
          <>
            <p className="text-sm text-muted-foreground" role="status">
              {t.privacy.requestedOn.replace("{date}", formatDate(deletionRequestedAt, locale))}
            </p>
            <ConfirmAction
              trigger={<Button variant="ghost">{t.privacy.withdraw}</Button>}
              description={t.privacy.withdrawConfirm}
              confirmLabel={t.privacy.withdraw}
              action={() => setDeletionRequestAction(false)}
              success={t.privacy.withdrawn}
            />
          </>
        ) : (
          <ConfirmAction
            trigger={
              <Button variant="ghost" className="text-destructive">
                <UserX aria-hidden /> {t.privacy.requestDeletion}
              </Button>
            }
            description={t.privacy.requestConfirm}
            confirmLabel={t.privacy.requestDeletion}
            action={() => setDeletionRequestAction(true)}
            success={t.privacy.requested}
            destructive
          />
        )}
      </CardContent>
    </Card>
  );
}
