"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlignJustify,
  AlignLeft,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  MinusCircle,
  NotebookPen,
  Palette,
  PlusCircle,
  Search,
  Share2,
  SunMedium,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { setKeepScreenOn, shareStudyNotes } from "@/lib/display-utils";
import { parseEpubBuffer } from "@/lib/epub-parser";
import {
  analyzeTextStats,
  formatStudyNotesMarkdown,
  searchEpubChapters,
} from "@/lib/polyglot-engine";
import {
  addBookmark,
  addEpubNote,
  getBookProgress,
  getBookmarks,
  getEpubFontFamily,
  getEpubFontSize,
  getEpubLineHeight,
  getEpubMaxWidth,
  getEpubNotes,
  getEpubTextAlign,
  getReadingTheme,
  isVolumeKeyPagingEnabled,
  loadBookBinary,
  removeBookmark,
  removeEpubNote,
  saveBookProgress,
  setEpubFontFamily,
  setEpubFontSize,
  setEpubLineHeight,
  setEpubMaxWidth,
  setEpubTextAlign,
  setReadingTheme,
  setVolumeKeyPagingEnabled,
} from "@/lib/storage";
import { THEME_OPTIONS, getReadingThemePalette } from "@/lib/theme-utils";
import {
  toBengaliDigits,
  type AppReadingTheme,
  type BookModel,
  type BookmarkItem,
  type EpubBookData,
  type EpubFontFamily,
  type EpubNoteItem,
  type EpubSearchHit,
  type EpubTextAlign,
  type ReadingAnalytics,
} from "@/lib/types";
import DisplaySettingsModal from "./DisplaySettingsModal";

const EMERALD = "#10B981";

const WIDTH_PRESETS = [
  { label: "সংকীর্ণ", value: 600 },
  { label: "স্বাভাবিক", value: 720 },
  { label: "চওড়া", value: 920 },
];

const LINE_HEIGHT_PRESETS = [1.4, 1.75, 2.0, 2.3];

type DrawerTab = "toc" | "bookmarks" | "notes";

