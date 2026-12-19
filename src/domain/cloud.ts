import { z } from "zod";
import { studySchema } from "./study";

export const username = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_]{3,32}$/)
  .toLowerCase();
export const credentials = z.strictObject({
  action: z.enum(["login", "register"]),
  username,
  password: z.string().min(12).max(128),
});
export const account = z.strictObject({ id: z.uuid(), username });
export type Account = z.infer<typeof account>;
export const version = z.int().nonnegative();
export const cloudRequest = z.discriminatedUnion("action", [
  credentials,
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
