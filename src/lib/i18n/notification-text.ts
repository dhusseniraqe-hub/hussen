import type { Dictionary } from "./index";
import { fmt } from "./format";

/** Render a notification in the reader's language from its (type, data). */
export function notificationText(t: Dictionary, type: string, data: Record<string, unknown>, fallback: string): string {
  const template = (t.notifications.types as Record<string, string>)[type];
  if (!template) return fallback;
  const vars: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(data ?? {})) vars[k] = typeof v === "number" ? v : String(v ?? "");
  if (typeof vars.status === "string")
    vars.status = (t.orderStatus as Record<string, string>)[vars.status] ?? vars.status;
  const text = fmt(template, vars);
  // Support notifications carry the latest message so it can be read at a glance.
  return type.startsWith("support.") && vars.preview ? `${text}: ${vars.preview}` : text;
}
