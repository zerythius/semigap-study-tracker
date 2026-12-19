import { studySchema, type StudyData } from "../domain/study";
import { exportBackup } from "./backup";
import { UnreadableStudyData, type StudyRepository } from "./repository";

export const storageKey = "semigap:study-data";
type Store = Pick<Storage, "getItem" | "setItem">;

export class StorageConflict extends Error {
  constructor() {
    super("Load the latest study data before saving.");
  }
}

export class LocalStorageRepository implements StudyRepository {
  private snapshot: string | null | undefined;

  constructor(
    private readonly store: Store = window.localStorage,
    private readonly locks:
      | { request: (key: string, write: () => void) => Promise<void> }
      | undefined = typeof window === "undefined"
      ? undefined
      : window.navigator.locks,
  ) {}

  async load() {
    this.snapshot = undefined;
    const raw = this.store.getItem(storageKey);
    if (raw === null) {
      this.snapshot = null;
      return null;
    }
    let data: StudyData;
    try {
      data = studySchema.parse(JSON.parse(raw));
    } catch (cause) {
      throw new UnreadableStudyData(raw, cause);
    }
    this.snapshot = raw;
    return data;
  }

  async save(data: StudyData) {
    const raw = exportBackup(data);
    // Capture the version before waiting. A storage event can refresh this
    // repository while another tab holds the lock.
    const expected = this.snapshot;
    const write = () => {
      if (
        expected === undefined ||
        this.store.getItem(storageKey) !== expected
      ) {
        throw new StorageConflict();
      }
      this.store.setItem(storageKey, raw);
      this.snapshot = raw;
    };
    if (this.locks) {
      await this.locks.request(storageKey, write);
    } else write();
  }
}
