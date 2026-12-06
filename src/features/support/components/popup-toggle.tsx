"use client";

import { useEffect, useId, useState } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/lib/i18n/client";
import { POPUP_EVENT, readPopupMuted, writePopupMuted } from "../popup-preference";

/** Turns the support popup chat on/off for this browser (kept in sync with the popup's own button). */
export function SupportPopupToggle() {
  const { t } = useI18n();
  const d = t.support.dock;
  const id = useId();
  const [on, setOn] = useState(true);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only preference
    setOn(!readPopupMuted());
    const sync = () => setOn(!readPopupMuted());
    window.addEventListener(POPUP_EVENT, sync);
    return () => window.removeEventListener(POPUP_EVENT, sync);
  }, []);

  return (
    <div className="mb-4 flex items-start gap-3 rounded-lg border p-3">
      <Switch
        id={id}
        checked={on}
        aria-describedby={`${id}-hint`}
        onCheckedChange={(v) => {
          setOn(v);
          writePopupMuted(!v);
        }}
      />
      <div className="grid gap-0.5">
        <Label htmlFor={id}>{d.toggleLabel}</Label>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {d.toggleHint}
        </p>
      </div>
    </div>
  );
}
