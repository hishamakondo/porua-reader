import type {
  EpubSearchHit,
  Point2D,
  ReadingAnalytics,
} from "./types";

const WORD_DELIMITERS = new Set([
  ".",
  ",",
  "!",
  "?",
  ";",
  ":",
  "(",
  ")",
  "[",
  "]",
  "{",
  "}",
  '"',
  "'",
  "—",
  "–",
  "/",
  "\\",
  "|",
  "।",
  "॥",
]);

export const RUST_ENGINE_LABEL = "porua_core/0.1.0 (ts-wasm-parity)";
export const CPP_ENGINE_LABEL = "porua_native_cpp/0.1.0 (ts-ink-parity)";

/**
 * Computes Bengali & multilingual word count, character count, paragraphs,
 * and estimated reading time (mirrors rust_core/src/lib.rs).
 */
export function analyzeTextStats(
  text: string,
  wordsPerMinute = 180
): ReadingAnalytics {
  const safeWpm = Math.max(60, wordsPerMinute);
  let words = 0;
  let inWord = false;
  let chars = 0;

  for (const ch of text) {
    if (ch.trim().length === 0) {
      if (inWord) {
        words++;
        inWord = false;
      }
    } else {
      chars++;
      if (WORD_DELIMITERS.has(ch)) {
        if (inWord) {
          words++;
          inWord = false;
        }
      } else {
        inWord = true;
      }
    }
  }
  if (inWord) words++;

  const paragraphs = text
    .split("\n")
    .filter((line) => line.trim().length > 0).length;
  const readingMinutes =
    words === 0 ? 0 : Math.floor((words + safeWpm - 1) / safeWpm);

  return {
    words,
    chars,
    paragraphs,
    readingMinutes,
  };
}

/**
 * Performs UTF-8 & Bangla-safe case-insensitive search across chapters and
 * extracts context snippets around the first match in each matching chapter.
 */
export function searchEpubChapters(
  chapters: Array<{ title: string; content: string }>,
  query: string,
  maxResults = 50
): EpubSearchHit[] {
  const trimmed = query.trim();
  if (!trimmed || chapters.length === 0 || maxResults <= 0) return [];

  const qLower = trimmed.toLowerCase();
  const hits: EpubSearchHit[] = [];

  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    const contentLower = ch.content.toLowerCase();
    let count = 0;
    let firstPos = -1;
    let from = 0;

    while (from < contentLower.length) {
      const idx = contentLower.indexOf(qLower, from);
      if (idx === -1) break;
      if (firstPos === -1) firstPos = idx;
      count++;
      from = idx + Math.max(1, qLower.length);
    }

    if (count > 0 && firstPos !== -1) {
      const start = Math.max(0, firstPos - 36);
      const end = Math.min(ch.content.length, firstPos + qLower.length + 44);
      const compact = ch.content
        .slice(start, end)
        .replace(/\s+/g, " ")
        .trim();
      const prefix = start > 0 ? "..." : "";
      const suffix = end < ch.content.length ? "..." : "";

      hits.push({
        chapterIndex: i,
        chapterTitle: ch.title,
        matchCount: count,
        snippet: `${prefix}${compact}${suffix}`,
      });

      if (hits.length >= maxResults) break;
    }
  }

  return hits;
}

/**
 * Deterministic 64-bit FNV-1a fingerprint as 16 lowercase hex chars.
 */
export function fnv1a64Hex(input: string): string {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(input);
  let hash = BigInt("0xcbf29ce484222325");
  const prime = BigInt("0x100000001b3");
  const mask64 = BigInt("0xffffffffffffffff");

  for (const byte of bytes) {
    hash = (hash ^ BigInt(byte)) & mask64;
    hash = (hash * prime) & mask64;
  }
  return hash.toString(16).padStart(16, "0");
}

/**
 * Formats book annotations & bookmarks into clean Markdown study notes.
 */
export function formatStudyNotesMarkdown(params: {
  title: string;
  author: string;
  bookmarks: string[];
  annotations: string[];
}): string {
  const lines: string[] = [`# ${params.title}`];
  if (params.author.trim().length > 0) {
    lines.push(`**লেখক:** ${params.author.trim()}`);
  }

  lines.push("\n## বুকমার্কসমূহ");
  if (params.bookmarks.length === 0) {
    lines.push("- কোনো বুকমার্ক সংরক্ষিত নেই");
  } else {
    for (const b of params.bookmarks) {
      if (b.trim().length > 0) lines.push(`- ${b.trim()}`);
    }
  }

  lines.push("\n## নোট ও হাইলাইট");
  if (params.annotations.length === 0) {
    lines.push("- কোনো হাইলাইট বা সাইন সংরক্ষিত নেই");
  } else {
    for (const a of params.annotations) {
      if (a.trim().length > 0) lines.push(`- ${a.trim()}`);
    }
  }

  return lines.join("\n") + "\n";
}

function perpendicularDistanceSq(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    const px = p.x - a.x;
    const py = p.y - a.y;
    return px * px + py * py;
  }
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  const ex = p.x - projX;
  const ey = p.y - projY;
  return ex * ex + ey * ey;
}

/**
 * Simplifies an ink stroke using Douglas-Peucker (mirrors native_cpp/porua_cpp_engine.cpp).
 */
export function simplifyStroke(points: Point2D[], epsilon = 1.6): Point2D[] {
  if (points.length <= 2 || epsilon <= 0) return points;

  const epsSq = epsilon * epsilon;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const range = stack.pop();
    if (!range) break;
    const [start, end] = range;
    if (end <= start + 1) continue;

    let maxDistSq = 0;
    let maxIdx = start;
    for (let i = start + 1; i < end; i++) {
      const dSq = perpendicularDistanceSq(points[i], points[start], points[end]);
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        maxIdx = i;
      }
    }

    if (maxDistSq > epsSq) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx]);
      stack.push([maxIdx, end]);
    }
  }

  const out: Point2D[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i] === 1) out.push(points[i]);
  }
  return out;
}

/**
 * Segment-accurate hit test for the annotation eraser.
 */
export function hitTestStroke(
  points: Point2D[],
  testPoint: Point2D,
  maxDistance = 20.0
): boolean {
  if (points.length === 0 || maxDistance < 0) return false;
  const maxDistSq = maxDistance * maxDistance;

  if (points.length === 1) {
    const dx = testPoint.x - points[0].x;
    const dy = testPoint.y - points[0].y;
    return dx * dx + dy * dy <= maxDistSq;
  }

  for (let i = 0; i + 1 < points.length; i++) {
    if (perpendicularDistanceSq(testPoint, points[i], points[i + 1]) <= maxDistSq) {
      return true;
    }
  }
  return false;
}

/**
 * Computes adaptive prefetch window [startPage, endPage] (1-indexed inclusive).
 */
export function computePrefetchWindow(
  currentPage: number,
  totalPages: number,
  lowMemory = false
): { startPage: number; endPage: number } {
  if (totalPages <= 0) return { startPage: 1, endPage: 1 };
  const safePage = Math.min(totalPages, Math.max(1, currentPage));
  const ahead = lowMemory ? 1 : 3;
  const behind = lowMemory ? 1 : 2;
  return {
    startPage: Math.max(1, safePage - behind),
    endPage: Math.min(totalPages, safePage + ahead),
  };
}
