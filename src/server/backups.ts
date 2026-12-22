import { automatic, objectRequest } from "./files";
import { exportBackup } from "../storage/backup";
import type { StudyData } from "../domain/study";

const interval = 24 * 60 * 60 * 1000;

export async function backupInfo(profile: string, target?: typeof automatic) {
  const response = await objectRequest("HEAD", profile, target);
  if (response.status === 404) return null;
  const savedAt = new Date(
    response.headers.get("last-modified") ?? "",
  ).toISOString();
  return {
    savedAt,
    etag: response.headers.get("etag"),
    version: Number(response.headers.get("x-amz-meta-version")),
  };
}

// One rolling automatic copy, separate from the user's manual checkpoint.
// Concurrent devices must not overwrite a copy made after this HEAD request.
export async function saveAutomatic(
  profile: string,
  version: number,
  data: StudyData,
) {
  const previous = await backupInfo(profile, automatic);
  if (
    previous &&
    (previous.version >= version ||
      Date.now() - Date.parse(previous.savedAt) < interval)
  )
    return false;
  if (previous && !previous.etag) throw Error("Missing object version");
  const result = await objectRequest(
    "PUT",
    profile,
    automatic,
    Buffer.from(exportBackup(data)),
    {
      "x-amz-meta-version": String(version),
      ...(previous ? { "If-Match": previous.etag! } : { "If-None-Match": "*" }),
    },
  );
  return result.ok;
}
