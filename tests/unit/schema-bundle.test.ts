import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("supabase/schema-bundle.sql", () => {
  it("contains every migration, in order (run scripts/bundle-schema.sh if this fails)", () => {
    const dir = join(process.cwd(), "supabase/migrations");
    const bundle = readFileSync(join(process.cwd(), "supabase/schema-bundle.sql"), "utf8");
    let at = 0;
    for (const f of readdirSync(dir)
      .filter((n) => n.endsWith(".sql"))
      .sort()) {
      const body = readFileSync(join(dir, f), "utf8");
      const i = bundle.indexOf(`-- ==== ${f} ====\n${body}`, at);
      expect(i, f).toBeGreaterThanOrEqual(at);
      at = i + body.length;
    }
  });
});
