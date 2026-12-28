import type { CloudRequest } from "../domain/cloud";

type Incident =
  | {
      event: "cloud_failure";
      action: CloudRequest["action"] | "unknown";
      timeout: boolean;
    }
  | {
      event:
        | "health_unavailable"
        | "identity_unavailable"
        | "storage_unavailable"
        | "cleanup_overdue"
        | "cleanup_failed"
        | "deletion_failed"
        | "file_request_failed"
        | "material_cleanup_failed"
        | "automatic_backup_failed"
        | "mail_delivery_failed";
    }
  | { event: "request_error"; kind: "render" | "route" | "other" };

// Only fixed labels and booleans cross this boundary. Never forward errors,
// HTTP metadata, environment variables, or the parsed command object.
export function report(incident: Incident) {
  console.error(JSON.stringify({ service: "semigap", ...incident }));
}
