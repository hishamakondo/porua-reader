import { fnv1a64Hex } from "./polyglot-engine";
import type {
  AnnotationStroke,
  AppReadingTheme,
  BookModel,
  BookProgress,
  BookmarkItem,
  EpubFontFamily,
  EpubNoteItem,
  EpubTextAlign,
  LibrarySortMode,
  UiThemeMode,
} from "./types";

const KEY_THEME = "pref_reading_theme";
const KEY_UI_THEME = "pref_ui_theme_mode";
const KEY_IS_GRID = "pref_is_grid_view";
const KEY_FAVORITES = "pref_favorites_set";
const KEY_EPUB_FONT_SIZE = "pref_epub_font_size";
const KEY_EPUB_LINE_HEIGHT = "pref_epub_line_height";
const KEY_EPUB_FONT_FAMILY = "pref_epub_font_family";
const KEY_EPUB_MAX_WIDTH = "pref_epub_max_width";
const KEY_EPUB_TEXT_ALIGN = "pref_epub_text_align";
const KEY_VOLUME_KEY_PAGING = "pref_volume_key_paging";
const KEY_LIBRARY_SORT = "pref_library_sort";
const KEY_LIBRARY_CACHE = "porua_cached_library_v1";
const KEY_SAMPLE_SEEDED = "porua_sample_seeded_v1";
const KEY_PROGRESS_PREFIX = "book_prog_";
const KEY_BOOKMARKS_PREFIX = "bm_";
const KEY_ANNOTATIONS_PREFIX = "ann_";
const KEY_EPUB_NOTES_PREFIX = "enote_";

const DB_NAME = "porua_reader_db";
const DB_VERSION = 1;
const STORE_FILES = "book_files";
const STORE_COVERS = "book_covers";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function keyHash(path: string): string {
  return fnv1a64Hex(path);
}

// =====================================
// Preferences, Progress, Bookmarks
// =====================================

export function getUiThemeMode(): UiThemeMode {
  if (!isBrowser()) return "light";
  const val = window.localStorage.getItem(KEY_UI_THEME);
  if (val === "light" || val === "dark") return val;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function setUiThemeMode(mode: UiThemeMode): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(KEY_UI_THEME, mode);
}

export function isSampleSeeded(): boolean {
  if (!isBrowser()) return false;
  return window.localStorage.getItem(KEY_SAMPLE_SEEDED) === "true";
}

export function markSampleSeeded(): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(KEY_SAMPLE_SEEDED, "true");
}

export function getReadingTheme(): AppReadingTheme {
  if (!isBrowser()) return "light";
  const val = window.localStorage.getItem(KEY_THEME);
  if (val === "light" || val === "dark" || val === "sepia" || val === "oled") {
    return val;
  }
  return getUiThemeMode();
}

export function setReadingTheme(theme: AppReadingTheme): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(KEY_THEME, theme);
}

export function getIsGridView(): boolean {
  if (!isBrowser()) return true;
  const val = window.localStorage.getItem(KEY_IS_GRID);
  return val === null ? true : val === "true";
}

export function setIsGridView(isGrid: boolean): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(KEY_IS_GRID, String(isGrid));
}

export function getLibrarySortMode(): LibrarySortMode {
  if (!isBrowser()) return "recent_file";
  const val = window.localStorage.getItem(KEY_LIBRARY_SORT);
  if (
    val === "recent_file" ||
    val === "recent_read" ||
    val === "title_asc" ||
    val === "size_desc"
  ) {
    return val;
  }
  return "recent_file";
}

export function setLibrarySortMode(mode: LibrarySortMode): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(KEY_LIBRARY_SORT, mode);
}

export function getFavorites(): Set<string> {
  if (!isBrowser()) return new Set();
  try {
    const raw = window.localStorage.getItem(KEY_FAVORITES);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function toggleFavorite(path: string): Set<string> {
  const favs = getFavorites();
  if (favs.has(path)) {
    favs.delete(path);
  } else {
    favs.add(path);
  }
  if (isBrowser()) {
    window.localStorage.setItem(KEY_FAVORITES, JSON.stringify([...favs]));
  }
  return favs;
}

export function setFavoriteValue(path: string, isFav: boolean): void {
  const favs = getFavorites();
  if (isFav) favs.add(path);
  else favs.delete(path);
  if (isBrowser()) {
    window.localStorage.setItem(KEY_FAVORITES, JSON.stringify([...favs]));
  }
}

export function getBookProgress(path: string): BookProgress | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(
      `${KEY_PROGRESS_PREFIX}${keyHash(path)}`
    );
    if (!raw) return null;
    return JSON.parse(raw) as BookProgress;
  } catch {
    return null;
  }
}

