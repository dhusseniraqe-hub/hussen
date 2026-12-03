import { zodResolver } from "@hookform/resolvers/zod";
import type { FieldValues, Resolver } from "react-hook-form";
import type { z } from "zod";

/**
 * Client-side validation that SUBMITS THE RAW INPUT.
 *
 * Server actions always re-validate with the same schema, so they must receive
 * what the schema accepts as input — not its transformed output (e.g. "" → null,
 * "a, b" → ["a", "b"]), which the schema would reject on the second pass.
 * Found by the full-stack E2E suite; enforced by ESLint (no direct zodResolver).
 */
export function inputResolver<S extends z.ZodType<FieldValues, FieldValues>>(
  schema: S,
): Resolver<z.input<S>, unknown, z.input<S>> {
  return zodResolver(schema, undefined, { raw: true }) as unknown as Resolver<z.input<S>, unknown, z.input<S>>;
}
