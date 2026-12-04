import { z } from "zod";
import { Constants } from "@/types/database";

/** Ready-made research item (admin form). Messages are t.validation keys. */
const E = Constants.public.Enums;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "tooLong")
    .transform((v) => v || null);

export const readyResearchSchema = z.object({
  title: z.string().trim().min(3, "nameMin").max(300, "tooLong"),
  field: optionalText(120),
  academicLevel: z
    .union([z.enum(E.academic_level), z.literal("")])
    .transform((v) => (v || null) as (typeof E.academic_level)[number] | null),
  language: z.enum(["ar", "en", "ku"]),
  pages: z
    .union([z.string(), z.number()])
    .transform((v) => (v === "" || v === null ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 2000), "number"),
  summary: z.string().trim().min(10, "required").max(4000, "tooLong"),
  tableOfContents: optionalText(8000),
  price: z
    .union([z.string(), z.number()])
    .transform((v) => (typeof v === "number" ? v : Number(String(v).replace(/[,\s]/g, "") || 0)))
    .refine((v) => Number.isFinite(v) && v > 0 && v <= 999_999_999, "number"),
});
export type ReadyResearchInput = z.input<typeof readyResearchSchema>;
export type ReadyResearchOutput = z.output<typeof readyResearchSchema>;

export const READY_RESEARCH_LANGUAGES = ["ar", "en", "ku"] as const;
/** Only Word files are sold. */
export const READY_RESEARCH_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
