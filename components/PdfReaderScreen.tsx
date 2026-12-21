"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Highlighter,
  Info,
  ListOrdered,
  Palette,
  PenLine,
  PenTool,
  Search,
  Share2,
  SunMedium,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { setKeepScreenOn, shareStudyNotes } from "@/lib/display-utils";
import {
  loadPdfDocument,
  searchPdfDocument,
  type PdfSearchHit,
} from "@/lib/pdf-utils";
import {
  computePrefetchWindow,
  formatStudyNotesMarkdown,
} from "@/lib/polyglot-engine";
import {
  addBookmark,
  getBookProgress,
  getBookmarks,
  getReadingTheme,
  isVolumeKeyPagingEnabled,
  loadAnnotations,
  loadBookBinary,
  removeBookmark,
  saveAnnotations,
  saveBookProgress,
  setReadingTheme,
  setVolumeKeyPagingEnabled,
} from "@/lib/storage";
import { THEME_OPTIONS, getReadingThemePalette } from "@/lib/theme-utils";
import {
  AnnotationTool,
  toBengaliDigits,
  type AnnotationStroke,
  type AppReadingTheme,
  type BookModel,
  type BookmarkItem,
} from "@/lib/types";
import DisplaySettingsModal from "./DisplaySettingsModal";
import DrawingCanvas from "./DrawingCanvas";

const SKY = "#0284C7";

const HIGHLIGHTER_COLORS = [
  "#FBBF24", // Yellow
  "#34D399", // Emerald
  "#F472B6", // Pink
  "#38BDF8", // Cyan
  "#FB923C", // Orange
];

const PEN_COLORS = [
  "#EF4444", // Red
  "#1D4ED8", // Blue
  "#000000", // Black
  "#15803D", // Forest Green
  "#FFFFFF", // White
];

type PageDrawerTab = "pages" | "bookmarks";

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

interface PdfReaderScreenProps {
  book: BookModel;
  onBack: () => void;
}

