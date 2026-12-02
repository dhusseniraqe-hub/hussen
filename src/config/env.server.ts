import "server-only";
import { z } from "zod";

/** Server-only secrets. Importing this file from a client component fails the build. */
const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
});

export function serverEnv() {
  const parsed = serverSchema.safeParse({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
  if (!parsed.success) {
    throw new Error(`Missing server environment variables:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
