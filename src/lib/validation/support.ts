import { z } from "zod";

export const supportMessageSchema = z.object({
  /** Omitted/null → the signed-in portal user's own conversation. */
  conversationId: z.uuid().nullish(),
  body: z.string().trim().min(1, "required").max(5000, "tooLong"),
});

export const supportStatusSchema = z.object({
  conversationId: z.uuid(),
  status: z.enum(["open", "closed"]),
});