export function saveBookProgress(
  path: string,
  page: number,
  totalPages: number
): void {
  if (!isBrowser()) return;
  const data: BookProgress = {
    page,
    totalPages,
    lastReadAt: Date.now(),
  };
  window.localStorage.setItem(
    `${KEY_PROGRESS_PREFIX}${keyHash(path)}`,
    JSON.stringify(data)
  );
}

export function getBookmarks(path: string): BookmarkItem[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(
      `${KEY_BOOKMARKS_PREFIX}${keyHash(path)}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BookmarkItem[]) : [];
  } catch {
    return [];
  }
}

export function addBookmark(
  path: string,
  page: number,
  label: string
): BookmarkItem[] {
  const list = getBookmarks(path).filter((b) => b.page !== page);
  list.push({ page, label, createdAt: Date.now() });
  list.sort((a, b) => a.page - b.page);
  if (isBrowser()) {
    window.localStorage.setItem(
      `${KEY_BOOKMARKS_PREFIX}${keyHash(path)}`,
      JSON.stringify(list)
    );
  }
  return list;
}

export function removeBookmark(path: string, page: number): BookmarkItem[] {
  const list = getBookmarks(path).filter((b) => b.page !== page);
  if (isBrowser()) {
    window.localStorage.setItem(
      `${KEY_BOOKMARKS_PREFIX}${keyHash(path)}`,
      JSON.stringify(list)
    );
  }
  return list;
}

export function getEpubNotes(path: string): EpubNoteItem[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(
      `${KEY_EPUB_NOTES_PREFIX}${keyHash(path)}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as EpubNoteItem[]) : [];
  } catch {
    return [];
  }
}

export function addEpubNote(
  path: string,
  chapterIndex: number,
  chapterTitle: string,
  text: string
): EpubNoteItem[] {
  const list = getEpubNotes(path);
  list.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    chapterIndex,
    chapterTitle,
    text: text.trim(),
    createdAt: Date.now(),
  });
  if (isBrowser()) {
    window.localStorage.setItem(
      `${KEY_EPUB_NOTES_PREFIX}${keyHash(path)}`,
      JSON.stringify(list)
    );
  }
  return list;
}

export function removeEpubNote(path: string, noteId: string): EpubNoteItem[] {
  const list = getEpubNotes(path).filter((n) => n.id !== noteId);
  if (isBrowser()) {
    window.localStorage.setItem(
      `${KEY_EPUB_NOTES_PREFIX}${keyHash(path)}`,
      JSON.stringify(list)
    );
  }
  return list;
}

export function getEpubFontSize(): number {
  if (!isBrowser()) return 18;
  const raw = window.localStorage.getItem(KEY_EPUB_FONT_SIZE);
  const parsed = raw ? Number(raw) : 18;
  return Number.isFinite(parsed) ? Math.min(32, Math.max(12, parsed)) : 18;
}

export function setEpubFontSize(size: number): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(
    KEY_EPUB_FONT_SIZE,
    String(Math.min(32, Math.max(12, size)))
  );
}

export function getEpubLineHeight(): number {
  if (!isBrowser()) return 1.75;
  const raw = window.localStorage.getItem(KEY_EPUB_LINE_HEIGHT);
  const parsed = raw ? Number(raw) : 1.75;
  return Number.isFinite(parsed) ? Math.min(2.4, Math.max(1.2, parsed)) : 1.75;
}

export function setEpubLineHeight(height: number): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(
    KEY_EPUB_LINE_HEIGHT,
    String(Math.min(2.4, Math.max(1.2, height)))
  );
}

export function getEpubFontFamily(): EpubFontFamily {
  if (!isBrowser()) return "serif";
  const raw = window.localStorage.getItem(KEY_EPUB_FONT_FAMILY);
  if (raw === "sans" || raw === "serif" || raw === "hind") return raw;
  return "serif";
}

export function setEpubFontFamily(family: EpubFontFamily): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(KEY_EPUB_FONT_FAMILY, family);
}

export function getEpubTextAlign(): EpubTextAlign {
  if (!isBrowser()) return "left";
  const raw = window.localStorage.getItem(KEY_EPUB_TEXT_ALIGN);
  return raw === "justify" ? "justify" : "left";
}

export function setEpubTextAlign(align: EpubTextAlign): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(KEY_EPUB_TEXT_ALIGN, align);
}

export function getEpubMaxWidth(): number {
  if (!isBrowser()) return 720;
  const raw = window.localStorage.getItem(KEY_EPUB_MAX_WIDTH);
  const parsed = raw ? Number(raw) : 720;
  return Number.isFinite(parsed) ? Math.min(1040, Math.max(540, parsed)) : 720;
}

