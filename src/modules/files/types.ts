export const FILES_MODULE_ID = "files";

/** A stored file's metadata. Its contents are an encrypted blob named by `id` (spec §4.8). */
export interface FileEntry {
  /** Stable id, also the blob's id. */
  id: string;
  title: string;
  category: string;
  /** The one folder the file sits in, or `""` for none. Folders don't nest and exist only through their files. */
  folder: string;
  description: string;
  /** Expired or no longer valid, but kept as a record: listed apart, with a stamped preview. */
  invalid: boolean;
  /** The date the user files this under, `YYYY-MM-DD`. Defaults to the file's modified date. */
  date: string;
  /** Original file name, used when saving a copy. */
  fileName: string;
  /** Content type the file is previewed with; opaque types are stored but never rendered. */
  mime: string;
  /** Plaintext size in bytes. */
  size: number;
  createdAt: string;
  updatedAt: string;
}

export interface FileFormInput {
  title: string;
  category: string;
  folder: string;
  invalid: boolean;
  description: string;
  date: string;
}

export type FileKind = "image" | "pdf" | "audio" | "video" | "other";

/** A folder as the list shows it: derived from the files in it, so an emptied folder disappears. */
export interface FolderSummary {
  name: string;
  /** The file whose preview stands for the folder: its first valid one, or its first if all are invalid. */
  cover: FileEntry;
  count: number;
  size: number;
}
