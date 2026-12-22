import { createClerkClient } from "@clerk/backend";
import type { CloudRequest } from "../domain/cloud";
import { syncProfile } from "./neon";

export async function authenticate(req: Request) {
  const client = createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY,
    publishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  });
  const origin = process.env.SITE_URL!;
  if (req.headers.get("origin") !== origin) return null;
  const session = await client.authenticateRequest(req, {
    authorizedParties: [origin],
    acceptsToken: "session_token",
  });
  if (!session.isAuthenticated) return null;
  return { client, owner: session.toAuth().userId };
}
export async function managedRequest(req: Request, cmd: CloudRequest) {
  const session = await authenticate(req);
  if (!session) return { status: 401 };
  return syncProfile(session.owner, cmd);
}
