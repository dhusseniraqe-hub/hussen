import type { Dictionary } from "@/lib/i18n";

export function authErrorMessage(t: Dictionary, key: string): string {
  const errors = t.auth.errors as Record<string, string>;
  return errors[key] ?? errors.generic!;
}
