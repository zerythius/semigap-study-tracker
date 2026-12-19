import type { StudyData } from "../domain/study";

export interface StudyRepository {
  load(): Promise<StudyData | null>;
  save(data: StudyData, replace?: boolean): Promise<void>;
}

export class UnreadableStudyData extends Error {
  constructor(
    readonly raw: string,
    cause: unknown,
  ) {
    super("Study data could not be decoded. Preserve the original backup.", {
      cause,
    });
  }
}
