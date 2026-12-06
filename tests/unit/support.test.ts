import { describe, expect, it } from "vitest";
import { hasAnyChannel, mailtoLink, telegramLink, telLink, whatsappLink } from "@/lib/contact";
import { settingsSchema } from "@/lib/validation/settings";
import { supportMessageSchema } from "@/lib/validation/support";

describe("office contact links", () => {
  it("builds wa.me links from international or Iraqi local numbers", () => {
    expect(whatsappLink("+964 770 123 4567")).toBe("https://wa.me/9647701234567");
    expect(whatsappLink("00964-770-123-4567")).toBe("https://wa.me/9647701234567");
    expect(whatsappLink("07701234567")).toBe("https://wa.me/9647701234567");
    expect(whatsappLink("12345")).toBeNull();
    expect(whatsappLink("javascript:alert(1)")).toBeNull();
    expect(whatsappLink("")).toBeNull();
  });

  it("accepts Telegram usernames with @ or as t.me links and rejects anything else", () => {
    expect(telegramLink("@bahith_iq")).toBe("https://t.me/bahith_iq");
    expect(telegramLink("https://t.me/bahith_iq/")).toBe("https://t.me/bahith_iq");
    expect(telegramLink("bahith_iq")).toBe("https://t.me/bahith_iq");
    expect(telegramLink("ab")).toBeNull();
    expect(telegramLink("https://evil.example/bahith")).toBeNull();
  });

  it("builds mailto/tel links only from valid values", () => {
    expect(mailtoLink("info@bahith.iq")).toBe("mailto:info@bahith.iq");
    expect(mailtoLink("not an email")).toBeNull();
    expect(telLink("+964 770 123 4567")).toBe("tel:+9647701234567");
    expect(hasAnyChannel({ phone: null, email: null, whatsapp: "x", telegram: null })).toBe(false);
    expect(hasAnyChannel({ phone: null, email: "info@bahith.iq", whatsapp: null, telegram: null })).toBe(true);
  });
});

describe("validation", () => {
  const base = {
    officeName: "BAHITH",
    officePhone: "",
    officeEmail: "",
    officeAddress: "",
    mfaRequired: true,
    depositPercent: 50,
  };
  it("settings accept empty or valid WhatsApp/Telegram values only", () => {
    expect(settingsSchema.safeParse({ ...base, officeWhatsapp: "", officeTelegram: "" }).success).toBe(true);
    expect(
      settingsSchema.safeParse({ ...base, officeWhatsapp: "07701234567", officeTelegram: "@bahith_iq" }).success,
    ).toBe(true);
    const bad = settingsSchema.safeParse({ ...base, officeWhatsapp: "123", officeTelegram: "x y" });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues.map((i) => i.message).sort()).toEqual(["telegram", "whatsapp"]);
  });

  it("support messages are trimmed, non-empty and bounded", () => {
    expect(supportMessageSchema.parse({ body: "  مرحبا  " })).toEqual({ body: "مرحبا" });
    expect(supportMessageSchema.safeParse({ body: "   " }).success).toBe(false);
    expect(supportMessageSchema.safeParse({ body: "x".repeat(5001) }).success).toBe(false);
    expect(supportMessageSchema.safeParse({ body: "hi", conversationId: "nope" }).success).toBe(false);
  });
});