function downloadMarkdownFile(filename: string, content: string): void {
  const safeName = filename.replace(/[\\/:*?"<>|]+/g, "_").trim() || "notes";
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeName}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface EpubReaderScreenProps {
  book: BookModel;
  onBack: () => void;
}

export default function EpubReaderScreen({
  book,
  onBack,
}: EpubReaderScreenProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [epubData, setEpubData] = useState<EpubBookData | null>(null);

  const [currentChapterIndex, setCurrentChapterIndex] = useState(0);
  const [fontSize, setFontSizeState] = useState(18);
  const [lineHeight, setLineHeightState] = useState(1.75);
  const [fontFamily, setFontFamilyState] = useState<EpubFontFamily>("serif");
  const [textAlign, setTextAlignState] = useState<EpubTextAlign>("left");
  const [maxWidth, setMaxWidthState] = useState(720);
  const [currentTheme, setCurrentTheme] = useState<AppReadingTheme>("light");
  const [showControls, setShowControls] = useState(true);

  // Display settings
  const [brightness, setBrightness] = useState(-1);
  const [screenDimLevel, setScreenDimLevel] = useState(0);
  const [keepScreenOnState, setKeepScreenOnState] = useState(true);
  const [volumeKeyPaging, setVolumeKeyPaging] = useState(false);

  // Bookmarks, Notes, Search & Analytics
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [notes, setNotes] = useState<EpubNoteItem[]>([]);
  const [newNoteText, setNewNoteText] = useState("");
  const [chapterStats, setChapterStats] = useState<ReadingAnalytics | null>(
    null
  );
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<EpubSearchHit[]>([]);

  // Overlays
  const [showDrawer, setShowDrawer] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("toc");
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const [showTypography, setShowTypography] = useState(false);
  const [showDisplayModal, setShowDisplayModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const palette = getReadingThemePalette(currentTheme);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 1800);
  }, []);

  // Initial load
  useEffect(() => {
    let active = true;
    const init = async () => {
      const theme = getReadingTheme();
      const savedProg = getBookProgress(book.path);
      const savedFont = getEpubFontSize();
      const savedLine = getEpubLineHeight();
      const savedFamily = getEpubFontFamily();
      const savedAlign = getEpubTextAlign();
      const savedWidth = getEpubMaxWidth();
      const savedBookmarks = getBookmarks(book.path);
      const savedNotes = getEpubNotes(book.path);
      const savedKeyPaging = isVolumeKeyPagingEnabled();

      setCurrentTheme(theme);
      setFontSizeState(savedFont);
      setLineHeightState(savedLine);
      setFontFamilyState(savedFamily);
      setTextAlignState(savedAlign);
      setMaxWidthState(savedWidth);
      setBookmarks(savedBookmarks);
      setNotes(savedNotes);
      setVolumeKeyPaging(savedKeyPaging);
      void setKeepScreenOn(true);

      try {
        const buffer = await loadBookBinary(book.path);
        if (!buffer) {
          throw new Error(
            "বইয়ের ফাইলটি ব্রাউজার স্টোরেজে পাওয়া যায়নি। পুনরায় যুক্ত করুন।"
          );
        }
        const parsed = await parseEpubBuffer(buffer, book.title);
        if (!active) return;

        if (parsed.chapters.length === 0) {
          throw new Error("বইটিতে কোনো অধ্যায় খুঁজে পাওয়া যায়নি।");
        }

        let initialIdx = 0;
        if (
          savedProg &&
          savedProg.page >= 0 &&
          savedProg.page < parsed.chapters.length
        ) {
          initialIdx = savedProg.page;
        }

        setEpubData(parsed);
        setCurrentChapterIndex(initialIdx);
        setChapterStats(analyzeTextStats(parsed.chapters[initialIdx].content));
        setIsLoading(false);
      } catch (err) {
        if (!active) return;
        setErrorMessage(
          `ইপাব ফাইলটি পড়তে ত্রুটি হয়েছে: ${err instanceof Error ? err.message : String(err)}`
        );
        setIsLoading(false);
      }
    };

    void init();
    return () => {
      active = false;
      void setKeepScreenOn(false);
    };
  }, [book.path, book.title]);

  const goToChapter = useCallback(
    (index: number) => {
      if (!epubData || index < 0 || index >= epubData.chapters.length) return;
      setCurrentChapterIndex(index);
      setChapterStats(analyzeTextStats(epubData.chapters[index].content));
      saveBookProgress(book.path, index, epubData.chapters.length);
      scrollRef.current?.scrollTo({ top: 0, behavior: "instant" });
    },
    [book.path, epubData]
  );

  // Escape key handler for overlays
  useEffect(() => {
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showThemeMenu) setShowThemeMenu(false);
      else if (showTypography) setShowTypography(false);
      else if (showDisplayModal) setShowDisplayModal(false);
      else if (showDrawer) setShowDrawer(false);
      else if (isSearchActive) {
        setIsSearchActive(false);
        setSearchQuery("");
        setSearchHits([]);
      }
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [
    isSearchActive,
    showDisplayModal,
    showDrawer,
    showThemeMenu,
    showTypography,
  ]);

  // Keyboard / arrow paging
  useEffect(() => {
    if (!volumeKeyPaging || isSearchActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA")
      ) {
        return;
      }
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        goToChapter(currentChapterIndex + 1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        goToChapter(currentChapterIndex - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentChapterIndex, goToChapter, isSearchActive, volumeKeyPaging]);

  // Close theme dropdown on outside click
  useEffect(() => {
    const close = () => setShowThemeMenu(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  const handleToggleBookmark = () => {
    if (!epubData) return;
    const chapterNum = currentChapterIndex + 1;
    const exists = bookmarks.some((b) => b.page === chapterNum);
    if (exists) {
      setBookmarks(removeBookmark(book.path, chapterNum));
      showToast(`অধ্যায় ${toBengaliDigits(chapterNum)} বুকমার্ক সরানো হয়েছে`);
    } else {
      const title = epubData.chapters[currentChapterIndex].title;
      setBookmarks(addBookmark(book.path, chapterNum, title));
      showToast(`অধ্যায় ${toBengaliDigits(chapterNum)} বুকমার্কে যুক্ত হয়েছে`);
    }
  };

  const handleRemoveBookmark = (chapterNum: number) => {
    setBookmarks(removeBookmark(book.path, chapterNum));
    showToast(`অধ্যায় ${toBengaliDigits(chapterNum)} বুকমার্ক সরানো হয়েছে`);
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!epubData || !newNoteText.trim()) return;
    const chapterTitle = epubData.chapters[currentChapterIndex].title;
    const updated = addEpubNote(
      book.path,
      currentChapterIndex,
      chapterTitle,
      newNoteText
    );
    setNotes(updated);
    setNewNoteText("");
    showToast("নোট সংরক্ষিত হয়েছে");
  };

  const handleDeleteNote = (noteId: string) => {
    setNotes(removeEpubNote(book.path, noteId));
    showToast("নোট মুছে ফেলা হয়েছে");
  };

  const buildMarkdownNotes = (): string => {
    const bookmarkLines = bookmarks.map(
      (b) => `${b.label || `অধ্যায় ${b.page}`} (অধ্যায় ${b.page})`
    );
    const noteLines = notes.map((n) => `[${n.chapterTitle}] ${n.text}`);
    return formatStudyNotesMarkdown({
      title: epubData?.title || book.title,
      author: epubData?.author || book.author || "",
      bookmarks: bookmarkLines,
      annotations: noteLines,
    });
  };

  const handleShareNotes = async () => {
    const markdown = buildMarkdownNotes();
    const status = await shareStudyNotes(
      `${epubData?.title || book.title} - নোট`,
      markdown
    );
    showToast(
      status === "shared"
        ? "Markdown নোট শেয়ার করা হয়েছে"
        : status === "copied"
          ? "Markdown নোট ক্লিপবোর্ডে কপি হয়েছে"
          : "কপি করা যায়নি, ডাউনলোড বাটন ব্যবহার করুন"
    );
  };

  const handleDownloadNotes = () => {
    const markdown = buildMarkdownNotes();
    downloadMarkdownFile(`${book.title}-notes`, markdown);
    showToast("Markdown নোট ফাইল ডাউনলোড হয়েছে");
  };

  const handleSearchChange = (q: string) => {
    setSearchQuery(q);
    if (!epubData || !q.trim()) {
      setSearchHits([]);
      return;
    }
    setSearchHits(searchEpubChapters(epubData.chapters, q));
  };

  const handleSelectTheme = (theme: AppReadingTheme) => {
    setCurrentTheme(theme);
    setReadingTheme(theme);
    setShowThemeMenu(false);
  };

  const openDrawer = (tab: DrawerTab) => {
    setDrawerTab(tab);
    setShowDrawer(true);
  };

  const isBookmarked = bookmarks.some(
    (b) => b.page === currentChapterIndex + 1
  );

  if (isLoading) {
    return (
      <div
        className="flex min-h-screen flex-col items-center justify-center gap-4"
        style={{ backgroundColor: palette.bg, color: palette.text }}
      >
        <span className="h-9 w-9 animate-spin rounded-full border-3 border-[#10B981] border-t-transparent" />
        <p className="text-sm font-semibold">বইয়ের অধ্যায়গুলো সাজানো হচ্ছে...</p>
      </div>
    );
  }

  if (errorMessage || !epubData || epubData.chapters.length === 0) {
    return (
      <div
        className="flex min-h-screen flex-col"
        style={{ backgroundColor: palette.bg, color: palette.text }}
      >
        <header
          className="flex items-center gap-3 border-b px-3 py-3"
          style={{
            backgroundColor: palette.toolbarBg,
            color: palette.toolbarText,
            borderColor: palette.toolbarBorder,
          }}
        >
          <button
            type="button"
            onClick={onBack}
            className="rounded-full p-2 hover:bg-black/10"
            aria-label="ফিরে যান"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="truncate text-base font-bold">{book.title}</h1>
        </header>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          <AlertCircle className="h-12 w-12 text-red-500" />
          <p className="max-w-md text-sm">
            {errorMessage ?? "বইটিতে কোনো অধ্যায় খুঁজে পাওয়া যায়নি।"}
          </p>
          <button
            type="button"
            onClick={onBack}
            className="rounded-xl bg-[#10B981] px-5 py-2 text-sm font-semibold text-white"
          >
            ফিরে যান
          </button>
        </div>
      </div>
    );
  }

  const currentChapter = epubData.chapters[currentChapterIndex];
  const totalChapters = epubData.chapters.length;
  const progressPercent = Math.round(
    ((currentChapterIndex + 1) / totalChapters) * 100
  );
  const paragraphs = currentChapter.content.split(/\n\n+/);
  const fontClass =
    fontFamily === "serif"
      ? "font-reader-serif"
      : fontFamily === "hind"
        ? "font-reader-hind"
        : "font-reader-sans";

  return (
    <div
      data-testid="epub-reader"
      data-chapter={currentChapterIndex + 1}
      data-total-chapters={totalChapters}
      data-theme={currentTheme}
      data-font-family={fontFamily}
      className="relative flex h-screen flex-col overflow-hidden"
      style={{
        backgroundColor: palette.bg,
        color: palette.text,
        filter: brightness > 0 ? `brightness(${brightness})` : undefined,
      }}
    >
      {/* Scrollable Chapter Content */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-5 pb-28 pt-24 sm:px-8"
        onClick={() => {
          if (!isSearchActive) setShowControls((v) => !v);
        }}
      >
        <article
          className={`mx-auto ${fontClass}`}
          style={{ maxWidth: `${maxWidth}px` }}
        >
          <p
            className="text-xs font-semibold uppercase tracking-[0.12em]"
            style={{ color: EMERALD }}
          >
            অধ্যায় {toBengaliDigits(currentChapterIndex + 1)} /{" "}
            {toBengaliDigits(totalChapters)}
          </p>
          <h1
            className="mt-1.5 font-bold leading-snug"
            style={{ fontSize: `${fontSize + 8}px` }}
          >
            {currentChapter.title}
          </h1>
          <div className="mt-3 h-0.5 w-14 bg-[#10B981]" />
          {chapterStats && (
            <p
              className="mt-2.5 text-xs font-medium tabular-nums"
              style={{ color: palette.textMuted }}
            >
              ~{toBengaliDigits(chapterStats.readingMinutes)} মিনিট পড়া •{" "}
              {toBengaliDigits(chapterStats.words)} শব্দ
            </p>
          )}

          <div
            className={`mt-7 select-text space-y-5 tracking-[0.012em] ${
              textAlign === "justify" ? "text-justify" : "text-left"
            }`}
            style={{
              fontSize: `${fontSize}px`,
              lineHeight,
            }}
            onClick={(e) => {
              if (window.getSelection()?.toString()) e.stopPropagation();
            }}
          >
            {paragraphs.map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>

          {/* Bottom inline chapter navigation */}
          <div
            className="mt-14 flex items-center justify-between border-t pt-6"
            style={{ borderColor: palette.toolbarBorder }}
          >
            {currentChapterIndex > 0 ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goToChapter(currentChapterIndex - 1);
                }}
                className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm transition hover:opacity-90"
                style={{
                  backgroundColor: palette.toolbarBg,
                  color: palette.toolbarText,
                  border: `1px solid ${palette.toolbarBorder}`,
                }}
              >
                <ArrowLeft className="h-4 w-4" />
                <span>পূর্ববর্তী অধ্যায়</span>
              </button>
            ) : (
              <span />
            )}

            {currentChapterIndex < totalChapters - 1 ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goToChapter(currentChapterIndex + 1);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#059669]"
              >
                <span>পরবর্তী অধ্যায়</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <span
                className="text-sm font-bold"
                style={{ color: EMERALD }}
              >
                বইটি সমাপ্ত
              </span>
            )}
          </div>
        </article>
      </div>

      {/* Night Dimmer Overlay */}
      {screenDimLevel > 0 && (
        <div
          className="pointer-events-none fixed inset-0 z-20 bg-black"
          style={{ opacity: screenDimLevel }}
        />
      )}

      {/* Top Toolbar */}
      {showControls && !isSearchActive && (
        <header
          className="fixed left-0 right-0 top-0 z-30 flex items-center gap-1 border-b px-2 py-1.5 shadow-sm backdrop-blur-md"
          style={{
            backgroundColor: palette.toolbarBg,
            color: palette.toolbarText,
            borderColor: palette.toolbarBorder,
          }}
        >
          <button
            type="button"
            onClick={onBack}
            aria-label="ফিরে যান"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-black/10"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => openDrawer("toc")}
            title="সূচিপত্র ও নোট"
            aria-label="সূচিপত্র"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-black/10"
          >
            <BookOpen className="h-5 w-5" />
          </button>

          <div className="min-w-0 flex-1 px-1">
            <h2 className="truncate text-sm font-bold leading-tight">
              {epubData.title}
            </h2>
            <p className="truncate text-[11px] opacity-70">{epubData.author}</p>
          </div>

          <button
            type="button"
            onClick={() => openDrawer("notes")}
            title="নোট ও বুকমার্ক"
            aria-label="নোট ও বুকমার্ক"
            className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-black/10"
          >
            <NotebookPen className="h-5 w-5" />
            {notes.length > 0 && (
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#10B981]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsSearchActive(true)}
            title="বইয়ের ভেতর খুঁজুন"
            aria-label="বইয়ের ভেতর খুঁজুন"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-black/10"
          >
            <Search className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={handleToggleBookmark}
            title="অধ্যায় বুকমার্ক"
            aria-label="অধ্যায় বুকমার্ক"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-black/10"
          >
            <Bookmark
              className="h-5 w-5"
              style={{
                color: isBookmarked ? "#F59E0B" : undefined,
                fill: isBookmarked ? "#F59E0B" : "none",
              }}
            />
          </button>

          <button
            type="button"
            onClick={() => setShowDisplayModal(true)}
            title="ব্রাইটনেস ডিমার"
            aria-label="ব্রাইটনেস ডিমার"
            className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-black/10 sm:flex"
          >
            <SunMedium
              className="h-5 w-5"
              style={{
                color:
                  screenDimLevel > 0 || brightness > 0 ? "#F59E0B" : undefined,
              }}
            />
          </button>

          <button
            type="button"
            onClick={() => setShowTypography(true)}
            title="ফন্ট ও পঠন সেটিংস"
            aria-label="ফন্ট ও পঠন সেটিংস"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-black/10"
          >
            <Type className="h-5 w-5" />
          </button>

          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setShowThemeMenu((v) => !v)}
              title="থিম পরিবর্তন"
              aria-label="থিম পরিবর্তন"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-black/10"
            >
              <Palette className="h-5 w-5" />
            </button>
            {showThemeMenu && (
              <div
                className="absolute right-0 top-11 z-40 w-48 overflow-hidden rounded-xl border py-1 shadow-xl"
                style={{
                  backgroundColor: palette.toolbarBg,
                  color: palette.toolbarText,
                  borderColor: palette.toolbarBorder,
                }}
              >
                {THEME_OPTIONS.map((t) => {
                  const selected = currentTheme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleSelectTheme(t.id)}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs transition hover:bg-black/10"
                      style={{
                        color: selected ? EMERALD : undefined,
                        fontWeight: selected ? 700 : 500,
                      }}
                    >
                      {t.shortLabel}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </header>
      )}

      {/* Search Overlay */}
      {isSearchActive && (
        <div
          className="fixed left-0 right-0 top-0 z-40 border-b shadow-lg"
          style={{
            backgroundColor: palette.toolbarBg,
            color: palette.toolbarText,
            borderColor: palette.toolbarBorder,
          }}
        >
          <div className="flex items-center gap-2 px-3 py-2">
            <button
              type="button"
              onClick={() => {
                setIsSearchActive(false);
                setSearchQuery("");
                setSearchHits([]);
              }}
              aria-label="সার্চ বন্ধ করুন"
              className="rounded-full p-2 hover:bg-black/10"
            >
              <X className="h-5 w-5" />
            </button>
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="পুরো বইয়ে যেকোনো শব্দ খুঁজুন..."
              className="flex-1 bg-transparent text-sm outline-none placeholder:opacity-50"
            />
            {searchQuery.trim() && (
              <span className="shrink-0 text-xs font-bold text-[#10B981]">
                {toBengaliDigits(searchHits.length)} অধ্যায়
              </span>
            )}
          </div>

          {searchQuery.trim() && (
            <div
              className="max-h-64 overflow-y-auto border-t"
              style={{ borderColor: palette.toolbarBorder }}
            >
              {searchHits.length === 0 ? (
                <p className="p-4 text-xs opacity-70">
                  কোনো অধ্যায়ে &quot;{searchQuery.trim()}&quot; পাওয়া যায়নি
                </p>
              ) : (
                searchHits.map((hit) => (
                  <button
                    key={hit.chapterIndex}
                    type="button"
                    onClick={() => {
                      setIsSearchActive(false);
                      goToChapter(hit.chapterIndex);
                    }}
                    className="block w-full border-b px-4 py-2.5 text-left transition last:border-b-0 hover:bg-black/5"
                    style={{ borderColor: palette.toolbarBorder }}
                  >
                    <p className="text-[13px] font-bold">
                      {hit.chapterTitle} ({toBengaliDigits(hit.matchCount)} বার)
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] opacity-70">
                      {hit.snippet}
                    </p>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Bottom Controls Bar with Progress Line & Quick Jump Slider */}
      {showControls && (
        <footer
          className="fixed bottom-0 left-0 right-0 z-30 border-t shadow-[0_-2px_10px_rgba(0,0,0,0.08)]"
          style={{
            backgroundColor: palette.toolbarBg,
            color: palette.toolbarText,
            borderColor: palette.toolbarBorder,
          }}
        >
          {/* Thin top progress indicator */}
          <div className="h-[3px] w-full bg-black/10">
            <div
              className="h-full bg-[#10B981] transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-2">
            <button
              type="button"
              disabled={currentChapterIndex === 0}
              onClick={() => goToChapter(currentChapterIndex - 1)}
              aria-label="পূর্ববর্তী অধ্যায়"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition hover:bg-black/10 disabled:opacity-30"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            <input
              type="range"
              aria-label="অধ্যায় পরিবর্তন স্লাইডার"
              min={0}
              max={Math.max(0, totalChapters - 1)}
              value={currentChapterIndex}
              onChange={(e) => goToChapter(Number(e.target.value))}
              className="flex-1 accent-[#10B981]"
            />

            <span className="shrink-0 text-xs font-bold tabular-nums">
              {toBengaliDigits(currentChapterIndex + 1)}/
              {toBengaliDigits(totalChapters)} ({toBengaliDigits(progressPercent)}
              %)
            </span>

            <button
              type="button"
              disabled={currentChapterIndex >= totalChapters - 1}
              onClick={() => goToChapter(currentChapterIndex + 1)}
              aria-label="পরবর্তী অধ্যায়"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition hover:bg-black/10 disabled:opacity-30"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </footer>
      )}

      {/* Tabbed Side Drawer: TOC / Bookmarks / Notes */}
      {showDrawer && (
        <div
          className="fixed inset-0 z-50 flex bg-black/50 backdrop-blur-[1px]"
          onClick={() => setShowDrawer(false)}
        >
          <aside
            className="flex h-full w-96 max-w-[90vw] flex-col shadow-2xl"
            style={{
              backgroundColor: palette.toolbarBg,
              color: palette.toolbarText,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between border-b px-4 py-3.5"
              style={{ borderColor: palette.toolbarBorder }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="h-5 w-5 shrink-0 text-[#10B981]" />
                <h2 className="truncate text-base font-bold">
                  {drawerTab === "toc"
                    ? "সূচিপত্র"
                    : drawerTab === "bookmarks"
                      ? "বুকমার্কসমূহ"
                      : "ব্যক্তিগত নোট"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowDrawer(false)}
                aria-label="ড্রয়ার বন্ধ করুন"
                className="rounded-full p-1.5 hover:bg-black/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Tabs */}
            <div
              className="grid grid-cols-3 border-b text-xs font-semibold"
              style={{ borderColor: palette.toolbarBorder }}
            >
              {(
                [
                  { id: "toc", label: `সূচিপত্র (${toBengaliDigits(totalChapters)})` },
                  { id: "bookmarks", label: `বুকমার্ক (${toBengaliDigits(bookmarks.length)})` },
                  { id: "notes", label: `নোট (${toBengaliDigits(notes.length)})` },
                ] as const
              ).map((tab) => {
                const active = drawerTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDrawerTab(tab.id)}
                    className={`border-b-2 py-2.5 text-center transition ${
                      active
                        ? "border-[#10B981] text-[#10B981]"
                        : "border-transparent opacity-70 hover:opacity-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Tab Content */}
            {drawerTab === "toc" && (
              <div className="flex-1 overflow-y-auto">
                {epubData.chapters.map((ch, idx) => {
                  const selected = idx === currentChapterIndex;
                  const chBookmarked = bookmarks.some((b) => b.page === idx + 1);
                  const chNoteCount = notes.filter(
                    (n) => n.chapterIndex === idx
                  ).length;
                  return (
                    <button
                      key={`${ch.id}-${idx}`}
                      type="button"
                      onClick={() => {
                        setShowDrawer(false);
                        goToChapter(idx);
                      }}
                      className="flex w-full items-center justify-between gap-2 border-b px-4 py-3 text-left text-sm transition hover:bg-black/5"
                      style={{
                        borderColor: palette.toolbarBorder,
                        backgroundColor: selected
                          ? "rgba(16, 185, 129, 0.12)"
                          : undefined,
                        color: selected ? EMERALD : undefined,
                        fontWeight: selected ? 700 : 400,
                      }}
                    >
                      <span className="line-clamp-2">
                        {toBengaliDigits(idx + 1)}. {ch.title}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {chNoteCount > 0 && (
                          <span className="rounded bg-[#10B981]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#10B981]">
                            {toBengaliDigits(chNoteCount)}
                          </span>
                        )}
                        {chBookmarked && (
                          <Bookmark className="h-4 w-4 fill-[#F59E0B] text-[#F59E0B]" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {drawerTab === "bookmarks" && (
              <div className="flex-1 overflow-y-auto">
                {bookmarks.length === 0 ? (
                  <div className="flex flex-col items-center px-6 py-12 text-center opacity-70">
                    <Bookmark className="mb-2 h-9 w-9" />
                    <p className="text-sm font-semibold">কোনো বুকমার্ক নেই</p>
                    <p className="mt-1 text-xs">
                      উপরের বুকমার্ক আইকনে ট্যাপ করে প্রিয় অধ্যায় সংরক্ষণ করুন।
                    </p>
                  </div>
                ) : (
                  bookmarks.map((bm) => (
                    <div
                      key={bm.page}
                      className="flex items-center justify-between gap-2 border-b px-4 py-3"
                      style={{ borderColor: palette.toolbarBorder }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setShowDrawer(false);
                          goToChapter(Math.max(0, bm.page - 1));
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-sm font-semibold">
                          {bm.label || `অধ্যায় ${bm.page}`}
                        </p>
                        <p className="text-xs opacity-65">
                          অধ্যায় {toBengaliDigits(bm.page)}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveBookmark(bm.page)}
                        aria-label={`বুকমার্ক সরান: অধ্যায় ${bm.page}`}
                        className="rounded-full p-1.5 text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {drawerTab === "notes" && (
              <div className="flex flex-1 flex-col overflow-hidden">
                {/* Add note form */}
                <form
                  onSubmit={handleAddNote}
                  className="border-b p-4"
                  style={{ borderColor: palette.toolbarBorder }}
                >
                  <p className="mb-1.5 text-xs font-semibold opacity-75">
                    বর্তমান অধ্যায়: {currentChapter.title}
                  </p>
                  <textarea
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    placeholder="এই অধ্যায় সম্পর্কে আপনার নোট বা উদ্ধৃতি লিখুন..."
                    rows={3}
                    className="w-full resize-none rounded-xl border bg-transparent p-2.5 text-sm outline-none focus:border-[#10B981]"
                    style={{ borderColor: palette.toolbarBorder }}
                  />
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <button
                      type="submit"
                      disabled={!newNoteText.trim()}
                      className="rounded-xl bg-[#10B981] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#059669] disabled:opacity-40"
                    >
                      নোট সংরক্ষণ করুন
                    </button>
                    {(notes.length > 0 || bookmarks.length > 0) && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleShareNotes()}
                          title="নোট কপি / শেয়ার"
                          aria-label="নোট কপি / শেয়ার"
                          className="rounded-lg p-2 hover:bg-black/10"
                        >
                          <Share2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadNotes}
                          title="Markdown ডাউনলোড"
                          aria-label="Markdown ডাউনলোড"
                          className="rounded-lg p-2 hover:bg-black/10"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </form>

                {/* Notes list */}
                <div className="flex-1 overflow-y-auto">
                  {notes.length === 0 ? (
                    <div className="flex flex-col items-center px-6 py-10 text-center opacity-70">
                      <NotebookPen className="mb-2 h-9 w-9" />
                      <p className="text-sm font-semibold">এখনো কোনো নোট নেই</p>
                      <p className="mt-1 text-xs">
                        উপরের বক্সে লিখে আপনার পাঠ্য নোট সংরক্ষণ করুন।
                      </p>
                    </div>
                  ) : (
                    notes.map((note) => (
                      <div
                        key={note.id}
                        className="border-b px-4 py-3"
                        style={{ borderColor: palette.toolbarBorder }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setShowDrawer(false);
                              goToChapter(note.chapterIndex);
                            }}
                            className="truncate text-xs font-bold text-[#10B981] hover:underline"
                          >
                            {note.chapterTitle}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteNote(note.id)}
                            aria-label="নোট মুছে ফেলুন"
                            className="rounded-full p-1 text-red-500 hover:bg-red-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed">
                          {note.text}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Typography Settings Sheet */}
      {showTypography && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          onClick={() => setShowTypography(false)}
        >
          <div
            className="w-full max-w-md rounded-t-2xl bg-white p-5 text-[#0F172A] shadow-2xl dark:bg-[#1E293B] dark:text-white sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold">ফন্ট ও পঠন সেটিংস</h2>
              <button
                type="button"
                onClick={() => setShowTypography(false)}
                aria-label="বন্ধ করুন"
                className="rounded-full p-1 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Font Family */}
            <div className="mb-4">
              <p className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                বাংলা ও ইংরেজি ফন্ট
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "serif", label: "বইয়ের হরফ", sample: "অ আ", cls: "font-reader-serif" },
                    { id: "hind", label: "মনোরম", sample: "অ আ", cls: "font-reader-hind" },
                    { id: "sans", label: "আধুনিক", sample: "অ আ", cls: "font-reader-sans" },
                  ] as const
                ).map((opt) => {
                  const selected = fontFamily === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setFontFamilyState(opt.id);
                        setEpubFontFamily(opt.id);
                      }}
                      className={`flex flex-col items-center rounded-xl border px-2 py-2 transition ${opt.cls} ${
                        selected
                          ? "border-[#10B981] bg-[#10B981]/10 text-[#059669] dark:text-[#34D399]"
                          : "border-slate-200 hover:bg-slate-50 dark:border-white/15 dark:hover:bg-white/5"
                      }`}
                    >
                      <span className="text-lg font-bold leading-tight">
                        {opt.sample}
                      </span>
                      <span className="mt-0.5 whitespace-nowrap text-xs font-medium">
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Reading Theme Swatches */}
            <div className="mb-4">
              <p className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                পঠন থিম
              </p>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { id: "light", label: "লাইট", bg: "#FFFFFF", fg: "#0F172A" },
                    { id: "sepia", label: "সেপিয়া", bg: "#FBF0D9", fg: "#433422" },
                    { id: "dark", label: "ডার্ক", bg: "#1E293B", fg: "#F8FAFC" },
                    { id: "oled", label: "OLED", bg: "#000000", fg: "#E2E8F0" },
                  ] as const
                ).map((t) => {
                  const selected = currentTheme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleSelectTheme(t.id)}
                      className={`rounded-xl border py-2 text-xs font-semibold transition ${
                        selected
                          ? "ring-2 ring-[#10B981] border-[#10B981]"
                          : "border-slate-200 dark:border-white/15"
                      }`}
                      style={{ backgroundColor: t.bg, color: t.fg }}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Font Size */}
            <div className="mb-4">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  ফন্ট সাইজ
                </span>
                <span className="text-xs font-bold tabular-nums">
                  {toBengaliDigits(fontSize)} pt
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={fontSize <= 12}
                  onClick={() => {
                    const next = Math.max(12, fontSize - 1);
                    setFontSizeState(next);
                    setEpubFontSize(next);
                  }}
                  aria-label="ফন্ট ছোট করুন"
                  className="rounded-full p-0.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  <MinusCircle className="h-5 w-5" />
                </button>
                <input
                  type="range"
                  aria-label="ফন্ট সাইজ স্লাইডার"
                  min={12}
                  max={32}
                  value={fontSize}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setFontSizeState(next);
                    setEpubFontSize(next);
                  }}
                  className="flex-1 accent-[#10B981]"
                />
                <button
                  type="button"
                  disabled={fontSize >= 32}
                  onClick={() => {
                    const next = Math.min(32, fontSize + 1);
                    setFontSizeState(next);
                    setEpubFontSize(next);
                  }}
                  aria-label="ফন্ট বড় করুন"
                  className="rounded-full p-0.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  <PlusCircle className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Line Spacing */}
            <div className="mb-4">
              <p className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                লাইন স্পেসিং
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {LINE_HEIGHT_PRESETS.map((lh) => {
                  const selected = Math.abs(lineHeight - lh) < 0.08;
                  return (
                    <button
                      key={lh}
                      type="button"
                      onClick={() => {
                        setLineHeightState(lh);
                        setEpubLineHeight(lh);
                      }}
                      className={`rounded-lg border py-1.5 text-xs font-bold tabular-nums transition ${
                        selected
                          ? "border-[#10B981] bg-[#10B981]/10 text-[#059669] dark:text-[#34D399]"
                          : "border-slate-200 hover:bg-slate-50 dark:border-white/15 dark:hover:bg-white/5"
                      }`}
                    >
                      {lh}x
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Alignment */}
            <div className="mb-4">
              <p className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                বিন্যাস
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-label="বাম দিকে বিন্যাস"
                  onClick={() => {
                    setTextAlignState("left");
                    setEpubTextAlign("left");
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold transition ${
                    textAlign === "left"
                      ? "border-[#10B981] bg-[#10B981]/10 text-[#059669] dark:text-[#34D399]"
                      : "border-slate-200 hover:bg-slate-50 dark:border-white/15 dark:hover:bg-white/5"
                  }`}
                >
                  <AlignLeft className="h-4 w-4" />
                  <span>বাম দিক</span>
                </button>
                <button
                  type="button"
                  aria-label="সমান বিন্যাস"
                  onClick={() => {
                    setTextAlignState("justify");
                    setEpubTextAlign("justify");
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold transition ${
                    textAlign === "justify"
                      ? "border-[#10B981] bg-[#10B981]/10 text-[#059669] dark:text-[#34D399]"
                      : "border-slate-200 hover:bg-slate-50 dark:border-white/15 dark:hover:bg-white/5"
                  }`}
                >
                  <AlignJustify className="h-4 w-4" />
                  <span>সমান</span>
                </button>
              </div>
            </div>

            {/* Page Width */}
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                পৃষ্ঠার প্রস্থ
              </p>
              <div className="grid grid-cols-3 gap-2">
                {WIDTH_PRESETS.map((preset) => {
                  const selected = maxWidth === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => {
                        setMaxWidthState(preset.value);
                        setEpubMaxWidth(preset.value);
                      }}
                      className={`whitespace-nowrap rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                        selected
                          ? "border-[#10B981] bg-[#10B981]/10 text-[#059669] dark:text-[#34D399]"
                          : "border-slate-200 hover:bg-slate-50 dark:border-white/15 dark:hover:bg-white/5"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Display Settings Modal */}
      <DisplaySettingsModal
        open={showDisplayModal}
        accentColor={EMERALD}
        brightness={brightness}
        screenDimLevel={screenDimLevel}
        keepScreenOn={keepScreenOnState}
        volumeKeyPaging={volumeKeyPaging}
        onClose={() => setShowDisplayModal(false)}
        onChangeBrightness={(v) => setBrightness(v)}
        onChangeDimLevel={(v) => setScreenDimLevel(v)}
        onToggleKeepScreenOn={(val) => {
          setKeepScreenOnState(val);
          void setKeepScreenOn(val);
          showToast(
            val ? "স্ক্রিন অন রাখা সচল হয়েছে" : "স্ক্রিন অন রাখা বন্ধ হয়েছে"
          );
        }}
        onToggleVolumeKeyPaging={(val) => {
          setVolumeKeyPaging(val);
          setVolumeKeyPagingEnabled(val);
          showToast(
            val ? "কীবোর্ড পেজ নেভিগেশন চালু" : "কীবোর্ড পেজ নেভিগেশন বন্ধ"
          );
        }}
      />

      {toast && (
        <div className="fixed bottom-16 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white shadow-lg dark:bg-white dark:text-[#0F172A]">
          {toast}
        </div>
      )}
    </div>
  );
}
