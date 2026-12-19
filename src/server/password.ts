import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}
export async function createVerifier(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(password, salt)).toString("hex");
}
export async function matches(password: string, verifier?: string) {
  // Do the same expensive work for an unknown name.
  const [salt, digest] = verifier?.split(":") ?? [
    "0".repeat(32),
    "0".repeat(128),
  ];
  const valid = timingSafeEqual(
    await derive(password, salt),
    Buffer.from(digest, "hex"),
  );
  return valid && !!verifier;
}
