/** Pure calendar helpers working on YYYY-MM / YYYY-MM-DD strings (no timezone drift). */
export function parseMonth(value: string | undefined, fallback: string): { year: number; month: number } {
  const m = /^(\d{4})-(\d{2})$/.exec(value ?? "") ?? /^(\d{4})-(\d{2})/.exec(fallback)!;
  const year = Number(m[1]);
  const month = Math.min(12, Math.max(1, Number(m[2])));
  return { year, month };
}

export const pad = (n: number) => String(n).padStart(2, "0");
export const monthKey = (y: number, m: number) => `${y}-${pad(m)}`;

export function shiftMonth(y: number, m: number, delta: number) {
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

/** 6×7 grid of YYYY-MM-DD strings starting on Sunday. */
export function monthGrid(y: number, m: number): string[] {
  const first = new Date(Date.UTC(y, m - 1, 1));
  const start = new Date(first);
  start.setUTCDate(1 - first.getUTCDay());
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
}
