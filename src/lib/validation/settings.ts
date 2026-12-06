import { z } from "zod";
import { telegramUsername, whatsappNumber } from "@/lib/contact";

export const settingsSchema = z.object({
  officeName: z.string().trim().min(2, "nameMin").max(120, "tooLong"),
  officePhone: z
    .string()
    .trim()
    .max(20, "tooLong")
    .refine((v) => v === "" || /^\+?[0-9 ]{7,20}$/.test(v), "phone"),
  officeEmail: z.union([z.literal(""), z.email("email")]),
  officeWhatsapp: z
    .string()
    .trim()
    .max(25, "tooLong")
    .refine((v) => v === "" || whatsappNumber(v) !== null, "whatsapp"),
  officeTelegram: z
    .string()
    .trim()
    .max(60, "tooLong")
    .refine((v) => v === "" || telegramUsername(v) !== null, "telegram"),
  officeAddress: z.string().trim().max(300, "tooLong"),
  mfaRequired: z.boolean(),
  depositPercent: z.coerce.number<string | number>().int("number").min(0, "number").max(100, "number"),
});

export type SettingsInput = z.input<typeof settingsSchema>;

/** Form field → settings key. Only these keys can be written from the UI. */
export const SETTINGS_KEYS = {
  officeName: "office.name",
  officePhone: "office.phone",
  officeEmail: "office.email",
  officeWhatsapp: "office.whatsapp",
  officeTelegram: "office.telegram",
  officeAddress: "office.address",
  mfaRequired: "security.admin_mfa_required",
  depositPercent: "orders.default_deposit_percent",
} as const;
export type SettingsOutput = z.output<typeof settingsSchema>;
