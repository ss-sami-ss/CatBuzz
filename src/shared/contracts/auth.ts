import { z } from "zod";
import { toAsciiDigits } from "../validation/digits";
import { Uuid } from "./common";
import { Username } from "./users";

export const RegistrationInput = z.strictObject({
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60),
  username: Username,
  password: z.string().min(8).max(128),
  passwordConfirmation: z.string().max(128),
}).refine((input) => input.password === input.passwordConfirmation, {
  path: ["passwordConfirmation"], message: "رمز عبور و تکرار آن یکسان نیستند.",
});

export const PasswordSignInInput = z.strictObject({
  identifier: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(128),
});

/** D04: email activation is available now. Phone input is validated before checking transport availability. */
export const AuthChallengeRequest = z
  .object({
    contact: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("email"), value: z.string().trim().toLowerCase().pipe(z.email()) }),
      z.object({ kind: z.literal("phone"), value: z.string().trim().max(24).transform(toAsciiDigits).pipe(z.string().regex(/^\+?\d{8,15}$/)) }),
    ]),
    purpose: z.enum(["sign_up", "sign_in", "password_reset"]),
    registration: RegistrationInput.optional(),
  })
  .refine((input) => !input.registration || input.purpose === "sign_up")
  .meta({ id: "AuthChallengeRequest" });

/** Same answer whether or not an account exists (no account enumeration). */
export const AuthChallengeResponse = z
  .object({ challengeId: Uuid, expiresAt: z.iso.datetime({ offset: true }) })
  .meta({ id: "AuthChallengeResponse" });

export const AuthVerifyRequest = z
  .object({
    challengeId: Uuid,
    /** 6 digits; Persian keyboard digits are accepted. */
    code: z
      .string()
      .transform((v) => toAsciiDigits(v).replace(/\s/g, ""))
      .pipe(z.string().regex(/^\d{6}$/, "کد باید ۶ رقم باشد.")),
  })
  .meta({ id: "AuthVerifyRequest" });

export const PasswordResetInput = AuthVerifyRequest.extend({
  password: z.string().min(8).max(128),
  passwordConfirmation: z.string().max(128),
}).refine((input) => input.password === input.passwordConfirmation, {
  path: ["passwordConfirmation"], message: "رمز عبور و تکرار آن یکسان نیستند.",
}).meta({ id: "PasswordResetInput" });