export function setEpubMaxWidth(width: number): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(
    KEY_EPUB_MAX_WIDTH,
    String(Math.min(1040, Math.max(540, width)))
  );
}

export function isVolumeKeyPagingEnabled(): boolean {
  if (!isBrowser()) return false;
  return window.localStorage.getItem(KEY_VOLUME_KEY_PAGING) === "true";
}

export function setVolumeKeyPagingEnabled(enabled: boolean): void {
  if (!isBrowser()) return;
  window.localStorage.setItem(KEY_VOLUME_KEY_PAGING, String(enabled));
}

export function loadCachedLibrary(): BookModel[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(KEY_LIBRARY_CACHE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BookModel[]) : [];
  } catch {
    return [];
  }
}

export function saveCachedLibrary(books: BookModel[]): void {
  if (!isBrowser()) return;
  try {
    // Strip large coverDataUrl strings from localStorage; covers live in IndexedDB
    const lightweight = books.map((b) => ({
      ...b,
      coverDataUrl: undefined,
    }));
    window.localStorage.setItem(KEY_LIBRARY_CACHE, JSON.stringify(lightweight));
  } catch {
    // Ignore storage quota errors
  }
}

// =====================================
// Annotations Storage (per book/page)
// =====================================

export function loadAnnotations(
  bookPath: string
): Record<number, AnnotationStroke[]> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(
      `${KEY_ANNOTATIONS_PREFIX}${keyHash(bookPath)}`
    );
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, AnnotationStroke[]>;
    const result: Record<number, AnnotationStroke[]> = {};
    for (const [key, val] of Object.entries(parsed)) {
      const pageNum = Number(key);
      if (Number.isInteger(pageNum) && Array.isArray(val)) {
        result[pageNum] = val;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveAnnotations(
  bookPath: string,
  pageAnnotations: Record<number, AnnotationStroke[]>
): void {
  if (!isBrowser()) return;
  try {
    const serializable: Record<string, AnnotationStroke[]> = {};
    for (const [pageKey, strokes] of Object.entries(pageAnnotations)) {
      if (Array.isArray(strokes) && strokes.length > 0) {
        serializable[pageKey] = strokes;
      }
    }
    window.localStorage.setItem(
      `${KEY_ANNOTATIONS_PREFIX}${keyHash(bookPath)}`,
      JSON.stringify(serializable)
    );
  } catch {
    // Ignore quota errors
  }
}

export function getLibraryNoteTotals(books: BookModel[]): {
  bookmarks: number;
  annotations: number;
} {
  let bookmarks = 0;
  let annotations = 0;
  for (const b of books) {
    bookmarks += getBookmarks(b.path).length;
    if (b.format === "pdf") {
      const anns = loadAnnotations(b.path);
      annotations += Object.values(anns).reduce((s, arr) => s + arr.length, 0);
    } else {
      annotations += getEpubNotes(b.path).length;
    }
  }
  return { bookmarks, annotations };
}

// =====================================
// IndexedDB Storage for Real Book Files
// =====================================

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isBrowser() || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES);
      }
      if (!db.objectStoreNames.contains(STORE_COVERS)) {
        db.createObjectStore(STORE_COVERS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveBookBinary(
  bookPath: string,
  data: ArrayBuffer
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_FILES, "readwrite");
      tx.objectStore(STORE_FILES).put(data, bookPath);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fail gracefully if IndexedDB is blocked
  }
}

export async function loadBookBinary(
  bookPath: string
): Promise<ArrayBuffer | null> {
  try {
    const db = await openDb();
    const res = await new Promise<ArrayBuffer | null>((resolve, reject) => {
      const tx = db.transaction(STORE_FILES, "readonly");
      const req = tx.objectStore(STORE_FILES).get(bookPath);
      req.onsuccess = () => resolve((req.result as ArrayBuffer) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}

export async function deleteBookBinary(bookPath: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_FILES, STORE_COVERS], "readwrite");
      tx.objectStore(STORE_FILES).delete(bookPath);
      tx.objectStore(STORE_COVERS).delete(bookPath);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function saveCoverThumbnail(
  bookPath: string,
  dataUrl: string
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_COVERS, "readwrite");
      tx.objectStore(STORE_COVERS).put(dataUrl, bookPath);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function loadCoverThumbnail(
  bookPath: string
): Promise<string | null> {
  try {
    const db = await openDb();
    const res = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_COVERS, "readonly");
      const req = tx.objectStore(STORE_COVERS).get(bookPath);
      req.onsuccess = () => resolve((req.result as string) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}
