import { z } from "zod";
import { Constants } from "@/types/database";

// disabled selects submit undefined
const optionalUuid = z
  .preprocess((v) => v ?? "", z.union([z.uuid(), z.literal("")]))
  .transform((v) => v || null);

export const profileSchema = z.object({
  fullName: z.string().trim().min(3, "nameMin").max(120, "tooLong"),
  phone: z
    .string()
    .trim()
    .max(20, "tooLong")
    .refine((v) => v === "" || /^\+?[0-9 ]{7,20}$/.test(v), "phone")
    .transform((v) => v || null),
  locale: z.enum(["ar", "en"]),
  universityId: optionalUuid,
  departmentId: optionalUuid,
  academicLevel: z.union([z.enum(Constants.public.Enums.academic_level), z.literal("")]).transform((v) => v || null),
});

export type ProfileFormInput = z.input<typeof profileSchema>;
export type ProfileFormOutput = z.output<typeof profileSchema>;
