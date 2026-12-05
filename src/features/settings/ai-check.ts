"use server";

import { fail, ok, type ActionResult } from "@/lib/actions";
import { aiConfig } from "@/lib/ai/config";
import { checkClaudeConnection, type ConnectionCheck } from "@/lib/ai/providers/claude";
import { getSession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/security/rate-limit";

export type AICheckResult = { mode: "claude" | "test" | "disabled"; check: ConnectionCheck | null };

/** Owner diagnostics: is the configured AI key accepted by the provider? (settings.manage only) */
export async function checkAIConnectionAction(): Promise<ActionResult<AICheckResult>> {
  const session = await getSession();
  if (!session?.can("settings.manage")) return fail("forbidden");
  const limit = await rateLimit(`ai-check:${session.userId}`, 10, 10 * 60 * 1000);
  if (!limit.allowed) return fail("rateLimited");
  const cfg = aiConfig();
  if (cfg.mode !== "claude") return ok({ mode: cfg.mode, check: null });
  return ok({ mode: "claude", check: await checkClaudeConnection({ apiKey: cfg.apiKey, model: cfg.model }) });
}
