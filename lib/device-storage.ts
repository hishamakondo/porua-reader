import type { BookFormat } from "./types";

export interface LinkedFolderRecord {
  id: string;
  name: string;
  handle: FileSystemDirectoryHandle;
  lastSyncedAt: number;
  fileCount: number;
}

export interface DiscoveredBookFile {
  file: File;
  relativePath: string;
  folderName: string;
  format: BookFormat;
}

export interface StorageQuotaInfo {
  usageBytes: number;
  quotaBytes: number;
  persisted: boolean;
}

// Type augmentation for File System Access API (Chrome/Edge/Android Chromium)
interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: "read" | "readwrite";
    startIn?: "downloads" | "documents" | "desktop";
  }) => Promise<FileSystemDirectoryHandle>;
}

interface PermissionAwareDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (desc?: {
    mode?: "read" | "readwrite";
  }) => Promise<PermissionState>;
  requestPermission?: (desc?: {
    mode?: "read" | "readwrite";
  }) => Promise<PermissionState>;
  entries?: () => AsyncIterableIterator<[string, FileSystemHandle]>;
}

const SYNC_DB_NAME = "porua_storage_sync_db";
const SYNC_DB_VERSION = 1;
const STORE_HANDLES = "linked_folders";

// =====================================
// Pure testable helpers
// =====================================

export function isSupportedBookFileName(fileName: string): boolean {
  const lower = fileName.trim().toLowerCase();
  return lower.endsWith(".pdf") || lower.endsWith(".epub");
}

export function getBookFormatFromName(fileName: string): BookFormat {
  return fileName.trim().toLowerCase().endsWith(".epub") ? "epub" : "pdf";
}

export function deriveBookMetadataFromPath(
  rawRelativePath: string,
  fileName: string,
  fallbackFolder = "ডিভাইস স্টোরেজ"
): {
  title: string;
  folderName: string;
  virtualPath: string;
  format: BookFormat;
} {
  const normalized = rawRelativePath.replace(/\\/g, "/").trim();
  const parts = normalized.split("/").filter(Boolean);
  const cleanFileName = fileName.trim() || parts[parts.length - 1] || "book.pdf";
  const folderName =
    parts.length > 1 ? parts[parts.length - 2] : fallbackFolder;
  const virtualPath = `${folderName}/${cleanFileName}`;
  const title = cleanFileName.replace(/\.(pdf|epub)$/i, "").trim() || cleanFileName;
  return {
    title,
    folderName,
    virtualPath,
    format: getBookFormatFromName(cleanFileName),
  };
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

// =====================================
// Browser capability & storage quota
// =====================================

export function isDirectoryPickerSupported(): boolean {
  if (typeof window === "undefined") return false;
  return typeof (window as DirectoryPickerWindow).showDirectoryPicker === "function";
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function getStorageQuotaInfo(): Promise<StorageQuotaInfo | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) {
    return null;
  }
  try {
    const estimate = await navigator.storage.estimate();
    const persisted = navigator.storage.persisted
      ? await navigator.storage.persisted()
      : false;
    return {
      usageBytes: estimate.usage ?? 0,
      quotaBytes: estimate.quota ?? 0,
      persisted,
    };
  } catch {
    return null;
  }
}

// =====================================
// IndexedDB persistence for directory handles
// =====================================

function openSyncDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = window.indexedDB.open(SYNC_DB_NAME, SYNC_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLinkedFolder(
  handle: FileSystemDirectoryHandle,
  fileCount: number
): Promise<LinkedFolderRecord> {
  const record: LinkedFolderRecord = {
    id: handle.name.toLowerCase().replace(/[^a-z0-9\u0980-\u09ff_-]+/gi, "_") || `folder_${Date.now()}`,
    name: handle.name || "ডিভাইস ফোল্ডার",
    handle,
    lastSyncedAt: Date.now(),
    fileCount,
  };

  try {
    const db = await openSyncDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_HANDLES, "readwrite");
      tx.objectStore(STORE_HANDLES).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Gracefully continue even if handle persistence is restricted
  }

  return record;
}

export async function getLinkedFolders(): Promise<LinkedFolderRecord[]> {
  try {
    const db = await openSyncDb();
    const rows = await new Promise<LinkedFolderRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_HANDLES, "readonly");
      const req = tx.objectStore(STORE_HANDLES).getAll();
      req.onsuccess = () => resolve((req.result as LinkedFolderRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.sort((a, b) => b.lastSyncedAt - a.lastSyncedAt);
  } catch {
    return [];
  }
}

export async function removeLinkedFolder(id: string): Promise<void> {
  try {
    const db = await openSyncDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_HANDLES, "readwrite");
      tx.objectStore(STORE_HANDLES).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

// =====================================
// Directory Picker & Recursive Scanner
// =====================================

export async function queryFolderPermission(
  handle: FileSystemDirectoryHandle
): Promise<PermissionState> {
  const permHandle = handle as PermissionAwareDirectoryHandle;
  if (typeof permHandle.queryPermission !== "function") return "granted";
  try {
    return await permHandle.queryPermission({ mode: "read" });
  } catch {
    return "prompt";
  }
}

export async function requestFolderPermission(
  handle: FileSystemDirectoryHandle
): Promise<PermissionState> {
  const permHandle = handle as PermissionAwareDirectoryHandle;
  if (typeof permHandle.requestPermission !== "function") return "granted";
  try {
    return await permHandle.requestPermission({ mode: "read" });
  } catch {
    return "denied";
  }
}

export async function pickDeviceFolder(): Promise<FileSystemDirectoryHandle | null> {
  if (!isDirectoryPickerSupported()) return null;
  const win = window as DirectoryPickerWindow;
  try {
    return (await win.showDirectoryPicker?.({
      id: "porua-library-folder",
      mode: "read",
      startIn: "downloads",
    })) ?? null;
  } catch {
    // User cancelled or browser blocked picker
    return null;
  }
}

export async function scanDirectoryHandleForBooks(
  rootHandle: FileSystemDirectoryHandle,
  maxDepth = 5
): Promise<DiscoveredBookFile[]> {
  const results: DiscoveredBookFile[] = [];

  const walk = async (
    dirHandle: FileSystemDirectoryHandle,
    prefix: string,
    depth: number
  ) => {
    if (depth > maxDepth) return;
    const iterable = dirHandle as PermissionAwareDirectoryHandle;
    if (typeof iterable.entries !== "function") return;

    try {
      for await (const [entryName, entryHandle] of iterable.entries()) {
        // Skip hidden/system folders like .thumbnails or Android/data
        if (entryName.startsWith(".")) continue;
        const nextRelPath = prefix ? `${prefix}/${entryName}` : entryName;

        if (entryHandle.kind === "file") {
          if (!isSupportedBookFileName(entryName)) continue;
          try {
            const fileHandle = entryHandle as FileSystemFileHandle;
            const file = await fileHandle.getFile();
            const meta = deriveBookMetadataFromPath(
              nextRelPath,
              file.name,
              rootHandle.name || "ডিভাইস স্টোরেজ"
            );
            results.push({
              file,
              relativePath: meta.virtualPath,
              folderName: meta.folderName,
              format: meta.format,
            });
          } catch {
            // Skip unreadable file entries
          }
        } else if (entryHandle.kind === "directory") {
          await walk(
            entryHandle as FileSystemDirectoryHandle,
            nextRelPath,
            depth + 1
          );
        }
      }
    } catch {
      // Skip restricted directories cleanly
    }
  };

  await walk(rootHandle, rootHandle.name || "", 0);
  return results;
}
