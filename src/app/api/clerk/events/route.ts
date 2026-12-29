import { verifyWebhook } from "@clerk/backend/webhooks";
import { readBytes } from "../../../../server/body";
import { forget, lifecycleEnabled } from "../../../../server/lifecycle";
import { report } from "../../../../server/monitoring";

export async function POST(req: Request) {
  if (!lifecycleEnabled()) return new Response(null, { status: 404 });
  const signingSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
  if (!signingSecret || !process.env.CLERK_INSTANCE_ID)
    return new Response(null, { status: 503 });
  let event;
  try {
    const bytes = await readBytes(req, 65536);
    if (!bytes) return new Response(null, { status: 413 });
    event = await verifyWebhook(
      new Request(req.url, {
        method: "POST",
        headers: req.headers,
        body: new Uint8Array(bytes),
      }),
      { signingSecret },
    );
  } catch {
    return new Response(null, { status: 400 });
  }
  if (event.instance_id !== process.env.CLERK_INSTANCE_ID)
    return new Response(null, { status: 403 });
  if (event.type !== "user.deleted") return new Response(null, { status: 204 });
  const owner = event.data?.id;
  if (
    !event.data?.deleted ||
    typeof owner !== "string" ||
    !/^user_[a-zA-Z0-9]{1,128}$/.test(owner)
  )
    return new Response(null, { status: 400 });
  try {
    await forget(owner);
    return new Response(null, { status: 204 });
  } catch {
    report({ event: "deletion_failed" });
    return new Response(null, { status: 503 });
  }
}
