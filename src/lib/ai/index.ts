import "server-only";
import { aiConfig } from "./config";
import { createClaudeProvider } from "./providers/claude";
import { createTestProvider } from "./providers/test";
import type { AIProvider } from "./types";

/** The configured provider, or null when AI is not configured (UI shows that state). */
export function getAIProvider(): AIProvider | null {
  const cfg = aiConfig();
  if (cfg.mode === "claude") return createClaudeProvider({ apiKey: cfg.apiKey, model: cfg.model });
  if (cfg.mode === "test") return createTestProvider();
  return null;
}

export type AIStatus = "live" | "test" | "disabled";
export function aiStatus(): AIStatus {
  const mode = aiConfig().mode;
  return mode === "claude" ? "live" : mode;
}
