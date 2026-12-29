import { z } from "zod";
import { studySchema } from "./study";

export const username = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_]{3,32}$/)
  .toLowerCase();
export const passwordLimits = { minLength: 8, maxLength: 128 } as const;
const password = z
  .string()
  .min(passwordLimits.minLength)
  .max(passwordLimits.maxLength);
export const recoveryCode = z
  .string()
  .max(48)
  .transform((s) => s.replace(/[- ]/g, "").toLowerCase())
  .pipe(z.string().regex(/^[a-f0-9]{32}$/));
export const recovery = z.strictObject({
  action: z.literal("reset"),
  username,
  code: recoveryCode,
  password,
});
const reauth = z.strictObject({ id: z.uuid(), password });
export const credentials = z.strictObject({
  action: z.enum(["login", "register"]),
  username,
  password,
});
export const account = z.strictObject({ id: z.uuid(), username });
export type Account = z.infer<typeof account>;
export const version = z.int().nonnegative();
export const emailAddress = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254));
export const emailCode = z
  .string()
  .max(24)
  .transform((value) => value.replace(/[- ]/g, "").toLowerCase())
  .pipe(z.string().regex(/^[a-f0-9]{12}$/));
export const emailRequest = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("emailInfo"), id: z.uuid().optional() }),
  reauth.extend({ action: z.literal("verifyStart"), email: emailAddress }),
  z.strictObject({
    action: z.literal("verifyFinish"),
    id: z.uuid(),
    email: emailAddress,
    code: emailCode,
  }),
  reauth.extend({ action: z.literal("emailRemove") }),
  z.strictObject({
    action: z.literal("emailStart"),
    username,
    email: emailAddress,
  }),
  z.strictObject({
    action: z.literal("emailFinish"),
    username,
    code: emailCode,
    password,
  }),
]);
export const cloudRequest = z.discriminatedUnion("action", [
  ...emailRequest.options,
  credentials,
  recovery,
  reauth.extend({ action: z.literal("rotate") }),
  reauth.extend({ action: z.literal("delete"), username }),
  z.strictObject({
    action: z.literal("read"),
    id: z.uuid().optional(),
    since: version.optional(),
  }),
  z.strictObject({ action: z.literal("logout"), id: z.uuid() }),
  z.strictObject({
    action: z.literal("save"),
    id: z.uuid(),
    version,
    replace: z.boolean().default(false),
    data: studySchema,
  }),
]);
export type CloudRequest = z.infer<typeof cloudRequest>;
export const snapshot = z.strictObject({
  account,
  version,
  generation: version,
  data: studySchema.nullable(),
});
export type Snapshot = z.infer<typeof snapshot>;
