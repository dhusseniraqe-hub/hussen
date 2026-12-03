"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "./client";

type Browser = ReturnType<typeof createClient>;

/**
 * Subscribes to a Realtime channel AS THE SIGNED-IN USER.
 *
 * Sign-in happens in a Server Action, so the browser client never sees a
 * SIGNED_IN event and may join the channel with only the anon key. Realtime
 * then applies RLS for `anon` and delivers nothing (found by the stack E2E:
 * students did not receive staff replies live). The access token is set on the
 * socket before joining; Realtime verifies it and applies the user's RLS.
 *
 * Returns a cleanup function. Never throws: realtime is an enhancement.
 */
export function subscribeAsUser(
  build: (supabase: Browser) => RealtimeChannel,
  onStatus?: (status: string) => void,
): () => void {
  let supabase: Browser | null = null;
  let channel: RealtimeChannel | null = null;
  let cancelled = false;
  void (async () => {
    try {
      supabase = createClient();
      const { data } = await supabase.auth.getSession();
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      if (cancelled) return;
      channel = build(supabase).subscribe((status) => onStatus?.(status));
    } catch {
      onStatus?.("CLOSED");
    }
  })();
  return () => {
    cancelled = true;
    if (supabase && channel) void supabase.removeChannel(channel);
  };
}
