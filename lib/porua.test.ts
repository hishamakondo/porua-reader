import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeTextStats,
  computePrefetchWindow,
  fnv1a64Hex,
  formatStudyNotesMarkdown,
  hitTestStroke,
  searchEpubChapters,
  simplifyStroke,
} from "./polyglot-engine";
import {
  computeLibraryCounts,
  extractFolders,
  filterAndSortBooks,
  pickContinueReadingBook,
} from "./library-logic";
import { buildSamplePdfBytes } from "./sample-library";
import type { BookModel } from "./types";

test("analyzeTextStats counts Bengali and English words with danda delimiters", () => {
  const sample =
    "বাংলা ভাষায় পড়ুয়া অ্যাপ। দ্রুত পড়ার জন্য তৈরি।\n\nSecond paragraph has five words.";
  const stats = analyzeTextStats(sample, 180);
  assert.equal(stats.paragraphs, 2);
  assert.equal(stats.words, 13);
  assert.ok(stats.chars > 50);
  assert.equal(stats.readingMinutes, 1);
});

test("analyzeTextStats handles empty input", () => {
  const stats = analyzeTextStats("   \n\n  ");
  assert.equal(stats.words, 0);
  assert.equal(stats.paragraphs, 0);
  assert.equal(stats.readingMinutes, 0);
});

test("searchEpubChapters finds UTF-8 Bengali and case-insensitive English matches", () => {
  const chapters = [
    {
      title: "প্রথম অধ্যায়",
      content: "বাংলাদেশের ইতিহাস ও ঐতিহ্য অত্যন্ত সমৃদ্ধ। পড়ুয়া অ্যাপে বই পড়া সহজ।",
    },
    {
      title: "দ্বিতীয় অধ্যায়",
      content: "এখানে কোনো মিল নেই।",
    },
    {
      title: "Third Chapter",
      content: "Reading offline books in Porua is fast, calm, and private.",
    },
  ];

  const bnHits = searchEpubChapters(chapters, "পড়ুয়া");
  assert.equal(bnHits.length, 1);
  assert.equal(bnHits[0].chapterIndex, 0);
  assert.equal(bnHits[0].matchCount, 1);
  assert.ok(bnHits[0].snippet.includes("পড়ুয়া"));

  const enHits = searchEpubChapters(chapters, "PORUA");
  assert.equal(enHits.length, 1);
  assert.equal(enHits[0].chapterIndex, 2);
});

