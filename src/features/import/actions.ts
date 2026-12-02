"use server";

import { revalidatePath } from "next/cache";
import { fail, ok, type ActionResult } from "@/lib/actions";
import { authorize, dbFail, isAuthorized } from "@/lib/auth/guard";
import {
  ENTITY_DEFS,
  evaluateRows,
  IMPORT_ENTITIES,
  resolveHeaders,
  type ImportEntity,
  type PreviewRow,
} from "@/lib/import/entities";
import { ImportParseError, IMPORT_LIMITS, parseTable } from "@/lib/import/parse";
import { loadLookupContext } from "./context";

export type ImportPreview = {
  entity: ImportEntity;
  total: number;
  valid: number;
  invalid: number;
  duplicates: number;
  unknownColumns: string[];
  missingColumns: string[];
  rows: PreviewRow[]; // first 300 rows for display
};

async function evaluate(form: FormData) {
  const entity = String(form.get("entity") ?? "") as ImportEntity;
  if (!IMPORT_ENTITIES.includes(entity)) return { error: fail("invalid") } as const;
  const def = ENTITY_DEFS[entity];
  const auth = await authorize("import.run");
  if (!isAuthorized(auth)) return { error: auth } as const;
  if (!auth.session.can(def.permission)) return { error: fail("forbidden") } as const;

  const file = form.get("file");
  if (!(file instanceof File)) return { error: fail("parse") } as const;
  if (file.size > IMPORT_LIMITS.maxBytes) return { error: fail("tooLarge") } as const;

  let table;
  try {
    table = await parseTable(file.name, new Uint8Array(await file.arrayBuffer()));
  } catch (e) {
    return { error: fail(e instanceof ImportParseError ? e.code : "parse") } as const;
  }
  const { mapping, unknown, missing } = resolveHeaders(table.headers, def.columns);
  const ctx = await loadLookupContext(auth.supabase, entity);
  const { preview, valid } = evaluateRows(
    def as (typeof ENTITY_DEFS)["customers"],
    table.rows,
    mapping,
    table.headers,
    ctx,
  );
  return { auth, entity, preview, valid, unknown, missing } as const;
}

export async function previewImportAction(form: FormData): Promise<ActionResult<ImportPreview>> {
  const r = await evaluate(form);
  if ("error" in r) return r.error as ActionResult<never>;
  const count = (s: PreviewRow["state"]) => r.preview.filter((p) => p.state === s).length;
  return ok({
    entity: r.entity,
    total: r.preview.length,
    valid: count("valid"),
    invalid: count("invalid"),
    duplicates: count("duplicate"),
    unknownColumns: r.unknown,
    missingColumns: r.missing,
    rows: r.preview.slice(0, 300),
  });
}

/** Re-parses and re-validates the same file server-side (never trusts the preview), then inserts atomically. */
export async function commitImportAction(form: FormData): Promise<ActionResult<{ inserted: number; skipped: number }>> {
  const r = await evaluate(form);
  if ("error" in r) return r.error as ActionResult<never>;
  if (r.missing.length) return fail("invalid");
  if (r.valid.length === 0) return ok({ inserted: 0, skipped: r.preview.length });

  const table = r.entity === "customers" ? "customers" : r.entity === "orders" ? "orders" : "research_sources";
  // Single INSERT statement → all-or-nothing.
  const { error } = await r.auth.supabase.from(table).insert(r.valid as never);
  if (error) return dbFail(error);

  revalidatePath(`/admin/${r.entity === "sources" ? "library" : r.entity}`);
  return ok({ inserted: r.valid.length, skipped: r.preview.length - r.valid.length });
}
