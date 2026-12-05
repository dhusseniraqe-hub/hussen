import "server-only";
import { fail, ok, type ActionResult } from "@/lib/actions";
import type { createClient } from "@/lib/supabase/server";
import { getAIProvider } from "./index";
import { SYSTEM_PROMPT } from "./prompts";
import { finishUsage } from "./server-ops";
import { AIProviderError, type AIRequest, type AIResponse } from "./types";

type Supa = Awaited<ReturnType<typeof createClient>>;

export type AIRunResult = {
  text: string;
  citations: AIResponse["citations"];
  stopReason: AIResponse["stopReason"];
  testMode: boolean;
  model: string;
};

/**
 * One metered model call: reserve quota (DB, atomic) → call provider →
 * record tokens & cost (service role). Errors never consume the user's quota.
 */
export async function runMetered(
  supabase: Supa,
  tool: string,
  req: Omit<AIRequest, "system">,
): Promise<ActionResult<AIRunResult>> {
  const provider = getAIProvider();
  if (!provider) return fail("aiDisabled");

  const { data: usageId, error } = await supabase.rpc("ai_begin", {
    p_tool: tool,
    p_provider: provider.id,
    p_model: provider.model,
  });
  if (error) return fail("forbidden");
  if (usageId == null) return fail("aiQuota");

  try {
    const response = await provider.complete({ ...req, system: SYSTEM_PROMPT }, AbortSignal.timeout(180_000));
    await finishUsage(usageId, { ok: true, response });
    return ok({
      text: response.text,
      citations: response.citations,
      stopReason: response.stopReason,
      testMode: provider.testMode,
      model: response.model,
    });
  } catch (err) {
    const code = err instanceof AIProviderError ? err.code : "unknown";
    // Provider's own message (keys redacted by the adapter) for the host's function logs.
    console.error(`AI request failed (${code}):`, (err as Error).message);
    await finishUsage(usageId, { ok: false, errorCode: code, model: provider.model });
    return fail(code === "rate_limited" || code === "overloaded" ? "aiBusy" : "aiFailed");
  }
}