test("fnv1a64Hex produces deterministic 16-char lowercase hex fingerprints", () => {
  const h1 = fnv1a64Hex("Design Essays/field-notes-on-typography.pdf");
  const h2 = fnv1a64Hex("Design Essays/field-notes-on-typography.pdf");
  const h3 = fnv1a64Hex("Study Guides/focus-and-deep-reading.epub");
  assert.equal(h1.length, 16);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test("formatStudyNotesMarkdown includes bookmarks and annotations", () => {
  const md = formatStudyNotesMarkdown({
    title: "Test Book",
    author: "Author Name",
    bookmarks: ["Page 2 (পৃষ্ঠা 2)"],
    annotations: ["পৃষ্ঠা 2: 1 টি হাইলাইট, 2 টি সাইন/নোট"],
  });
  assert.ok(md.includes("# Test Book"));
  assert.ok(md.includes("**লেখক:** Author Name"));
  assert.ok(md.includes("Page 2"));
  assert.ok(md.includes("1 টি হাইলাইট"));
});

test("simplifyStroke removes collinear intermediate points using Douglas-Peucker", () => {
  const pts = [
    { x: 0, y: 0 },
    { x: 10, y: 0.1 },
    { x: 20, y: -0.1 },
    { x: 30, y: 0 },
    { x: 40, y: 20 },
    { x: 50, y: 20 },
  ];
  const simplified = simplifyStroke(pts, 1.5);
  assert.equal(simplified.length, 4);
  assert.deepEqual(simplified[0], { x: 0, y: 0 });
  assert.deepEqual(simplified[simplified.length - 1], { x: 50, y: 20 });
});

test("hitTestStroke detects segment midpoints and misses distant points", () => {
  const stroke = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ];
  assert.equal(hitTestStroke(stroke, { x: 50, y: 8 }, 12), true);
  assert.equal(hitTestStroke(stroke, { x: 50, y: 25 }, 12), false);
  assert.equal(hitTestStroke([{ x: 10, y: 10 }], { x: 15, y: 10 }, 6), true);
});

test("computePrefetchWindow clamps to document bounds in normal and low-memory modes", () => {
  assert.deepEqual(computePrefetchWindow(1, 10, false), {
    startPage: 1,
    endPage: 4,
  });
  assert.deepEqual(computePrefetchWindow(5, 10, true), {
    startPage: 4,
    endPage: 6,
  });
  assert.deepEqual(computePrefetchWindow(10, 10, false), {
    startPage: 8,
    endPage: 10,
  });
});

test("library-logic filters, sorts, counts, and picks continue reading book", () => {
  const books: BookModel[] = [
    {
      id: "1",
      title: "Alpha Guide",
      author: "Alice",
      path: "Guides/alpha.pdf",
      folderName: "Guides",
      sizeBytes: 500,
      modifiedAt: 1000,
      format: "pdf",
      lastReadPage: 2,
      totalPages: 4,
      lastReadAt: 5000,
      isFavorite: true,
    },
    {
      id: "2",
      title: "বাংলা গল্প",
      author: "রহিম",
      path: "সাহিত্য/golpo.epub",
      folderName: "সাহিত্য",
      sizeBytes: 2000,
      modifiedAt: 3000,
      format: "epub",
      lastReadPage: 0,
      totalPages: 6,
      lastReadAt: null,
      isFavorite: false,
    },
    {
      id: "3",
      title: "Beta Notes",
      author: "Bob",
      path: "Guides/beta.epub",
      folderName: "Guides",
      sizeBytes: 1200,
      modifiedAt: 2000,
      format: "epub",
      lastReadPage: 1,
      totalPages: 3,
      lastReadAt: 9000,
      isFavorite: true,
    },
  ];

  assert.deepEqual(computeLibraryCounts(books), {
    all: 3,
    pdf: 1,
    epub: 2,
    recent: 2,
    fav: 2,
  });
  assert.deepEqual(extractFolders(books), ["Guides", "সাহিত্য"]);

  const favOnly = filterAndSortBooks({
    books,
    filter: "প্রিয়",
    selectedFolder: null,
    searchQuery: "",
    sortMode: "title_asc",
  });
  assert.deepEqual(
    favOnly.map((b) => b.id),
    ["1", "3"]
  );

  const byAuthor = filterAndSortBooks({
    books,
    filter: "সব",
    selectedFolder: null,
    searchQuery: "রহিম",
    sortMode: "recent_file",
  });
  assert.equal(byAuthor.length, 1);
  assert.equal(byAuthor[0].id, "2");

  const cont = pickContinueReadingBook(books);
  assert.equal(cont?.id, "3");
});

test("buildSamplePdfBytes generates a valid 4-page PDF 1.4 buffer", () => {
  const bytes = buildSamplePdfBytes();
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.startsWith("%PDF-1.4\n"));
  assert.ok(text.includes("/Count 4"));
  assert.ok(text.includes("Field Notes on Typography"));
  assert.ok(text.includes("xref"));
  assert.ok(text.trimEnd().endsWith("%%EOF"));
});

test("device-storage helpers validate book filenames, derive folder metadata, and format bytes", async () => {
  const {
    isSupportedBookFileName,
    deriveBookMetadataFromPath,
    formatStorageBytes,
  } = await import("./device-storage");

  assert.equal(isSupportedBookFileName("novel.PDF"), true);
  assert.equal(isSupportedBookFileName("story.epub"), true);
  assert.equal(isSupportedBookFileName("photo.jpg"), false);
  assert.equal(isSupportedBookFileName("notes.txt"), false);

  const meta = deriveBookMetadataFromPath("Download/বাংলা বই/আমার বই.epub", "আমার বই.epub");
  assert.equal(meta.folderName, "বাংলা বই");
  assert.equal(meta.title, "আমার বই");
  assert.equal(meta.format, "epub");
  assert.equal(meta.virtualPath, "বাংলা বই/আমার বই.epub");

  const fallbackMeta = deriveBookMetadataFromPath("guide.pdf", "guide.pdf");
  assert.equal(fallbackMeta.folderName, "ডিভাইস স্টোরেজ");
  assert.equal(fallbackMeta.format, "pdf");

  assert.equal(formatStorageBytes(0), "0 MB");
  assert.equal(formatStorageBytes(512 * 1024), "512 KB");
  assert.equal(formatStorageBytes(5.5 * 1024 * 1024), "5.5 MB");
  assert.equal(formatStorageBytes(2 * 1024 * 1024 * 1024), "2.00 GB");
});

