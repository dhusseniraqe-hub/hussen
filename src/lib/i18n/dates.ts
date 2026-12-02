import { TIME_ZONE } from "./config";

/** Today's date (YYYY-MM-DD) in Asia/Baghdad. */
export function todayInBaghdad(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export type DueState = "overdue" | "today" | "upcoming" | "none";

export function dueState(dueDate: string | null, status: string, today = todayInBaghdad()): DueState {
  if (!dueDate || status === "completed" || status === "cancelled") return "none";
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  return "upcoming";
}
