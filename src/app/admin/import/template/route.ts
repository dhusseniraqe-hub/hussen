import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { toXlsx } from "@/lib/files/tabular";
import { ENTITY_DEFS, IMPORT_ENTITIES, type ImportEntity } from "@/lib/import/entities";

/** Empty XLSX template with the canonical column headers for an import entity. */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session?.can("import.run")) return new NextResponse("Forbidden", { status: 403 });
  const entity = request.nextUrl.searchParams.get("entity") as ImportEntity;
  if (!IMPORT_ENTITIES.includes(entity)) return new NextResponse("Bad request", { status: 400 });
  const columns = ENTITY_DEFS[entity].columns.map((c) => (c.required ? `${c.key}` : c.key));
  const buf = await toXlsx([{ name: entity, columns, rows: [] }], false);
  return new NextResponse(Buffer.from(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="bahith_${entity}_template.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
