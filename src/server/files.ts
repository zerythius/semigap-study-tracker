import { AwsClient } from "aws4fetch";
import { z } from "zod";

export const maxMaterial = 3_000_000;
export function materialName(name: string, bytes: Buffer) {
  const cleaned = name.trim().normalize("NFC");
  if (!/^[\p{L}\p{N} _().-]{1,112}\.(pdf|png|jpe?g)$/iu.test(cleaned))
    return null;
  const ext = cleaned.split(".").pop()!.toLowerCase();
  const signature =
    ext === "pdf"
      ? "255044462d"
      : ext === "png"
        ? "89504e470d0a1a0a"
        : "ffd8ff";
  return bytes.subarray(0, signature.length / 2).toString("hex") === signature
    ? cleaned
    : null;
}
export const automatic = Symbol("automatic");
type Target = string | typeof automatic;
export function objectKey(profile: string, file?: Target) {
  return (
    "profiles/" +
    z.uuid().parse(profile) +
    "/" +
    (file === automatic
      ? "automatic.json"
      : file === undefined
        ? "latest.json"
        : "materials/" + z.uuid().parse(file))
  );
}
export async function objectRequest(
  method: "HEAD" | "GET" | "PUT" | "DELETE",
  profile: string,
  file?: Target,
  bytes?: Uint8Array,
  headers?: Record<string, string>,
) {
  const account = z
    .string()
    .regex(/^[a-f0-9]{32}$/)
    .parse(process.env.R2_ACCOUNT_ID);
  const bucket = z
    .string()
    .regex(/^[a-z0-9-]{3,63}$/)
    .parse(process.env.R2_BUCKET);
  const client = new AwsClient({
    accessKeyId: z.string().min(1).parse(process.env.R2_ACCESS_KEY_ID),
    secretAccessKey: z.string().min(1).parse(process.env.R2_SECRET_ACCESS_KEY),
    region: "auto",
    service: "s3",
    retries: 0,
  });
  const url = `https://${account}.r2.cloudflarestorage.com/${bucket}/${objectKey(profile, file)}`;
  const response = await client.fetch(url, {
    method,
    headers,
    body: bytes ? new Uint8Array(bytes) : undefined,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (
    !response.ok &&
    !((method === "GET" || method === "HEAD") && response.status === 404) &&
    !(method === "PUT" && headers && response.status === 412)
  )
    throw Error("Storage unavailable");
  return response;
}
