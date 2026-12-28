import { timingSafeEqual } from "node:crypto";
import { cleanupOne, lifecycleEnabled } from "../../../server/lifecycle";
import { report } from "../../../server/monitoring";

export const maxDuration = 60;
export async function POST(req: Request) {
  const secret = process.env.SEMIGAP_CLEANUP_SECRET;
  if (!lifecycleEnabled() || !secret || secret.length < 32)
    return new Response(null, { status: 404 });
  const auth = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + secret);
  if (auth.length !== expected.length || !timingSafeEqual(auth, expected))
    return new Response(null, { status: 403 });
  try {
    return Response.json(
      { status: await cleanupOne() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    report({ event: "cleanup_failed" });
    return new Response(null, { status: 503 });
  }
}
