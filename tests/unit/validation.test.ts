import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema, totpSchema } from "@/lib/validation/auth";
import { profileSchema } from "@/lib/validation/profile";
import { settingsSchema } from "@/lib/validation/settings";
import { safeRedirectPath } from "@/lib/utils";
import { sanitizeSearch } from "@/features/users/queries";

describe("auth validation", () => {
  it("normalises email and rejects bad input", () => {
    expect(loginSchema.parse({ email: "  Ali@Example.COM ", password: "x" }).email).toBe("ali@example.com");
    expect(loginSchema.safeParse({ email: "nope", password: "x" }).success).toBe(false);
  });

  it("register requires strong matching passwords and a portal account type", () => {
    const base = {
      fullName: "Ali Hassan",
      email: "a@b.co",
      password: "abc12345",
      confirmPassword: "abc12345",
      accountType: "student",
    };
    expect(registerSchema.safeParse(base).success).toBe(true);
    expect(registerSchema.safeParse({ ...base, confirmPassword: "different1" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: "short1", confirmPassword: "short1" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: "onlyletters", confirmPassword: "onlyletters" }).success).toBe(
      false,
    );
    // privilege escalation attempt through the form is rejected
    expect(registerSchema.safeParse({ ...base, accountType: "super_admin" }).success).toBe(false);
  });

  it("TOTP code must be 6 digits", () => {
    expect(totpSchema.safeParse({ code: "123456" }).success).toBe(true);
    expect(totpSchema.safeParse({ code: "12345a" }).success).toBe(false);
  });
});

describe("profile & settings validation", () => {
  it("accepts empty optional fields as null", () => {
    const v = profileSchema.parse({
      fullName: "Sara Ali",
      phone: "",
      locale: "ar",
      universityId: "",
      departmentId: "",
      academicLevel: "",
    });
    expect(v).toMatchObject({ phone: null, universityId: null, departmentId: null, academicLevel: null });
  });
  it("rejects invalid phone and unknown academic level", () => {
    expect(
      profileSchema.safeParse({
        fullName: "Sara Ali",
        phone: "abc",
        locale: "ar",
        universityId: "",
        departmentId: "",
        academicLevel: "",
      }).success,
    ).toBe(false);
    expect(
      profileSchema.safeParse({
        fullName: "Sara Ali",
        phone: "",
        locale: "ar",
        universityId: "",
        departmentId: "",
        academicLevel: "professor",
      }).success,
    ).toBe(false);
  });
  it("deposit percent must be 0-100", () => {
    const base = {
      officeName: "BAHITH",
      officePhone: "",
      officeEmail: "",
      officeAddress: "",
      officeWhatsapp: "",
      officeTelegram: "",
      mfaRequired: true,
    };
    expect(settingsSchema.safeParse({ ...base, depositPercent: "50" }).success).toBe(true);
    expect(settingsSchema.safeParse({ ...base, depositPercent: 101 }).success).toBe(false);
  });
});

describe("security helpers", () => {
  it("safeRedirectPath blocks open redirects", () => {
    expect(safeRedirectPath("/admin/users?x=1")).toBe("/admin/users?x=1");
    expect(safeRedirectPath("https://evil.com")).toBe("/");
    expect(safeRedirectPath("//evil.com")).toBe("/");
    expect(safeRedirectPath("/\\evil.com")).toBe("/");
    expect(safeRedirectPath(undefined, "/portal")).toBe("/portal");
  });
  it("sanitizeSearch strips PostgREST filter syntax", () => {
    expect(sanitizeSearch("ali,email.eq.x)")).not.toMatch(/[,()]/);
    expect(sanitizeSearch("%admin%")).toBe("admin");
  });
});
