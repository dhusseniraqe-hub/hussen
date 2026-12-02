import { z } from "zod";
import { CITATION_STYLE_IDS } from "@/lib/citations/styles-list";
import { PROVIDERS } from "@/lib/scholarly/types";
import { Constants } from "@/types/database";

const year = z
  .union([z.string(), z.number(), z.null()])
  .transform((v) => (v === "" || v === null ? null : Number(v)))
  .refine((v) => v === null || (Number.isInteger(v) && v >= 1500 && v <= 2100), "number");

export const WORK_TYPES = [
  "article",
  "review",
  "book",
  "chapter",
  "thesis",
  "conference",
  "preprint",
  "dataset",
  "report",
] as const;

export const researchQuerySchema = z
  .object({
    q: z.string().trim().min(2, "required").max(300, "tooLong"),
    field: z.enum(["all", "title", "author", "doi"]),
    yearFrom: year,
    yearTo: year,
    type: z.union([z.enum(WORK_TYPES), z.literal("")]).transform((v) => v || null),
    openAccess: z.boolean(),
    subject: z
      .string()
      .trim()
      .max(100, "tooLong")
      .transform((v) => v || null),
    page: z.number().int().min(1).max(50),
    providers: z.array(z.enum(PROVIDERS)).min(1, "required"),
  })
  .refine((v) => !v.yearFrom || !v.yearTo || v.yearFrom <= v.yearTo, { path: ["yearTo"], message: "number" });
export type ResearchQueryInput = z.input<typeof researchQuerySchema>;

/** A work as echoed back by the browser (used only for display formatting or unverified saves). */
const authorSchema = z.object({
  given: z.string().max(200).optional(),
  family: z.string().max(200).optional(),
  literal: z.string().max(300).optional(),
});
export const clientWorkSchema = z.object({
  key: z.string().max(1200),
  title: z.string().trim().min(1).max(1000),
  authors: z.array(authorSchema).max(200),
  year: z.number().int().min(1500).max(2100).nullable(),
  venue: z.string().max(500).nullable(),
  publisher: z.string().max(300).nullable(),
  volume: z.string().max(50).nullable(),
  issue: z.string().max(50).nullable(),
  pages: z.string().max(50).nullable(),
  doi: z.string().max(300).nullable(),
  abstract: z.string().max(20000).nullable(),
  type: z.enum([...WORK_TYPES, "other"]),
  citationCount: z.number().int().nullable(),
  url: z.string().url().max(2000).nullable(),
  oaUrl: z.string().url().max(2000).nullable(),
  isOpenAccess: z.boolean().nullable(),
  language: z.string().max(20).nullable(),
  sources: z.array(z.enum(PROVIDERS)).max(4),
  externalIds: z.record(z.string(), z.string().max(100)),
});

export const citationStyleSchema = z.enum(CITATION_STYLE_IDS);

export const projectSchema = z.object({
  title: z.string().trim().min(2, "required").max(300, "tooLong"),
  field: z
    .string()
    .trim()
    .max(120, "tooLong")
    .transform((v) => v || null),
  description: z
    .string()
    .trim()
    .max(2000, "tooLong")
    .transform((v) => v || null),
});
export type ProjectInput = z.input<typeof projectSchema>;
export type ProjectOutput = z.output<typeof projectSchema>;

const list = (max: number) =>
  z
    .string()
    .max(2000, "tooLong")
    .transform((v) =>
      [
        ...new Set(
          v
            .split(/[;,،]/)
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      ]
        .slice(0, max)
        .map((s) => s.slice(0, 80)),
    );

export const librarySourceSchema = z.object({
  title: z.string().trim().min(2, "required").max(1000, "tooLong"),
  authors: z.string().max(4000, "tooLong"),
  year: year,
  journal: z
    .string()
    .trim()
    .max(500)
    .transform((v) => v || null),
  publisher: z
    .string()
    .trim()
    .max(300)
    .transform((v) => v || null),
  volume: z
    .string()
    .trim()
    .max(50)
    .transform((v) => v || null),
  issue: z
    .string()
    .trim()
    .max(50)
    .transform((v) => v || null),
  pages: z
    .string()
    .trim()
    .max(50)
    .transform((v) => v || null),
  doi: z
    .string()
    .trim()
    .max(300)
    .transform((v) => v || null),
  url: z
    .string()
    .trim()
    .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "required")
    .transform((v) => v || null),
  abstract: z
    .string()
    .trim()
    .max(20000)
    .transform((v) => v || null),
  keywords: list(30),
  tags: list(20),
  license: z
    .string()
    .trim()
    .max(120)
    .transform((v) => v || null),
  specialization: z
    .string()
    .trim()
    .max(120)
    .transform((v) => v || null),
  sourceType: z.enum(Constants.public.Enums.source_type),
  visibility: z.enum(Constants.public.Enums.source_visibility),
});
export type LibrarySourceInput = z.input<typeof librarySourceSchema>;
export type LibrarySourceOutput = z.output<typeof librarySourceSchema>;
