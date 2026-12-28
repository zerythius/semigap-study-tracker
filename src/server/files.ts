import { AwsClient } from "aws4fetch";
import { z } from "zod";

import { cleanMaterialName, maxMaterial } from "../domain/material";

// Bounded framing checks only. Never serve user-controlled files inline.
function framed(bytes: Buffer, extension: string) {
  if (extension === "pdf") {
    return (
      /^%PDF-(1\.[0-7]|2\.0)[\r\n]/.test(
        bytes.subarray(0, 10).toString("latin1"),
      ) &&
      /startxref\s+\d+\s+%%EOF\s*$/.test(
        bytes.subarray(-1024).toString("latin1"),
      )
    );
  }
  if (extension === "png") {
    return (
      bytes.length >= 57 &&
      bytes.subarray(0, 16).toString("hex") ===
        "89504e470d0a1a0a0000000d49484452" &&
      bytes.readUInt32BE(16) > 0 &&
      bytes.readUInt32BE(20) > 0 &&
      bytes.includes(Buffer.from("IDAT"), 33) &&
      bytes.subarray(-12).toString("hex") === "0000000049454e44ae426082"
    );
  }
  return (
    bytes.length > 12 &&
    bytes.subarray(0, 3).toString("hex") === "ffd8ff" &&
    bytes.includes(Buffer.from([0xff, 0xda]), 2) &&
    bytes.readUInt16BE(bytes.length - 2) === 0xffd9
  );
}
export function materialName(name: string, bytes: Buffer) {
  const cleaned = cleanMaterialName(name);
  if (!cleaned || !bytes.length || bytes.length > maxMaterial) return null;
  return framed(bytes, cleaned.split(".").pop()!.toLowerCase())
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
  const { client, base } = storage();
  const url = base + "/" + objectKey(profile, file);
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

export function storage() {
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
  return {
    client,
    base: `https://${account}.r2.cloudflarestorage.com/${bucket}`,
  };
}
