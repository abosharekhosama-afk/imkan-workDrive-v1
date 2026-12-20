export type FileRecord = {
  id: string;
  name: string;
  folderId?: string | null;
  ownerId?: string | null;
  ownerName?: string | null;
  ownerEmail?: string | null;
  ownerAvatar?: string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
  status?: string | null;
  isFinal?: boolean | null;
  checkedOutById?: string | null;
  checkedOutAt?: string | null;
  indexedAt?: string | null;
  fileType?: string | null;
  extension?: string | null;
  size?: number | null;
  mimeType?: string | null;
  deletedAt?: string | null;
  folderName?: string | null;
};

export type FolderRecord = {
  id: string;
  name: string;
  parentId?: string | null;
  ownerId?: string | null;
  ownerName?: string | null;
  ownerEmail?: string | null;
  ownerAvatar?: string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
  teamFolderId?: string | null;
  itemCount?: number | null;
  folderCount?: number | null;
  fileCount?: number | null;
  size?: number | null;
  storageUsedBytes?: number | null;
};

export type FolderContents = {
  folders: FolderRecord[];
  files: FileRecord[];
  /** Aggregate active-file byte size per listed folder (recursive). */
  folderSizes?: Record<string, number> | null;
  /** Latest contained-file updatedAt per listed folder (recursive). */
  folderUpdatedAt?: Record<string, string | null> | null;
  /** Cursor pagination (30 first, then 15 per scroll). */
  has_more?: boolean;
  next_cursor?: string | null;
};

export type FolderDetail = FolderRecord & FolderContents;
export type ResourceType = "FILE" | "FOLDER";