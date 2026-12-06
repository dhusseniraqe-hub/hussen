"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { subscribeAsUser } from "@/lib/supabase/realtime";

/** Refreshes the support inbox when a conversation changes (RLS limits the stream to the office). */
export function InboxLive() {
  const router = useRouter();
  useEffect(
    () =>
      subscribeAsUser((supabase) =>
        supabase
          .channel("support-inbox")
          .on("postgres_changes", { event: "*", schema: "public", table: "support_conversations" }, () =>
            router.refresh(),
          ),
      ),
    [router],
  );
  return null;
}
