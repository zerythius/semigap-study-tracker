import { z } from "zod";
import {
  snapshot,
  version,
  type CloudRequest,
  type Snapshot,
} from "../domain/cloud";
import type { StudyData } from "../domain/study";
import type { StudyRepository } from "./repository";
import { StorageConflict } from "./local-storage";

export class CloudError extends Error {
  constructor(readonly status: number) {
    super("Cloud request failed");
  }
}

export async function request(command: CloudRequest): Promise<unknown> {
  const response = await fetch("/api/cloud", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Semigap": "1" },
    body: JSON.stringify(command),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new CloudError(response.status);
  return response.json();
}

export class CloudRepository implements StudyRepository {
  private constructor(private current: Snapshot) {}
  static async connect() {
    try {
      const result = snapshot.parse(await request({ action: "read" }));
      if (!result.data) throw new Error("Missing study snapshot");
      return new CloudRepository(result);
    } catch (error) {
      if (error instanceof CloudError && error.status === 401) return null;
      throw error;
    }
  }
  get account() {
    return this.current.account;
  }
  get version() {
    return this.current.version;
  }
  private serial = 0;
  get generation() {
    return this.current.generation;
  }
  async load() {
    return this.current.data;
  }
  async poll() {
    const previous = this.current;
    const ticket = ++this.serial;
    const next = snapshot.parse(
      await request({
        action: "read",
        id: this.account.id,
        since: this.version,
      }),
    );
    if (ticket !== this.serial) return null;
    if (next.account.id !== previous.account.id) throw new CloudError(401);
    if (!next.data || next.version <= this.version || previous !== this.current)
      return null;
    this.current = next;
    return next.data;
  }
  async save(data: StudyData, replace = false) {
    this.serial++;
    const previous = this.current;
    try {
      const response = await request({
        action: "save",
        replace,
        id: this.account.id,
        version: this.version,
        data,
      });
      const saved = z.object({ version }).parse(response);
      this.current = {
        ...previous,
        version: saved.version,
        generation: previous.generation + Number(replace),
        data,
      };
    } catch (error) {
      if (error instanceof CloudError && error.status === 409)
        throw new StorageConflict();
      throw error;
    }
  }
}
