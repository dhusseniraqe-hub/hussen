import { z } from "zod";

/**
 * Validation messages are dictionary keys (t.validation[key]) so the same
 * schema validates on the client (React Hook Form) and the server (actions).
 */
export type ValidationKey =
  | "required"
  | "email"
  | "passwordMin"
  | "passwordStrength"
  | "passwordsMismatch"
  | "nameMin"
  | "tooLong"
  | "phone"
  | "code"
  | "number";

const email = z.string().trim().toLowerCase().min(1, "required").max(254, "tooLong").pipe(z.email("email"));

const newPassword = z
  .string()
  .min(8, "passwordMin")
  .max(72, "tooLong") // bcrypt limit
  .regex(/[A-Za-z؀-ۿ]/, "passwordStrength")
  .regex(/\d/, "passwordStrength");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "required").max(72, "tooLong"),
  next: z.string().max(500).optional(),
});

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(3, "nameMin").max(120, "tooLong"),
    email,
    password: newPassword,
    confirmPassword: z.string(),
    accountType: z.enum(["student", "researcher"]),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "passwordsMismatch" });

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({ password: newPassword, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "passwordsMismatch" });

export const totpSchema = z.object({ code: z.string().regex(/^\d{6}$/, "code") });

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/** Flatten zod issues to { field: messageKey } (first issue per field). */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