export default function PdfReaderScreen({
  book,
  onBack,
}: PdfReaderScreenProps) {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [zoomLevel, setZoomLevel] = useState(1.0);
  const [renderSize, setRenderSize] = useState<{
    width: number;
    height: number;
  }>({
    width: 0,
    height: 0,
  });

  const [currentTheme, setCurrentTheme] = useState<AppReadingTheme>("light");
  const [showControls, setShowControls] = useState(true);

  // Display settings
  const [brightness, setBrightness] = useState(-1);
  const [screenDimLevel, setScreenDimLevel] = useState(0);
  const [keepScreenOnState, setKeepScreenOnState] = useState(true);
  const [volumeKeyPaging, setVolumeKeyPaging] = useState(false);

  // Search
  const [isSearchActive, setIsSearchActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [searchHits, setSearchHits] = useState<PdfSearchHit[]>([]);
  const [currentHitIdx, setCurrentHitIdx] = useState(0);

  // Annotations
  const [isAnnotationActive, setIsAnnotationActive] = useState(false);
  const [currentTool, setCurrentTool] = useState<AnnotationTool>(
    AnnotationTool.highlighter
  );
  const [penColor, setPenColor] = useState("#EF4444");
  const [highlighterColor, setHighlighterColor] = useState("#FBBF24");
  const [penWidth, setPenWidth] = useState(3);
  const [highlighterWidth, setHighlighterWidth] = useState(22);
  const [pageAnnotations, setPageAnnotations] = useState<
    Record<number, AnnotationStroke[]>
  >({});
  const [showSaveIndicator, setShowSaveIndicator] = useState(false);

  // Bookmarks, Drawer & Modals
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [showPageDrawer, setShowPageDrawer] = useState(false);
  const [pageDrawerTab, setPageDrawerTab] = useState<PageDrawerTab>("pages");
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const [showDisplayModal, setShowDisplayModal] = useState(false);
  const [showNotesModal, setShowNotesModal] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  const palette = getReadingThemePalette(currentTheme);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 1800);
  }, []);

  // Load PDF & persisted metadata
  useEffect(() => {
    let active = true;
    let loadedDoc: PDFDocumentProxy | null = null;

    const init = async () => {
      setCurrentTheme(getReadingTheme());
      setBookmarks(getBookmarks(book.path));
      setPageAnnotations(loadAnnotations(book.path));
      setVolumeKeyPaging(isVolumeKeyPagingEnabled());
      const prog = getBookProgress(book.path);
      void setKeepScreenOn(true);

      try {
        const buffer = await loadBookBinary(book.path);
        if (!buffer) {
          throw new Error(
            "বইয়ের ফাইলটি ব্রাউজার স্টোরেজে পাওয়া যায়নি। পুনরায় যুক্ত করুন।"
          );
        }
        loadedDoc = await loadPdfDocument(buffer);
        if (!active) {
          await loadedDoc.destroy();
          return;
        }
        const pages = loadedDoc.numPages;
        setPdfDoc(loadedDoc);
        setTotalPages(pages);

        const initial =
          prog && prog.page >= 1 && prog.page <= pages ? prog.page : 1;
        setCurrentPage(initial);
        setIsLoading(false);
      } catch (err) {
        if (!active) return;
        setErrorMessage(
          `পিডিএফ লোড করতে ত্রুটি হয়েছে: ${err instanceof Error ? err.message : String(err)}`
        );
        setIsLoading(false);
      }
    };

    void init();
    return () => {
      active = false;
      void setKeepScreenOn(false);
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
      if (loadedDoc) {
        void loadedDoc.destroy();
      }
    };
  }, [book.path]);

  // Render active PDF page + compute adaptive prefetch window
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const containerWidth =
          containerRef.current?.clientWidth || window.innerWidth;
        const fitWidth = Math.min(Math.max(containerWidth - 24, 280), 980);
        const scale = (fitWidth / baseViewport.width) * zoomLevel;
        const viewport = page.getViewport({ scale });

        const canvas = pdfCanvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, viewport.width, viewport.height);

        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }
        const task = page.render({ canvasContext: ctx, viewport });
        renderTaskRef.current = task;
        await task.promise;

        if (!cancelled) {
          setRenderSize({
            width: Math.floor(viewport.width),
            height: Math.floor(viewport.height),
          });
        }

        const { startPage, endPage } = computePrefetchWindow(
          currentPage,
          totalPages,
          false
        );
        for (let p = startPage; p <= endPage; p++) {
          if (p !== currentPage) {
            void pdfDoc.getPage(p);
          }
        }
      } catch {
        // Ignore canceled renders
      }
    };

    void renderPage();
    return () => {
      cancelled = true;
    };
  }, [currentPage, pdfDoc, totalPages, zoomLevel]);

  const jumpToPage = useCallback(
    (pageNum: number) => {
      const clamped = Math.min(totalPages, Math.max(1, pageNum));
      setCurrentPage(clamped);
      saveBookProgress(book.path, clamped, totalPages);
    },
    [book.path, totalPages]
  );

  // Escape key handler for overlays & annotation mode
  useEffect(() => {
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showClearConfirm) setShowClearConfirm(false);
      else if (showThemeMenu) setShowThemeMenu(false);
      else if (showNotesModal) setShowNotesModal(false);
      else if (showDisplayModal) setShowDisplayModal(false);
      else if (showPageDrawer) setShowPageDrawer(false);
      else if (isSearchActive) {
        setIsSearchActive(false);
        setSearchQuery("");
        setSearchHits([]);
      } else if (isAnnotationActive) {
        setIsAnnotationActive(false);
      }
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [
    isAnnotationActive,
    isSearchActive,
    showClearConfirm,
    showDisplayModal,
    showNotesModal,
    showPageDrawer,
    showThemeMenu,
  ]);

  // Keyboard paging
  useEffect(() => {
    if (!volumeKeyPaging || isSearchActive || isAnnotationActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA")
      ) {
        return;
      }
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        jumpToPage(currentPage + 1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        jumpToPage(currentPage - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    currentPage,
    isAnnotationActive,
    isSearchActive,
    jumpToPage,
    volumeKeyPaging,
  ]);

  useEffect(() => {
    const close = () => setShowThemeMenu(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  const flashSaved = () => {
    setShowSaveIndicator(true);
    window.setTimeout(() => setShowSaveIndicator(false), 1200);
  };

  const handleStrokeAdded = (stroke: AnnotationStroke) => {
    setPageAnnotations((prev) => {
      const next = {
        ...prev,
        [currentPage]: [...(prev[currentPage] ?? []), stroke],
      };
      saveAnnotations(book.path, next);
      return next;
    });
    flashSaved();
  };

  const handleStrokeErased = (stroke: AnnotationStroke) => {
    setPageAnnotations((prev) => {
      const next = {
        ...prev,
        [currentPage]: (prev[currentPage] ?? []).filter((s) => s !== stroke),
      };
      saveAnnotations(book.path, next);
      return next;
    });
    flashSaved();
  };

  const handleUndo = () => {
    setPageAnnotations((prev) => {
      const current = prev[currentPage] ?? [];
      if (current.length === 0) return prev;
      const next = {
        ...prev,
        [currentPage]: current.slice(0, -1),
      };
      saveAnnotations(book.path, next);
      return next;
    });
  };

  const handleClearCurrentPage = () => {
    setPageAnnotations((prev) => {
      const next = { ...prev, [currentPage]: [] };
      saveAnnotations(book.path, next);
      return next;
    });
    setShowClearConfirm(false);
    showToast(`পৃষ্ঠা ${toBengaliDigits(currentPage)} এর সমস্ত দাগ মুছে ফেলা হয়েছে`);
  };

  const handleToggleBookmark = () => {
    const exists = bookmarks.some((b) => b.page === currentPage);
    if (exists) {
      setBookmarks(removeBookmark(book.path, currentPage));
      showToast(`পৃষ্ঠা ${toBengaliDigits(currentPage)} বুকমার্ক সরানো হয়েছে`);
    } else {
      setBookmarks(addBookmark(book.path, currentPage, `পৃষ্ঠা ${currentPage}`));
      showToast(`পৃষ্ঠা ${toBengaliDigits(currentPage)} বুকমার্কে যুক্ত হয়েছে`);
    }
  };

  const handleRemoveBookmark = (pageNum: number) => {
    setBookmarks(removeBookmark(book.path, pageNum));
    showToast(`পৃষ্ঠা ${toBengaliDigits(pageNum)} বুকমার্ক সরানো হয়েছে`);
  };

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!pdfDoc || !searchQuery.trim()) return;
    setIsSearching(true);
    const hits = await searchPdfDocument(pdfDoc, searchQuery);
    setSearchHits(hits);
    setCurrentHitIdx(0);
    setIsSearching(false);
    if (hits.length > 0) {
      jumpToPage(hits[0].pageNumber);
    } else {
      showToast(`"${searchQuery.trim()}" খুঁজে পাওয়া যায়নি`);
    }
  };

  const navigateSearchHit = (delta: number) => {
    if (searchHits.length === 0) return;
    const nextIdx =
      (currentHitIdx + delta + searchHits.length) % searchHits.length;
    setCurrentHitIdx(nextIdx);
    jumpToPage(searchHits[nextIdx].pageNumber);
  };

  const totalAnnotationCount = Object.values(pageAnnotations).reduce(
    (sum, list) => sum + list.length,
    0
  );

  const annotatedPages = Object.keys(pageAnnotations)
    .map(Number)
    .filter((p) => (pageAnnotations[p]?.length ?? 0) > 0)
    .sort((a, b) => a - b);

  const buildMarkdownNotes = (): string => {
    const bookmarkLines = bookmarks.map(
      (b) => `${b.label || `পৃষ্ঠা ${b.page}`} (পৃষ্ঠা ${b.page})`
    );
    const annotationLines = annotatedPages.map((pageNum) => {
      const strokes = pageAnnotations[pageNum] ?? [];
      const highCount = strokes.filter((s) => s.isHighlighter).length;
      const penCount = strokes.filter((s) => !s.isHighlighter).length;
      return `পৃষ্ঠা ${pageNum}: ${highCount} টি হাইলাইট, ${penCount} টি সাইন/নোট`;
    });

    return formatStudyNotesMarkdown({
      title: book.title,
      author: book.author || book.folderName,
      bookmarks: bookmarkLines,
      annotations: annotationLines,
    });
  };

  const handleExportNotes = async () => {
    const markdown = buildMarkdownNotes();
    const status = await shareStudyNotes(`${book.title} - স্টাডি নোট`, markdown);
    showToast(
      status === "shared"
        ? "Markdown নোট শেয়ার করা হয়েছে"
        : status === "copied"
          ? "Markdown নোট ক্লিপবোর্ডে কপি করা হয়েছে"
          : "কপি করা যায়নি, ডাউনলোড বাটন ব্যবহার করুন"
    );
  };

  const handleDownloadNotes = () => {
    const markdown = buildMarkdownNotes();
    downloadMarkdownFile(`${book.title}-study-notes`, markdown);
    showToast("Markdown নোট ফাইল ডাউনলোড হয়েছে");
  };

  const isBookmarked = bookmarks.some((b) => b.page === currentPage);
  const currentStrokes = pageAnnotations[currentPage] ?? [];
  const hasAnyNotesOrBookmarks =
    bookmarks.length > 0 || annotatedPages.length > 0;

  const pdfFilterClass =
    currentTheme === "dark" || currentTheme === "oled"
      ? "porua-dark-invert-filter"
      : currentTheme === "sepia"
        ? "porua-sepia-filter"
        : "";

  if (isLoading) {
    return (
      <div
        className="flex min-h-screen flex-col items-center justify-center gap-4"
        style={{ backgroundColor: palette.bg, color: palette.text }}
      >
        <span className="h-9 w-9 animate-spin rounded-full border-3 border-[#0284C7] border-t-transparent" />
        <p className="text-sm font-semibold">পিডিএফ প্রস্তুত হচ্ছে...</p>
      </div>
    );
  }

  if (errorMessage || !pdfDoc) {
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
          <p className="max-w-md text-sm">{errorMessage}</p>
          <button
            type="button"
            onClick={onBack}
            className="rounded-xl bg-[#0284C7] px-5 py-2 text-sm font-semibold text-white"
          >
            ফিরে যান
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="pdf-reader"
      data-page={currentPage}
      data-total-pages={totalPages}
      data-zoom={Math.round(zoomLevel * 100)}
      data-theme={currentTheme}
      className="relative flex h-screen flex-col overflow-hidden"
      style={{
        backgroundColor: palette.bg,
        color: palette.text,
        filter: brightness > 0 ? `brightness(${brightness})` : undefined,
      }}
    >
      {/* PDF Canvas Viewport */}
      <div
        ref={containerRef}
        className="flex flex-1 items-start justify-center overflow-auto px-3 pb-28 pt-20"
        onClick={() => {
          if (!isAnnotationActive && !isSearchActive) {
            setShowControls((v) => !v);
          }
        }}
      >
        <div
          className="relative my-auto shadow-xl"
          style={{
            width: renderSize.width > 0 ? `${renderSize.width}px` : undefined,
            height:
              renderSize.height > 0 ? `${renderSize.height}px` : undefined,
          }}
        >
          <canvas
            ref={pdfCanvasRef}
            data-testid="pdf-canvas"
            className={`block bg-white ${pdfFilterClass}`}
          />
          <DrawingCanvas
            isDrawingActive={isAnnotationActive}
            currentTool={currentTool}
            selectedColor={
              currentTool === AnnotationTool.highlighter
                ? highlighterColor
                : penColor
            }
            strokeWidth={
              currentTool === AnnotationTool.highlighter
                ? highlighterWidth
                : penWidth
            }
            width={renderSize.width}
            height={renderSize.height}
            strokes={currentStrokes}
            onStrokeAdded={handleStrokeAdded}
            onStrokeErased={handleStrokeErased}
          />
        </div>
      </div>

      {/* Night Dimmer Overlay */}
      {screenDimLevel > 0 && (
        <div
          className="pointer-events-none fixed inset-0 z-20 bg-black"
          style={{ opacity: screenDimLevel }}
        />
      )}

      {/* Auto-save indicator */}
      {showSaveIndicator && (
        <div className="fixed right-4 top-16 z-40 flex items-center gap-1 rounded-xl bg-[#10B981] px-2.5 py-1 text-[11px] font-bold text-white shadow-lg">
          <Check className="h-3.5 w-3.5" />
          <span>সংরক্ষিত</span>
        </div>
      )}

      {/* Normal Top Bar */}
      {showControls && !isAnnotationActive && !isSearchActive && (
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
            onClick={() => {
              setPageDrawerTab("pages");
              setShowPageDrawer(true);
            }}
            title="পৃষ্ঠা তালিকা ও বুকমার্ক"
            aria-label="পৃষ্ঠা তালিকা ও বুকমার্ক"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-black/10"
          >
            <ListOrdered className="h-5 w-5" />
          </button>

          <div className="min-w-0 flex-1 px-1">
            <h2 className="truncate text-sm font-bold leading-tight">
              {book.title}
            </h2>
            <p className="truncate text-[11px] opacity-70">
              {book.author ? `${book.author} · ` : ""}
              {book.folderName}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsSearchActive(true)}
            title="শব্দ খুঁজুন"
            aria-label="শব্দ খুঁজুন"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition hover:bg-black/10"
          >
            <Search className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setShowDisplayModal(true)}
            title="ব্রাইটনেস ও স্ক্রিন সেটিংস"
            aria-label="ব্রাইটনেস ও স্ক্রিন সেটিংস"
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
            onClick={handleToggleBookmark}
            title="বুকমার্ক করুন"
            aria-label="বুকমার্ক করুন"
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
            onClick={() => setIsAnnotationActive(true)}
            title="দাগানো / সাইন / হাইলাইট"
            aria-label="দাগানো / সাইন / হাইলাইট"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#0284C7] transition hover:bg-[#0284C7]/10"
          >
            <PenTool className="h-5 w-5" />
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
                className="absolute right-0 top-11 z-40 w-52 overflow-hidden rounded-xl border py-1 shadow-xl"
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
                      onClick={() => {
                        setCurrentTheme(t.id);
                        setReadingTheme(t.id);
                        setShowThemeMenu(false);
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs transition hover:bg-black/10"
                      style={{
                        color: selected ? SKY : undefined,
                        fontWeight: selected ? 700 : 500,
                      }}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </header>
      )}

      {/* Search Bar */}
      {isSearchActive && (
        <form
          onSubmit={runSearch}
          className="fixed left-0 right-0 top-0 z-40 flex items-center gap-2 border-b px-2.5 py-2 shadow-lg"
          style={{
            backgroundColor: palette.toolbarBg,
            color: palette.toolbarText,
            borderColor: palette.toolbarBorder,
          }}
        >
          <button
            type="button"
            onClick={() => {
              setIsSearchActive(false);
              setSearchQuery("");
              setSearchHits([]);
            }}
            aria-label="বন্ধ করুন"
            className="rounded-full p-2 hover:bg-black/10"
          >
            <X className="h-5 w-5" />
          </button>
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ডকুমেন্টে যেকোনো শব্দ খুঁজুন..."
            className="flex-1 bg-transparent text-sm outline-none placeholder:opacity-50"
          />
          {isSearching && (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#0284C7] border-t-transparent" />
          )}
          {searchHits.length > 0 && (
            <span className="shrink-0 text-xs font-bold tabular-nums">
              {currentHitIdx + 1}/{searchHits.length}
            </span>
          )}
          <button
            type="button"
            disabled={searchHits.length === 0}
            onClick={() => navigateSearchHit(-1)}
            aria-label="আগের মিল"
            className="rounded-full p-1.5 hover:bg-black/10 disabled:opacity-30"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            disabled={searchHits.length === 0}
            onClick={() => navigateSearchHit(1)}
            aria-label="পরের মিল"
            className="rounded-full p-1.5 hover:bg-black/10 disabled:opacity-30"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </form>
      )}

      {/* Dedicated Annotation Toolbar */}
      {isAnnotationActive && (
        <div className="fixed left-0 right-0 top-0 z-40 bg-[#0F172A] px-3 py-2.5 text-white shadow-xl">
          <div className="mx-auto max-w-4xl">
            <div className="flex flex-wrap items-center gap-2">
              {[
                {
                  id: AnnotationTool.highlighter,
                  label: "হাইলাইটার",
                  icon: Highlighter,
                },
                {
                  id: AnnotationTool.pen,
                  label: "পেন / সাইন",
                  icon: PenLine,
                },
                {
                  id: AnnotationTool.eraser,
                  label: "ইরেজার",
                  icon: Eraser,
                },
              ].map((tool) => {
                const Icon = tool.icon;
                const active = currentTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setCurrentTool(tool.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      active
                        ? "bg-[#0284C7] text-white"
                        : "bg-white/10 text-white/75 hover:bg-white/20"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tool.label}</span>
                  </button>
                );
              })}

              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentStrokes.length === 0}
                  onClick={handleUndo}
                  title="পেছনে যান (Undo)"
                  aria-label="পেছনে যান"
                  className="rounded-full p-2 text-white/80 transition hover:bg-white/10 disabled:opacity-30"
                >
                  <Undo2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={currentStrokes.length === 0}
                  onClick={() => setShowClearConfirm(true)}
                  title="পৃষ্ঠার দাগ মুছুন"
                  aria-label="পৃষ্ঠার দাগ মুছুন"
                  className="rounded-full p-2 text-red-400 transition hover:bg-white/10 disabled:opacity-30"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsAnnotationActive(false)}
                  title="সম্পন্ন"
                  aria-label="সম্পন্ন"
                  className="rounded-full p-1.5 text-[#10B981] transition hover:bg-white/10"
                >
                  <CheckCircle2 className="h-6 w-6" />
                </button>
              </div>
            </div>

            {/* Second Row: Palette & Stroke Size */}
            <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px]">
              {currentTool === AnnotationTool.highlighter && (
                <>
                  <span className="text-white/70">রং:</span>
                  <div className="flex items-center gap-2">
                    {HIGHLIGHTER_COLORS.map((c) => {
                      const active = highlighterColor === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setHighlighterColor(c)}
                          aria-label={`হাইলাইটার রং ${c}`}
                          className={`rounded-full border transition ${
                            active
                              ? "h-6 w-6 border-2 border-white"
                              : "h-5 w-5 border-white/25"
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      );
                    })}
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    <span className="text-white/70">সাইজ:</span>
                    <input
                      type="range"
                      min={10}
                      max={36}
                      value={highlighterWidth}
                      onChange={(e) =>
                        setHighlighterWidth(Number(e.target.value))
                      }
                      className="w-24"
                      style={{ accentColor: highlighterColor }}
                    />
                  </div>
                </>
              )}

              {currentTool === AnnotationTool.pen && (
                <>
                  <span className="text-white/70">রং:</span>
                  <div className="flex items-center gap-2">
                    {PEN_COLORS.map((c) => {
                      const active = penColor === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setPenColor(c)}
                          aria-label={`পেন রং ${c}`}
                          className={`rounded-full border transition ${
                            active
                              ? "h-6 w-6 border-2 border-[#0284C7]"
                              : "h-5 w-5 border-white/25"
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      );
                    })}
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    <span className="text-white/70">সাইজ:</span>
                    <input
                      type="range"
                      min={1.5}
                      max={8}
                      step={0.5}
                      value={penWidth}
                      onChange={(e) => setPenWidth(Number(e.target.value))}
                      className="w-24"
                      style={{
                        accentColor: penColor === "#000000" ? "#38BDF8" : penColor,
                      }}
                    />
                  </div>
                </>
              )}

              {currentTool === AnnotationTool.eraser && (
                <div className="flex items-center gap-1.5 text-white/75">
                  <Info className="h-3.5 w-3.5" />
                  <span>
                    ইরেজার চালু আছে: যেকোনো দাগের ওপর মাউস/আঙুল ঘষলেই তা মুছে যাবে।
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Controls Bar */}
      {showControls && !isAnnotationActive && !isSearchActive && (
        <footer
          className="fixed bottom-0 left-0 right-0 z-30 border-t px-4 py-2 shadow-[0_-2px_10px_rgba(0,0,0,0.1)]"
          style={{
            backgroundColor: palette.toolbarBg,
            color: palette.toolbarText,
            borderColor: palette.toolbarBorder,
          }}
        >
          <div className="mx-auto max-w-4xl">
            {/* Page Jumper Slider */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => jumpToPage(currentPage - 1)}
                aria-label="পূর্ববর্তী পৃষ্ঠা"
                className="rounded-full p-1 hover:bg-black/10 disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="w-6 text-right text-xs font-bold tabular-nums">
                {currentPage}
              </span>
              <input
                type="range"
                aria-label="পৃষ্ঠা স্লাইডার"
                min={1}
                max={Math.max(1, totalPages)}
                value={currentPage}
                onChange={(e) => jumpToPage(Number(e.target.value))}
                className="flex-1 accent-[#0284C7]"
              />
              <span className="w-6 text-xs font-bold tabular-nums">
                {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => jumpToPage(currentPage + 1)}
                aria-label="পরবর্তী পৃষ্ঠা"
                className="rounded-full p-1 hover:bg-black/10 disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Zoom & Actions */}
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = Math.max(
                      0.5,
                      Number((zoomLevel - 0.25).toFixed(2))
                    );
                    setZoomLevel(next);
                    showToast(`জুম: ${toBengaliDigits(Math.round(next * 100))}%`);
                  }}
                  title="স্ক্রিন ছোট করুন"
                  aria-label="স্ক্রিন ছোট করুন"
                  className="rounded-full p-1.5 hover:bg-black/10"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoomLevel(1.0);
                    showToast("জুম স্বাভাবিক (১০০%)");
                  }}
                  className="px-2 text-xs font-bold tabular-nums"
                >
                  {toBengaliDigits(Math.round(zoomLevel * 100))}%
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = Math.min(
                      3.0,
                      Number((zoomLevel + 0.25).toFixed(2))
                    );
                    setZoomLevel(next);
                    showToast(`জুম: ${toBengaliDigits(Math.round(next * 100))}%`);
                  }}
                  title="স্ক্রিন বড় করুন"
                  aria-label="স্ক্রিন বড় করুন"
                  className="rounded-full p-1.5 hover:bg-black/10"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowNotesModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition hover:bg-black/10"
              >
                <PenLine className="h-3.5 w-3.5" />
                <span>নোট ও দাগ ({totalAnnotationCount})</span>
              </button>

              <button
                type="button"
                onClick={() => setIsAnnotationActive(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0284C7] px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#0369A1]"
              >
                <Highlighter className="h-3.5 w-3.5" />
                <span>দাগান / সাইন</span>
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Page Index & Bookmarks Drawer */}
      {showPageDrawer && (
        <div
          className="fixed inset-0 z-50 flex bg-black/50 backdrop-blur-[1px]"
          onClick={() => setShowPageDrawer(false)}
        >
          <aside
            className="flex h-full w-80 max-w-[85vw] flex-col shadow-2xl"
            style={{
              backgroundColor: palette.toolbarBg,
              color: palette.toolbarText,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between border-b px-4 py-3.5"
              style={{ borderColor: palette.toolbarBorder }}
            >
              <div className="flex items-center gap-2">
                <ListOrdered className="h-5 w-5 text-[#0284C7]" />
                <h2 className="text-base font-bold">পৃষ্ঠা ও বুকমার্ক</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowPageDrawer(false)}
                aria-label="ড্রয়ার বন্ধ করুন"
                className="rounded-full p-1.5 hover:bg-black/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div
              className="grid grid-cols-2 border-b text-xs font-semibold"
              style={{ borderColor: palette.toolbarBorder }}
            >
              <button
                type="button"
                onClick={() => setPageDrawerTab("pages")}
                className={`border-b-2 py-2.5 text-center transition ${
                  pageDrawerTab === "pages"
                    ? "border-[#0284C7] text-[#0284C7]"
                    : "border-transparent opacity-70"
                }`}
              >
                সকল পৃষ্ঠা ({toBengaliDigits(totalPages)})
              </button>
              <button
                type="button"
                onClick={() => setPageDrawerTab("bookmarks")}
                className={`border-b-2 py-2.5 text-center transition ${
                  pageDrawerTab === "bookmarks"
                    ? "border-[#0284C7] text-[#0284C7]"
                    : "border-transparent opacity-70"
                }`}
              >
                বুকমার্ক ({toBengaliDigits(bookmarks.length)})
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {pageDrawerTab === "pages" ? (
                Array.from({ length: totalPages }, (_, i) => i + 1).map(
                  (pageNum) => {
                    const selected = pageNum === currentPage;
                    const pageBm = bookmarks.some((b) => b.page === pageNum);
                    const strokeCount = pageAnnotations[pageNum]?.length ?? 0;
                    return (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => {
                          setShowPageDrawer(false);
                          jumpToPage(pageNum);
                        }}
                        className="flex w-full items-center justify-between border-b px-4 py-3 text-left text-sm transition hover:bg-black/5"
                        style={{
                          borderColor: palette.toolbarBorder,
                          backgroundColor: selected
                            ? "rgba(2, 132, 199, 0.12)"
                            : undefined,
                          color: selected ? SKY : undefined,
                          fontWeight: selected ? 700 : 400,
                        }}
                      >
                        <span className="tabular-nums">
                          পৃষ্ঠা {toBengaliDigits(pageNum)}
                        </span>
                        <span className="flex items-center gap-1.5">
                          {strokeCount > 0 && (
                            <span className="rounded bg-[#0284C7]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#0284C7]">
                              {toBengaliDigits(strokeCount)} দাগ
                            </span>
                          )}
                          {pageBm && (
                            <Bookmark className="h-4 w-4 fill-[#F59E0B] text-[#F59E0B]" />
                          )}
                        </span>
                      </button>
                    );
                  }
                )
              ) : bookmarks.length === 0 ? (
                <div className="flex flex-col items-center px-6 py-12 text-center opacity-70">
                  <Bookmark className="mb-2 h-9 w-9" />
                  <p className="text-sm font-semibold">কোনো বুকমার্ক নেই</p>
                  <p className="mt-1 text-xs">
                    উপরের বুকমার্ক আইকনে ট্যাপ করে পৃষ্ঠা সংরক্ষণ করুন।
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
                        setShowPageDrawer(false);
                        jumpToPage(bm.page);
                      }}
                      className="min-w-0 flex-1 text-left text-sm font-semibold"
                    >
                      পৃষ্ঠা {toBengaliDigits(bm.page)}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveBookmark(bm.page)}
                      aria-label={`বুকমার্ক সরান: পৃষ্ঠা ${bm.page}`}
                      className="rounded-full p-1.5 text-red-500 hover:bg-red-500/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Study Notes & Export Modal */}
      {showNotesModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          onClick={() => setShowNotesModal(false)}
        >
          <div
            className="flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white text-[#0F172A] shadow-2xl dark:bg-[#1E293B] dark:text-white sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3.5 dark:border-white/10">
              <PenLine className="h-5 w-5 text-[#0284C7]" />
              <h2 className="flex-1 text-base font-bold">
                বুকমার্ক ও স্টাডি নোট
              </h2>
              {hasAnyNotesOrBookmarks && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleExportNotes()}
                    title="নোট এক্সপোর্ট / শেয়ার"
                    aria-label="নোট এক্সপোর্ট / শেয়ার"
                    className="rounded-full p-1.5 text-[#0284C7] hover:bg-[#0284C7]/10"
                  >
                    <Share2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadNotes}
                    title="Markdown ডাউনলোড"
                    aria-label="Markdown ডাউনলোড"
                    className="rounded-full p-1.5 text-[#0284C7] hover:bg-[#0284C7]/10"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setShowNotesModal(false)}
                aria-label="বন্ধ করুন"
                className="rounded-full p-1 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {!hasAnyNotesOrBookmarks ? (
                <div className="flex flex-col items-center px-6 py-10 text-center">
                  <PenTool className="mb-3 h-10 w-10 text-slate-300" />
                  <p className="text-sm font-bold">কোনো বুকমার্ক বা দাগ নেই</p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    পড়ার সময় বুকমার্ক, হাইলাইটার বা পেন ব্যবহার করলে সমস্ত স্টাডি
                    নোট এখানে জমা হবে।
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-white/5">
                  {bookmarks.length > 0 && (
                    <section className="py-2">
                      <h3 className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        বুকমার্কসমূহ ({toBengaliDigits(bookmarks.length)})
                      </h3>
                      {bookmarks.map((bm) => (
                        <button
                          key={`bm-${bm.page}`}
                          type="button"
                          onClick={() => {
                            setShowNotesModal(false);
                            jumpToPage(bm.page);
                          }}
                          className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-white/5"
                        >
                          <Bookmark className="h-4 w-4 shrink-0 fill-[#F59E0B] text-[#F59E0B]" />
                          <span className="flex-1 text-sm font-semibold">
                            পৃষ্ঠা {toBengaliDigits(bm.page)}
                          </span>
                          <ChevronRight className="h-4 w-4 text-slate-400" />
                        </button>
                      ))}
                    </section>
                  )}

                  {annotatedPages.length > 0 && (
                    <section className="py-2">
                      <h3 className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        দাগ ও হাইলাইট ({toBengaliDigits(annotatedPages.length)}{" "}
                        পাতা)
                      </h3>
                      {annotatedPages.map((pageNum) => {
                        const strokes = pageAnnotations[pageNum] ?? [];
                        const highCount = strokes.filter(
                          (s) => s.isHighlighter
                        ).length;
                        const penCount = strokes.filter(
                          (s) => !s.isHighlighter
                        ).length;
                        return (
                          <button
                            key={pageNum}
                            type="button"
                            onClick={() => {
                              setShowNotesModal(false);
                              jumpToPage(pageNum);
                            }}
                            className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-white/5"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0284C7]/15 text-xs font-bold tabular-nums text-[#0284C7]">
                              {toBengaliDigits(pageNum)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold">
                                পৃষ্ঠা {toBengaliDigits(pageNum)}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {highCount > 0
                                  ? `${toBengaliDigits(highCount)} টি হাইলাইট `
                                  : ""}
                                {penCount > 0
                                  ? `${toBengaliDigits(penCount)} টি সাইন/নোট`
                                  : ""}
                              </p>
                            </div>
                            <ChevronRight className="h-4 w-4 text-slate-400" />
                          </button>
                        );
                      })}
                    </section>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Clear Current Page Confirmation Dialog */}
      {showClearConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowClearConfirm(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-white p-5 text-[#0F172A] shadow-2xl dark:bg-[#1E293B] dark:text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold">পৃষ্ঠা পরিষ্কার করুন</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              পৃষ্ঠা {toBengaliDigits(currentPage)} এর সমস্ত দাগ ও হাইলাইট মুছে
              ফেলতে চান?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="rounded-lg px-3.5 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleClearCurrentPage}
                className="rounded-lg bg-red-500 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-600"
              >
                মুছে ফেলুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Display Settings Modal */}
      <DisplaySettingsModal
        open={showDisplayModal}
        accentColor={SKY}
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
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white shadow-lg dark:bg-white dark:text-[#0F172A]">
          {toast}
        </div>
      )}
    </div>
  );
}
