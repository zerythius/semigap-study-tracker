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

  constructor(private readonly store: Store = window.localStorage) {}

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
    if (this.snapshot === undefined || this.store.getItem(storageKey) !== this.snapshot) {
      throw new StorageConflict();
    }
    this.store.setItem(storageKey, raw);
    this.snapshot = raw;
  }
}
