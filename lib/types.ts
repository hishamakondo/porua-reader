export type BookFormat = "pdf" | "epub";

export type AppReadingTheme = "light" | "dark" | "sepia" | "oled";

export type LibrarySortMode =
  | "recent_file"
  | "recent_read"
  | "title_asc"
  | "size_desc";

export type LibraryFilter = "সব" | "পিডিএফ" | "ইপাব" | "সাম্প্রতিক" | "প্রিয়";

export type ScreenOrientationMode = "autoRotate" | "portrait" | "landscape";

export enum AnnotationTool {
  pen = "pen",
  highlighter = "highlighter",
  eraser = "eraser",
}

export interface Point2D {
  x: number;
  y: number;
}

export interface AnnotationStroke {
  points: Point2D[];
  color: string; // Hex or CSS color string
  strokeWidth: number;
  isHighlighter: boolean;
}

export interface BookmarkItem {
  page: number;
  label: string;
  createdAt: number;
}

export interface BookProgress {
  page: number;
  totalPages: number;
  lastReadAt: number;
}

export type UiThemeMode = "light" | "dark";

export type EpubFontFamily = "sans" | "serif" | "hind";

export type EpubTextAlign = "left" | "justify";

export interface EpubNoteItem {
  id: string;
  chapterIndex: number;
  chapterTitle: string;
  text: string;
  createdAt: number;
}

export interface BookModel {
  id: string;
  title: string;
  author?: string;
  path: string; // Unique key (virtual folder/filename path)
  folderName: string;
  sizeBytes: number;
  modifiedAt: number; // epoch ms
  format: BookFormat;
  coverDataUrl?: string | null;
  coverUrl?: string | null;
  coverZoom?: number;
  lastReadPage: number;
  totalPages: number;
  lastReadAt?: number | null;
  isFavorite: boolean;
  isSample?: boolean;
}

export interface ReadingAnalytics {
  words: number;
  chars: number;
  paragraphs: number;
  readingMinutes: number;
}

export interface EpubSearchHit {
  chapterIndex: number;
  chapterTitle: string;
  matchCount: number;
  snippet: string;
}

export interface EpubChapter {
  id: string;
  title: string;
  content: string;
}

export interface EpubBookData {
  title: string;
  author: string;
  chapters: EpubChapter[];
  coverDataUrl?: string | null;
}

export interface ReadingEnvironment {
  platform: string;
  batteryPercent: number | null;
  deviceMemoryGb: number | null;
  wakeLockSupported: boolean;
  online: boolean;
}

export function getBookProgressRatio(book: BookModel): number {
  if (book.totalPages <= 0) return 0;
  return Math.min(1, Math.max(0, book.lastReadPage / book.totalPages));
}

export function formatBookSize(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) {
    return `${(sizeBytes / 1024).toFixed(1)} KB`;
  }
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function toBengaliDigits(value: number | string): string {
  const digits = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
  return String(value).replace(/\d/g, (d) => digits[Number(d)] ?? d);
}
