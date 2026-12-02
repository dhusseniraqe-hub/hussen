/** Uniform result shape for server actions consumed by client forms. */
export type ActionResult<T = undefined> =
  { ok: true; data?: T; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };

export const ok = <T>(data?: T, message?: string): ActionResult<T> => ({ ok: true, data, message });
export const fail = (error: string, fieldErrors?: Record<string, string>): ActionResult<never> => ({
  ok: false,
  error,
  fieldErrors,
});

/** Map Postgres error codes raised by RLS/triggers to safe, user-facing categories. */
export function dbErrorKind(code: string | undefined): "forbidden" | "conflict" | "invalid" | "unknown" {
  switch (code) {
    case "42501":
      return "forbidden";
    case "23505":
      return "conflict";
    case "23514":
    case "22023":
    case "23502":
    case "23503":
      return "invalid";
    default:
      return "unknown";
  }
}
