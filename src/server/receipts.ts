import {
  backupNotice,
  type ReceiptMode,
  type ReceiptOutcome,
} from "../domain/backup-notices";
import { emailAddress } from "../domain/cloud";
import { database } from "./neon";
import { mailer } from "./mail";
import { report } from "./monitoring";
import type { authenticate } from "./managed";

export function receiptMode(): ReceiptMode {
  if (
    process.env.VERCEL_ENV === "production" ||
    process.env.NEXT_PUBLIC_SEMIGAP_PLATFORM !== "managed" ||
    process.env.NEXT_PUBLIC_SEMIGAP_R2 !== "enabled"
  )
    return "off";
  const mode = process.env.SEMIGAP_RECEIPTS ?? "simulate";
  if (mode === "resend" && mailer()?.key) return "resend";
  return mode === "simulate" ? "simulate" : "off";
}

export function receiptPayload(from: string, to: string) {
  const { subject, html, text } = backupNotice("manual");
  return {
    from: "Semigap <" + emailAddress.parse(from) + ">",
    to: [emailAddress.parse(to)],
    subject,
    html,
    text,
  };
}

type Session = NonNullable<Awaited<ReturnType<typeof authenticate>>>;

// Only called after R2 confirms the manual write. A stale simulation tab
// must never authorize a real email after the deployment mode changes.
export async function notifyBackup(
  session: Session,
  id: string,
  requested: string | null,
): Promise<ReceiptOutcome> {
  if (!requested) return "skipped";
  const mode = receiptMode();
  if (mode === "off" || requested !== mode) return "unavailable";
  if (mode === "simulate") return "simulated";
  try {
    const config = mailer();
    if (!config?.key) return "unavailable";
    const user = await session.client.users.getUser(session.owner);
    const address = user.primaryEmailAddress;
    if (address?.verification?.status !== "verified") return "unverified";
    const payload = receiptPayload(config.from, address.emailAddress);
    const [allowed] =
      await database()`UPDATE study_profiles SET receipt_at=now() WHERE id=${id} AND clerk_id=${session.owner} AND (receipt_at IS NULL OR receipt_at<now()-interval '1 hour') RETURNING id`;
    if (!allowed) return "limited";
    const response = await fetch(config.url, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + config.key,
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw Error("Receipt request failed");
    return "accepted";
  } catch {
    report({ event: "mail_delivery_failed" });
    return "failed";
  }
}
