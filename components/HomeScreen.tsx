"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  BarChart3,
  BookOpen,
  Download,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  List,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Sun,
  Upload,
  X,
} from "lucide-react";
import {
  deriveBookMetadataFromPath,
  getLinkedFolders,
  getStorageQuotaInfo,
  isDirectoryPickerSupported,
  pickDeviceFolder,
  queryFolderPermission,
  removeLinkedFolder,
  requestFolderPermission,
  requestPersistentStorage,
  saveLinkedFolder,
  scanDirectoryHandleForBooks,
  type LinkedFolderRecord,
  type StorageQuotaInfo,
} from "@/lib/device-storage";
import { getReadingEnvironment } from "@/lib/display-utils";
import { extractEpubCoverFromBuffer } from "@/lib/epub-parser";
import {
  computeLibraryCounts,
  extractFolders,
  filterAndSortBooks,
  pickContinueReadingBook,
} from "@/lib/library-logic";
import { generatePdfCoverThumbnail } from "@/lib/pdf-utils";
import {
  CPP_ENGINE_LABEL,
  RUST_ENGINE_LABEL,
  fnv1a64Hex,
  formatStudyNotesMarkdown,
} from "@/lib/polyglot-engine";
import { buildSampleBooks } from "@/lib/sample-library";
import {
  deleteBookBinary,
  getBookProgress,
  getBookmarks,
  getEpubNotes,
  getFavorites,
  getIsGridView,
  getLibraryNoteTotals,
  getLibrarySortMode,
  isSampleSeeded,
  loadAnnotations,
  loadCachedLibrary,
  loadCoverThumbnail,
  markSampleSeeded,
  saveBookBinary,
  saveCachedLibrary,
  saveCoverThumbnail,
  setFavoriteValue,
  setIsGridView,
  setLibrarySortMode,
  toggleFavorite,
} from "@/lib/storage";
import {
  formatBookSize,
  getBookProgressRatio,
  type BookModel,
  type LibraryFilter,
  type LibrarySortMode,
  type ReadingEnvironment,
  type UiThemeMode,
} from "@/lib/types";
import BookCard from "./BookCard";
import DeviceStoragePanel from "./DeviceStoragePanel";

interface HomeScreenProps {
  onOpenBook: (book: BookModel) => void;
  refreshToken: number;
  uiTheme: UiThemeMode;
  onToggleUiTheme: () => void;
}

const SORT_OPTIONS: Array<{ mode: LibrarySortMode; label: string }> = [
  { mode: "recent_file", label: "নতুন ফাইল আগে" },
  { mode: "recent_read", label: "সাম্প্রতিক পঠিত আগে" },
  { mode: "title_asc", label: "নাম অনুযায়ী (A-Z)" },
  { mode: "size_desc", label: "বড় ফাইল আগে" },
];

const FILTER_LABELS: LibraryFilter[] = [
  "সব",
  "পিডিএফ",
  "ইপাব",
  "সাম্প্রতিক",
  "প্রিয়",
];

function triggerMarkdownDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function HomeScreen({
  onOpenBook,
  refreshToken,
  uiTheme,
  onToggleUiTheme,
}: HomeScreenProps) {
  const [allBooks, setAllBooks] = useState<BookModel[]>([]);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [noteTotals, setNoteTotals] = useState({ bookmarks: 0, annotations: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [importStatus, setImportStatus] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<LibraryFilter>("সব");
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [isGridView, setGridViewState] = useState(true);
  const [sortMode, setSortModeState] = useState<LibrarySortMode>("recent_file");
  const [isDragging, setIsDragging] = useState(false);

  // Dropdown & Modal states
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showFolderMenu, setShowFolderMenu] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<BookModel | null>(null);
  const [envInfo, setEnvInfo] = useState<ReadingEnvironment | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Device Storage Sync states
  const [supportsDirectoryPicker, setSupportsDirectoryPicker] = useState(false);
  const [linkedFolders, setLinkedFolders] = useState<LinkedFolderRecord[]>([]);
  const [storageQuota, setStorageQuota] = useState<StorageQuotaInfo | null>(null);
  const [isSyncingStorage, setIsSyncingStorage] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const seedSampleLibrary = async (existing: BookModel[] = []) => {
    const built = await buildSampleBooks();
    const existingPaths = new Set(existing.map((b) => b.path));
    const added: BookModel[] = [];

    for (const item of built) {
      await saveBookBinary(item.book.path, item.binary);
      if (!existingPaths.has(item.book.path)) {
        if (item.book.isFavorite) {
          setFavoriteValue(item.book.path, true);
        }
        added.push(item.book);
      }
    }

    const merged = [...existing, ...added];
    saveCachedLibrary(merged);
    markSampleSeeded();
    return { merged, addedCount: added.length };
  };

  // Initial load + automatic first-visit sample library seeding
  useEffect(() => {
    let active = true;
    const init = async () => {
      const savedGrid = getIsGridView();
      const savedSort = getLibrarySortMode();
      let cached = loadCachedLibrary();

      if (cached.length === 0 && !isSampleSeeded()) {
        const seeded = await seedSampleLibrary([]);
        cached = seeded.merged;
      }

      const savedFavs = getFavorites();
      const hydrated = await Promise.all(
        cached.map(async (b) => {
          const prog = getBookProgress(b.path);
          const cover = b.coverUrl ? null : await loadCoverThumbnail(b.path);
          return {
            ...b,
            isFavorite: savedFavs.has(b.path),
            lastReadPage: prog?.page ?? b.lastReadPage ?? 0,
            totalPages: prog?.totalPages ?? b.totalPages ?? 0,
            lastReadAt: prog?.lastReadAt ?? b.lastReadAt ?? null,
            coverDataUrl: cover,
          };
        })
      );

      if (!active) return;
      setGridViewState(savedGrid);
      setSortModeState(savedSort);
      setFavorites(savedFavs);
      setAllBooks(hydrated);
      setNoteTotals(getLibraryNoteTotals(hydrated));
      setSupportsDirectoryPicker(isDirectoryPickerSupported());

      const [savedFolders, quota] = await Promise.all([
        getLinkedFolders(),
        getStorageQuotaInfo(),
      ]);
      if (!active) return;
      setLinkedFolders(savedFolders);
      setStorageQuota(quota);
      setIsLoading(false);

      // Silently re-scan any already-granted linked folders so new PDFs/EPUBs appear directly
      if (savedFolders.length > 0 && isDirectoryPickerSupported()) {
        for (const folder of savedFolders) {
          const perm = await queryFolderPermission(folder.handle);
          if (perm === "granted" && active) {
            const discovered = await scanDirectoryHandleForBooks(folder.handle);
            if (discovered.length > 0 && active) {
              const existingMap = new Map<string, BookModel>(
                hydrated.map((b) => [b.path, b])
              );
              const newOnes: BookModel[] = [];
              for (const item of discovered) {
                const prev = existingMap.get(item.relativePath);
                if (
                  prev &&
                  prev.sizeBytes === item.file.size &&
                  prev.modifiedAt === (item.file.lastModified || prev.modifiedAt)
                ) {
                  continue;
                }
                const buffer = await item.file.arrayBuffer();
                await saveBookBinary(item.relativePath, buffer);
                const coverDataUrl =
                  item.format === "pdf"
                    ? await generatePdfCoverThumbnail(buffer)
                    : await extractEpubCoverFromBuffer(buffer);
                if (coverDataUrl) {
                  await saveCoverThumbnail(item.relativePath, coverDataUrl);
                }
                const prog = getBookProgress(item.relativePath);
                const meta = deriveBookMetadataFromPath(
                  item.relativePath,
                  item.file.name,
                  folder.name
                );
                newOnes.push({
                  id: fnv1a64Hex(item.relativePath),
                  title: meta.title,
                  path: item.relativePath,
                  folderName: meta.folderName,
                  sizeBytes: item.file.size,
                  modifiedAt: item.file.lastModified || Date.now(),
                  format: item.format,
                  coverDataUrl,
                  lastReadPage: prog?.page ?? 0,
                  totalPages: prog?.totalPages ?? 0,
                  lastReadAt: prog?.lastReadAt ?? null,
                  isFavorite: savedFavs.has(item.relativePath),
                });
                existingMap.set(item.relativePath, newOnes[newOnes.length - 1]);
              }
              await saveLinkedFolder(folder.handle, discovered.length);
              if (newOnes.length > 0 && active) {
                const merged = Array.from(existingMap.values());
                saveCachedLibrary(merged);
                setAllBooks(merged);
                setNoteTotals(getLibraryNoteTotals(merged));
                setStorageQuota(await getStorageQuotaInfo());
                setLinkedFolders(await getLinkedFolders());
              }
            }
          }
        }
      }
    };

    void init();
    return () => {
      active = false;
    };
  }, [refreshToken]);

  // Close menus on outside click or Escape key
  useEffect(() => {
    const closeMenus = () => {
      setShowSortMenu(false);
      setShowAddMenu(false);
      setShowFolderMenu(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeMenus();
        setShowInsights(false);
        setPendingDelete(null);
      }
    };
    window.addEventListener("click", closeMenus);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", closeMenus);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const folders = useMemo(() => extractFolders(allBooks), [allBooks]);
  const counts = useMemo(() => computeLibraryCounts(allBooks), [allBooks]);

  const filteredBooks = useMemo(
    () =>
      filterAndSortBooks({
        books: allBooks,
        filter: activeFilter,
        selectedFolder,
        searchQuery,
        sortMode,
      }),
    [allBooks, activeFilter, selectedFolder, searchQuery, sortMode]
  );

  const spotlightBook = useMemo(
    () => pickContinueReadingBook(allBooks),
    [allBooks]
  );

  const showSpotlight =
    !isLoading &&
    spotlightBook !== null &&
    activeFilter === "সব" &&
    !selectedFolder &&
    searchQuery.trim().length === 0;

  const importFiles = async (fileList: FileList | File[]) => {
    const valid = Array.from(fileList).filter((f) => {
      const lower = f.name.toLowerCase();
      return lower.endsWith(".pdf") || lower.endsWith(".epub");
    });

    if (valid.length === 0) {
      showToast("শুধুমাত্র PDF বা EPUB ফাইল নির্বাচন করুন");
      return;
    }

    setIsImporting(true);
    void requestPersistentStorage();
    const existingMap = new Map(allBooks.map((b) => [b.path, b]));
    let addedCount = 0;

    for (const file of valid) {
      const relPath =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
        `Imported/${file.name}`;
      const meta = deriveBookMetadataFromPath(relPath, file.name, "নির্বাচিত ফাইল");
      const prev = existingMap.get(meta.virtualPath);
      if (
        prev &&
        prev.sizeBytes === file.size &&
        prev.modifiedAt === (file.lastModified || prev.modifiedAt)
      ) {
        continue;
      }

      setImportStatus(`যুক্ত হচ্ছে: ${file.name}`);

      const buffer = await file.arrayBuffer();
      await saveBookBinary(meta.virtualPath, buffer);

      const coverDataUrl =
        meta.format === "pdf"
          ? await generatePdfCoverThumbnail(buffer)
          : await extractEpubCoverFromBuffer(buffer);
      if (coverDataUrl) {
        await saveCoverThumbnail(meta.virtualPath, coverDataUrl);
      }

      const prog = getBookProgress(meta.virtualPath);
      existingMap.set(meta.virtualPath, {
        id: fnv1a64Hex(meta.virtualPath),
        title: meta.title,
        path: meta.virtualPath,
        folderName: meta.folderName,
        sizeBytes: file.size,
        modifiedAt: file.lastModified || Date.now(),
        format: meta.format,
        coverDataUrl,
        lastReadPage: prog?.page ?? 0,
        totalPages: prog?.totalPages ?? 0,
        lastReadAt: prog?.lastReadAt ?? null,
        isFavorite: favorites.has(meta.virtualPath),
      });
      addedCount++;
    }

    const nextBooks = Array.from(existingMap.values());
    setAllBooks(nextBooks);
    saveCachedLibrary(nextBooks);
    setNoteTotals(getLibraryNoteTotals(nextBooks));
    setStorageQuota(await getStorageQuotaInfo());
    setIsImporting(false);
    setImportStatus("");
    showToast(
      addedCount > 0
        ? `${addedCount} টি বই স্টোরেজ থেকে যুক্ত হয়েছে`
        : "সবগুলো বই আগে থেকেই লাইব্রেরিতে রয়েছে"
    );
  };

  const syncLinkedHandle = async (handle: FileSystemDirectoryHandle) => {
    setIsSyncingStorage(true);
    setIsImporting(true);
    setImportStatus(`স্ক্যান হচ্ছে: ${handle.name}...`);
    void requestPersistentStorage();

    try {
      const discovered = await scanDirectoryHandleForBooks(handle);
      const existingMap = new Map(allBooks.map((b) => [b.path, b]));
      let addedCount = 0;

      for (const item of discovered) {
        const prev = existingMap.get(item.relativePath);
        if (
          prev &&
          prev.sizeBytes === item.file.size &&
          prev.modifiedAt === (item.file.lastModified || prev.modifiedAt)
        ) {
          continue;
        }
        setImportStatus(`যুক্ত হচ্ছে: ${item.file.name}`);
        const buffer = await item.file.arrayBuffer();
        await saveBookBinary(item.relativePath, buffer);
        const coverDataUrl =
          item.format === "pdf"
            ? await generatePdfCoverThumbnail(buffer)
            : await extractEpubCoverFromBuffer(buffer);
        if (coverDataUrl) {
          await saveCoverThumbnail(item.relativePath, coverDataUrl);
        }
        const prog = getBookProgress(item.relativePath);
        const meta = deriveBookMetadataFromPath(
          item.relativePath,
          item.file.name,
          handle.name
        );
        existingMap.set(item.relativePath, {
          id: fnv1a64Hex(item.relativePath),
          title: meta.title,
          path: item.relativePath,
          folderName: meta.folderName,
          sizeBytes: item.file.size,
          modifiedAt: item.file.lastModified || Date.now(),
          format: item.format,
          coverDataUrl,
          lastReadPage: prog?.page ?? 0,
          totalPages: prog?.totalPages ?? 0,
          lastReadAt: prog?.lastReadAt ?? null,
          isFavorite: favorites.has(item.relativePath),
        });
        addedCount++;
      }

      await saveLinkedFolder(handle, discovered.length);
      const nextBooks = Array.from(existingMap.values());
      setAllBooks(nextBooks);
      saveCachedLibrary(nextBooks);
      setNoteTotals(getLibraryNoteTotals(nextBooks));
      setLinkedFolders(await getLinkedFolders());
      setStorageQuota(await getStorageQuotaInfo());

      showToast(
        discovered.length === 0
          ? `"${handle.name}" ফোল্ডারে কোনো PDF বা EPUB পাওয়া যায়নি`
          : addedCount > 0
            ? `${addedCount} টি নতুন বই সিঙ্ক হয়েছে (মোট ${discovered.length} টি)`
            : `ফোল্ডারটি হালনাগাদ আছে (${discovered.length} টি বই)`
      );
    } finally {
      setIsSyncingStorage(false);
      setIsImporting(false);
      setImportStatus("");
    }
  };

  const handleLinkAndScanFolder = async () => {
    const handle = await pickDeviceFolder();
    if (!handle) return;
    await syncLinkedHandle(handle);
  };

  const handleSyncExistingFolder = async (folder: LinkedFolderRecord) => {
    const perm = await requestFolderPermission(folder.handle);
    if (perm !== "granted") {
      showToast("ফোল্ডার পড়ার অনুমতি পাওয়া যায়নি");
      return;
    }
    await syncLinkedHandle(folder.handle);
  };

  const handleUnlinkFolder = async (folderId: string) => {
    await removeLinkedFolder(folderId);
    setLinkedFolders(await getLinkedFolders());
    showToast("ফোল্ডার লিঙ্ক সরানো হয়েছে");
  };

  const handleToggleFav = (book: BookModel) => {
    const updated = toggleFavorite(book.path);
    setFavorites(new Set(updated));
    setAllBooks((prev) =>
      prev.map((b) =>
        b.path === book.path ? { ...b, isFavorite: updated.has(b.path) } : b
      )
    );
  };

  const confirmRemoveBook = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    await deleteBookBinary(target.path);
    const next = allBooks.filter((b) => b.path !== target.path);
    setAllBooks(next);
    saveCachedLibrary(next);
    setNoteTotals(getLibraryNoteTotals(next));
    showToast(`"${target.title}" লাইব্রেরি থেকে সরানো হয়েছে`);
  };

  const handleRestoreSamples = async () => {
    setIsImporting(true);
    setImportStatus("নমুনা বই প্রস্তুত করা হচ্ছে...");
    const { merged, addedCount } = await seedSampleLibrary(allBooks);
    const savedFavs = getFavorites();
    const updated = merged.map((b) => ({
      ...b,
      isFavorite: savedFavs.has(b.path),
    }));
    setFavorites(savedFavs);
    setAllBooks(updated);
    setNoteTotals(getLibraryNoteTotals(updated));
    setIsImporting(false);
    setImportStatus("");
    setShowInsights(false);
    showToast(
      addedCount > 0
        ? `${addedCount} টি নমুনা বই যুক্ত হয়েছে`
        : "সব নমুনা বই লাইব্রেরিতে আগে থেকেই রয়েছে"
    );
  };

  const handleExportAllNotes = () => {
    const sections = allBooks.map((b) => {
      const bms = getBookmarks(b.path).map((bm) =>
        b.format === "pdf"
          ? `${bm.label} (পৃষ্ঠা ${bm.page})`
          : `${bm.label} (অধ্যায় ${bm.page})`
      );
      let anns: string[] = [];
      if (b.format === "pdf") {
        const map = loadAnnotations(b.path);
        anns = Object.keys(map)
          .map(Number)
          .filter((p) => (map[p]?.length ?? 0) > 0)
          .sort((a, bPage) => a - bPage)
          .map((p) => {
            const list = map[p] ?? [];
            const hi = list.filter((s) => s.isHighlighter).length;
            const pen = list.filter((s) => !s.isHighlighter).length;
            return `পৃষ্ঠা ${p}: ${hi} টি হাইলাইট, ${pen} টি সাইন/নোট`;
          });
      } else {
        anns = getEpubNotes(b.path).map(
          (n) => `${n.chapterTitle}: ${n.text}`
        );
      }

      return formatStudyNotesMarkdown({
        title: b.title,
        author: b.author || b.folderName,
        bookmarks: bms,
        annotations: anns,
      });
    });

    const combined = sections.join("\n---\n\n") || "# পড়ুয়া স্টাডি নোট\n";
    triggerMarkdownDownload("porua-library-notes.md", combined);
    showToast("সম্পূর্ণ লাইব্রেরির নোট Markdown ফাইলে ডাউনলোড হয়েছে");
  };

  const handleOpenInsights = async () => {
    const env = await getReadingEnvironment();
    setEnvInfo(env);
    setNoteTotals(getLibraryNoteTotals(allBooks));
    setShowInsights(true);
  };

  const countForFilter = (id: LibraryFilter): number => {
    switch (id) {
      case "পিডিএফ":
        return counts.pdf;
      case "ইপাব":
        return counts.epub;
      case "সাম্প্রতিক":
        return counts.recent;
      case "প্রিয়":
        return counts.fav;
      case "সব":
      default:
        return counts.all;
    }
  };

  const spotlightRatio = spotlightBook ? getBookProgressRatio(spotlightBook) : 0;
  const spotlightPercent = Math.floor(spotlightRatio * 100);

  return (
    <div
      className="min-h-screen bg-[#F8FAFC] text-[#0F172A] transition-colors duration-200 dark:bg-[#0F172A] dark:text-slate-100"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) {
          void importFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Hidden inputs for real local file & folder picking */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.epub,application/pdf,application/epub+zip"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void importFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        accept=".pdf,.epub"
        className="hidden"
        {...({ webkitdirectory: "", directory: "" } as React.InputHTMLAttributes<HTMLInputElement>)}
        onChange={(e) => {
          if (e.target.files?.length) void importFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Drag & drop overlay */}
      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#0284C7]/20 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-[#0284C7] bg-white px-10 py-8 shadow-xl dark:bg-[#1E293B]">
            <Upload className="h-10 w-10 text-[#0284C7]" />
            <p className="text-base font-bold text-[#0284C7]">
              PDF বা EPUB ফাইল এখানে ছেড়ে দিন
            </p>
          </div>
        </div>
      )}

      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#F8FAFC]/90 backdrop-blur-md dark:border-white/10 dark:bg-[#0F172A]/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setActiveFilter("সব");
              setSelectedFolder(null);
              setSearchQuery("");
            }}
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7]"
          >
            <img
              src="/images/logo.png"
              alt=""
              className="h-8 w-8 rounded-lg object-cover shadow-sm"
            />
            <span className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-white">
              পড়ুয়া
            </span>
          </button>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav
            aria-label="লাইব্রেরি ফিল্টার"
            className="hidden items-center gap-6 md:flex"
          >
            {FILTER_LABELS.map((label) => {
              const active = activeFilter === label;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => setActiveFilter(label)}
                  className={`relative shrink-0 whitespace-nowrap py-1 text-sm transition-colors ${
                    active
                      ? "font-semibold text-[#0284C7] dark:text-[#38BDF8]"
                      : "font-medium text-slate-600 hover:text-[#0F172A] dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  {label}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-[#0284C7] dark:bg-[#38BDF8]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                setShowAddMenu((v) => !v);
                setShowSortMenu(false);
                setShowFolderMenu(false);
              }}
              aria-expanded={showAddMenu}
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-[#0284C7] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0369A1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] focus-visible:ring-offset-2 dark:bg-[#0284C7] dark:hover:bg-[#0369A1]"
            >
              <Plus className="h-4 w-4" />
              <span>বই যোগ করুন</span>
            </button>

            {showAddMenu && (
              <div className="absolute right-0 top-12 z-40 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl dark:border-white/10 dark:bg-[#1E293B]">
                {supportsDirectoryPicker && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddMenu(false);
                      void handleLinkAndScanFolder();
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-[#0F172A] transition hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-white/10"
                  >
                    <FolderOpen className="h-4 w-4 text-[#0284C7]" />
                    <span>ফোল্ডার লিঙ্ক ও সিঙ্ক</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowAddMenu(false);
                    folderInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-[#0F172A] transition hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-white/10"
                >
                  <FolderPlus className="h-4 w-4 text-[#0284C7]" />
                  <span>ফোল্ডার স্ক্যান করুন</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddMenu(false);
                    fileInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-[#0F172A] transition hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-white/10"
                >
                  <FilePlus2 className="h-4 w-4 text-[#10B981]" />
                  <span>PDF / EPUB ফাইল যোগ করুন</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6">
        {/* Importing Banner */}
        {isImporting && (
          <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-[#0284C7]/25 bg-[#0284C7]/10 px-4 py-2.5 text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8]">
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            <span className="truncate">
              {importStatus || "বই যুক্ত করা হচ্ছে..."}
            </span>
          </div>
        )}

        {/* Featured Continue Reading Hero Split */}
        {showSpotlight && spotlightBook && (
          <section
            aria-label="পড়া চালিয়ে যান"
            className="mb-8 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-white/10 dark:bg-[#1E293B]"
          >
            <div className="grid items-stretch md:grid-cols-[1.5fr_300px] lg:grid-cols-[1.65fr_360px]">
              <div className="flex flex-col justify-between p-5 sm:p-7 lg:p-8">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {spotlightBook.lastReadPage > 0
                      ? "পড়া চালিয়ে যান"
                      : "আপনার লাইব্রেরি থেকে নির্বাচিত"}
                    <span aria-hidden="true"> · </span>
                    <span className="uppercase">{spotlightBook.format}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{spotlightBook.folderName}</span>
                  </p>

                  <h1 className="mt-2 max-w-xl text-balance text-2xl font-bold leading-tight tracking-tight text-[#0F172A] dark:text-white sm:text-3xl">
                    {spotlightBook.title}
                  </h1>

                  {spotlightBook.author ? (
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
                      {spotlightBook.author}
                    </p>
                  ) : null}

                  <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    অফলাইন PDF ও EPUB পঠন, পুরো বইয়ে বাংলা ও ইংরেজি অনুসন্ধান,
                    বুকমার্ক, হাইলাইট এবং Markdown নোট এক্সপোর্ট — সবকিছু আপনার
                    ব্রাউজারেই সুরক্ষিত।
                  </p>
                </div>

                <div className="mt-5">
                  {spotlightBook.totalPages > 0 && (
                    <div className="mb-4 max-w-sm">
                      <div className="mb-1.5 flex items-center justify-between text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        <span>
                          {spotlightBook.format === "pdf" ? "পৃষ্ঠা" : "অধ্যায়"}{" "}
                          {Math.max(1, spotlightBook.lastReadPage)} /{" "}
                          {spotlightBook.totalPages}
                        </span>
                        <span className="font-semibold text-[#D97706] dark:text-[#FBBF24]">
                          {spotlightPercent}% সম্পন্ন
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
                        <div
                          className="h-full rounded-full bg-[#F59E0B] transition-all"
                          style={{
                            width: `${Math.max(
                              spotlightBook.lastReadPage > 0 ? 6 : 0,
                              spotlightPercent
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenBook(spotlightBook)}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#0284C7] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0369A1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] focus-visible:ring-offset-2"
                    >
                      <span>
                        {spotlightBook.lastReadPage > 0
                          ? "পড়া চালিয়ে যান"
                          : "পড়া শুরু করুন"}
                      </span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenInsights}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
                    >
                      <BarChart3 className="h-4 w-4 text-[#0284C7] dark:text-[#38BDF8]" />
                      <span>পঠন পরিসংখ্যান</span>
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onOpenBook(spotlightBook)}
                aria-label={`বই খুলুন: ${spotlightBook.title}`}
                className="relative h-52 w-full overflow-hidden bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0284C7] dark:bg-slate-800 sm:h-60 md:h-auto md:max-h-[300px]"
              >
                {spotlightBook.coverUrl || spotlightBook.coverDataUrl ? (
                  <img
                    src={spotlightBook.coverUrl || spotlightBook.coverDataUrl || ""}
                    alt={spotlightBook.title}
                    className="h-full w-full object-cover object-center transition-transform duration-500 hover:scale-[1.03]"
                    style={
                      spotlightBook.coverZoom
                        ? { transform: `scale(${spotlightBook.coverZoom})` }
                        : undefined
                    }
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[#0F172A] text-white">
                    <BookOpen className="h-14 w-14 opacity-70" />
                  </div>
                )}
              </button>
            </div>

            {/* Full-width quiet KPI strip */}
            <div className="grid grid-cols-2 divide-y divide-slate-200/80 border-t border-slate-200/80 sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-white/10 dark:border-white/10">
              {[
                { label: "মোট বই", value: counts.all },
                { label: "PDF বই", value: counts.pdf },
                { label: "EPUB বই", value: counts.epub },
                {
                  label: "বুকমার্ক ও নোট",
                  value: noteTotals.bookmarks + noteTotals.annotations,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-baseline justify-between px-5 py-3.5 sm:flex-col sm:justify-center sm:gap-0.5"
                >
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {item.label}
                  </span>
                  <span className="text-lg font-bold tabular-nums text-[#0F172A] dark:text-white">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Mobile / Device Storage Sync Panel */}
        <DeviceStoragePanel
          supportsDirectoryPicker={supportsDirectoryPicker}
          linkedFolders={linkedFolders}
          quota={storageQuota}
          isSyncing={isSyncingStorage || isImporting}
          onLinkAndScanFolder={() => void handleLinkAndScanFolder()}
          onSyncFolder={(folder) => void handleSyncExistingFolder(folder)}
          onUnlinkFolder={(id) => void handleUnlinkFolder(id)}
          onPickFiles={() => fileInputRef.current?.click()}
          onPickFolderFallback={() => folderInputRef.current?.click()}
        />

        {/* Mobile Filter Tabs */}
        <div className="no-scrollbar mb-4 flex items-center gap-1.5 overflow-x-auto pb-1 md:hidden">
          {FILTER_LABELS.map((label) => {
            const active = activeFilter === label;
            return (
              <button
                key={label}
                type="button"
                onClick={() => setActiveFilter(label)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs transition ${
                  active
                    ? "bg-[#0284C7] font-semibold text-white"
                    : "bg-slate-200/70 font-medium text-slate-700 dark:bg-white/10 dark:text-slate-200"
                }`}
              >
                {label} ({countForFilter(label)})
              </button>
            );
          })}
        </div>

        {/* Library Toolbar: Search + Folder + Sort + View + Theme + Insights */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label="বইয়ের নাম, লেখক বা ফোল্ডার দিয়ে খুঁজুন"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="বইয়ের নাম, লেখক বা ফোল্ডার দিয়ে খুঁজুন..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-9 text-sm text-[#0F172A] outline-none transition placeholder:text-slate-400 focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20 dark:border-white/12 dark:bg-[#1E293B] dark:text-white dark:placeholder:text-slate-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="সার্চ মুছুন"
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Folder Filter */}
            {folders.length > 0 && (
              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  aria-expanded={showFolderMenu}
                  onClick={() => {
                    setShowFolderMenu((v) => !v);
                    setShowSortMenu(false);
                    setShowAddMenu(false);
                  }}
                  className={`inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-medium transition ${
                    selectedFolder
                      ? "border-[#0284C7] bg-[#0284C7]/10 text-[#0284C7] dark:text-[#38BDF8]"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/12 dark:bg-[#1E293B] dark:text-slate-200 dark:hover:bg-white/5"
                  }`}
                >
                  <FolderOpen className="h-4 w-4" />
                  <span className="max-w-[140px] truncate">
                    {selectedFolder ?? "সব ফোল্ডার"}
                  </span>
                </button>
                {showFolderMenu && (
                  <div className="absolute left-0 top-11 z-40 max-h-64 w-56 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl dark:border-white/10 dark:bg-[#1E293B] sm:left-auto sm:right-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFolder(null);
                        setShowFolderMenu(false);
                      }}
                      className={`w-full px-3.5 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-white/10 ${
                        !selectedFolder
                          ? "font-bold text-[#0284C7] dark:text-[#38BDF8]"
                          : ""
                      }`}
                    >
                      সব ফোল্ডার
                    </button>
                    {folders.map((folder) => (
                      <button
                        key={folder}
                        type="button"
                        onClick={() => {
                          setSelectedFolder(folder);
                          setShowFolderMenu(false);
                        }}
                        className={`flex w-full items-center gap-2 truncate px-3.5 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-white/10 ${
                          selectedFolder === folder
                            ? "font-bold text-[#0284C7] dark:text-[#38BDF8]"
                            : ""
                        }`}
                      >
                        <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#0284C7]" />
                        <span className="truncate">{folder}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Sort Menu */}
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                aria-expanded={showSortMenu}
                aria-label="বই সাজান"
                onClick={() => {
                  setShowSortMenu((v) => !v);
                  setShowAddMenu(false);
                  setShowFolderMenu(false);
                }}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-white/12 dark:bg-[#1E293B] dark:text-slate-200 dark:hover:bg-white/5"
              >
                <ArrowUpDown className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <span className="hidden sm:inline">
                  {SORT_OPTIONS.find((o) => o.mode === sortMode)?.label}
                </span>
              </button>
              {showSortMenu && (
                <div className="absolute right-0 top-11 z-40 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl dark:border-white/10 dark:bg-[#1E293B]">
                  {SORT_OPTIONS.map((opt) => {
                    const active = sortMode === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => {
                          setSortModeState(opt.mode);
                          setLibrarySortMode(opt.mode);
                          setShowSortMenu(false);
                        }}
                        className={`flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs transition hover:bg-slate-100 dark:hover:bg-white/10 ${
                          active
                            ? "font-bold text-[#0284C7] dark:text-[#38BDF8]"
                            : "text-[#0F172A] dark:text-slate-100"
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            active
                              ? "bg-[#0284C7] dark:bg-[#38BDF8]"
                              : "border border-slate-400"
                          }`}
                        />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Grid / List segmented toggle */}
            <div className="flex h-10 items-center rounded-xl border border-slate-200 bg-white p-1 dark:border-white/12 dark:bg-[#1E293B]">
              <button
                type="button"
                aria-label="গ্রিড ভিউ"
                aria-pressed={isGridView}
                onClick={() => {
                  setGridViewState(true);
                  setIsGridView(true);
                }}
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
                  isGridView
                    ? "bg-[#0284C7]/12 text-[#0284C7] dark:bg-[#38BDF8]/15 dark:text-[#38BDF8]"
                    : "text-slate-400 hover:text-slate-700 dark:hover:text-white"
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="লিস্ট ভিউ"
                aria-pressed={!isGridView}
                onClick={() => {
                  setGridViewState(false);
                  setIsGridView(false);
                }}
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
                  !isGridView
                    ? "bg-[#0284C7]/12 text-[#0284C7] dark:bg-[#38BDF8]/15 dark:text-[#38BDF8]"
                    : "text-slate-400 hover:text-slate-700 dark:hover:text-white"
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>

            {/* Light / Dark UI theme switch */}
            <button
              type="button"
              onClick={onToggleUiTheme}
              aria-label={
                uiTheme === "dark" ? "লাইট থিমে যান" : "ডার্ক থিমে যান"
              }
              title={uiTheme === "dark" ? "লাইট থিম" : "ডার্ক থিম"}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-white/12 dark:bg-[#1E293B] dark:text-amber-400 dark:hover:bg-white/5"
            >
              {uiTheme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Section Heading */}
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-lg font-bold tracking-tight text-[#0F172A] dark:text-white">
            {activeFilter === "সব" ? "আপনার লাইব্রেরি" : activeFilter}
            {selectedFolder ? ` · ${selectedFolder}` : ""}
          </h2>
          <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {filteredBooks.length} টি বই
          </span>
        </div>

        {/* Books Grid / List / Empty */}
        {isLoading ? (
          <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3">
            <span className="h-8 w-8 animate-spin rounded-full border-3 border-[#0284C7] border-t-transparent" />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              বইয়ের তালিকা লোড হচ্ছে...
            </p>
          </div>
        ) : filteredBooks.length === 0 ? (
          <div className="flex min-h-[36vh] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-white/15 dark:bg-[#1E293B]/60">
            <BookOpen className="mb-3 h-12 w-12 text-slate-300 dark:text-slate-600" />
            <h3 className="text-base font-bold">কোনো বই খুঁজে পাওয়া যায়নি</h3>
            <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
              {searchQuery || selectedFolder || activeFilter !== "সব"
                ? "আপনার বর্তমান ফিল্টার বা সার্চের সাথে মিলে এমন কোনো বই নেই।"
                : "আপনার ডিভাইস থেকে PDF বা EPUB ফাইল যোগ করুন অথবা নমুনা বইগুলো পুনরায় ফিরিয়ে আনুন।"}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {(searchQuery || selectedFolder || activeFilter !== "সব") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedFolder(null);
                    setActiveFilter("সব");
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold transition hover:bg-slate-50 dark:border-white/15 dark:hover:bg-white/5"
                >
                  ফিল্টার রিসেট করুন
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0284C7] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0369A1]"
              >
                <FilePlus2 className="h-4 w-4" />
                <span>ফাইল নির্বাচন করুন</span>
              </button>
              {allBooks.length === 0 && (
                <button
                  type="button"
                  onClick={() => void handleRestoreSamples()}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#0284C7] px-4 py-2 text-sm font-semibold text-[#0284C7] transition hover:bg-[#0284C7]/5 dark:text-[#38BDF8]"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>নমুনা বই যোগ করুন</span>
                </button>
              )}
            </div>
          </div>
        ) : isGridView ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {filteredBooks.map((book) => (
              <BookCard
                key={book.path}
                book={book}
                isGrid
                onOpen={() => onOpenBook(book)}
                onToggleFavorite={() => handleToggleFav(book)}
                onRemove={() => setPendingDelete(book)}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filteredBooks.map((book) => (
              <BookCard
                key={book.path}
                book={book}
                isGrid={false}
                onOpen={() => onOpenBook(book)}
                onToggleFavorite={() => handleToggleFav(book)}
                onRemove={() => setPendingDelete(book)}
              />
            ))}
          </div>
        )}

        {/* Quiet Footer */}
        <footer className="mt-14 flex flex-col items-center justify-between gap-3 border-t border-slate-200/80 pt-6 text-xs text-slate-500 sm:flex-row dark:border-white/10 dark:text-slate-400">
          <p>পড়ুয়া — অফলাইন PDF ও EPUB লাইব্রেরি</p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleExportAllNotes}
              className="font-medium hover:text-[#0284C7] dark:hover:text-[#38BDF8]"
            >
              সব নোট ডাউনলোড (.md)
            </button>
            <button
              type="button"
              onClick={handleOpenInsights}
              className="font-medium hover:text-[#0284C7] dark:hover:text-[#38BDF8]"
            >
              পরিসংখ্যান ও ইঞ্জিন
            </button>
          </div>
        </footer>
      </main>

      {/* Safe Remove Book Confirmation Modal */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={() => setPendingDelete(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-dialog-title"
            className="w-full max-w-sm rounded-2xl bg-white p-6 text-[#0F172A] shadow-2xl dark:bg-[#1E293B] dark:text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="delete-dialog-title" className="text-base font-bold">
              বইটি লাইব্রেরি থেকে সরাতে চান?
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              &quot;{pendingDelete.title}&quot; ({formatBookSize(pendingDelete.sizeBytes)})
              আপনার ব্রাউজারের অফলাইন স্টোরেজ থেকে সরানো হবে।
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="rounded-xl px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={() => void confirmRemoveBook()}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700"
              >
                সরিয়ে ফেলুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reading Insights & Polyglot Engine Modal */}
      {showInsights && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setShowInsights(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="insights-dialog-title"
            className="w-full max-w-md rounded-t-2xl bg-white p-6 text-[#0F172A] shadow-2xl dark:bg-[#1E293B] dark:text-white sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-[#0284C7]" />
                <h2 id="insights-dialog-title" className="text-base font-bold">
                  লাইব্রেরি পরিসংখ্যান ও ইঞ্জিন
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowInsights(false)}
                aria-label="বন্ধ করুন"
                className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                { label: "মোট বই", value: counts.all },
                { label: "PDF / EPUB", value: `${counts.pdf} / ${counts.epub}` },
                { label: "পড়া শুরু", value: counts.recent },
                { label: "প্রিয় তালিকা", value: counts.fav },
                { label: "বুকমার্ক", value: noteTotals.bookmarks },
                { label: "নোট ও হাইলাইট", value: noteTotals.annotations },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-slate-200 px-3 py-2.5 dark:border-white/10"
                >
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {stat.label}
                  </p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums">
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleExportAllNotes}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0284C7] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0369A1]"
              >
                <Download className="h-4 w-4" />
                <span>সব নোট ডাউনলোড (.md)</span>
              </button>
              <button
                type="button"
                onClick={() => void handleRestoreSamples()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold transition hover:bg-slate-50 dark:border-white/15 dark:hover:bg-white/5"
              >
                <RotateCcw className="h-4 w-4" />
                <span>নমুনা বই যোগ করুন</span>
              </button>
            </div>

            <hr className="my-4 border-slate-200 dark:border-white/10" />

            <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
              <p>Text & Search Engine: {RUST_ENGINE_LABEL}</p>
              <p>Ink & Prefetch Engine: {CPP_ENGINE_LABEL}</p>
              {envInfo && (
                <p className="text-slate-500 dark:text-slate-400">
                  Web Bridge: {envInfo.platform}
                  {envInfo.batteryPercent !== null
                    ? ` · ব্যাটারি: ${envInfo.batteryPercent}%`
                    : ""}
                  {envInfo.deviceMemoryGb !== null
                    ? ` · মেমরি: ${envInfo.deviceMemoryGb} GB`
                    : ""}
                  {` · Wake Lock: ${envInfo.wakeLockSupported ? "সচল" : "অসমর্থিত"}`}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-xs font-semibold text-white shadow-lg dark:bg-white dark:text-[#0F172A]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
