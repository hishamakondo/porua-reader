import type {
  BookModel,
  LibraryFilter,
  LibrarySortMode,
} from "./types";

export interface LibraryCounts {
  all: number;
  pdf: number;
  epub: number;
  recent: number;
  fav: number;
}

export function extractFolders(books: BookModel[]): string[] {
  const set = new Set<string>();
  for (const b of books) {
    if (b.folderName.trim()) set.add(b.folderName);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function computeLibraryCounts(books: BookModel[]): LibraryCounts {
  return {
    all: books.length,
    pdf: books.filter((b) => b.format === "pdf").length,
    epub: books.filter((b) => b.format === "epub").length,
    recent: books.filter((b) => b.lastReadPage > 0).length,
    fav: books.filter((b) => b.isFavorite).length,
  };
}

export function filterAndSortBooks(params: {
  books: BookModel[];
  filter: LibraryFilter;
  selectedFolder: string | null;
  searchQuery: string;
  sortMode: LibrarySortMode;
}): BookModel[] {
  let results = [...params.books];

  if (params.selectedFolder) {
    results = results.filter((b) => b.folderName === params.selectedFolder);
  }

  switch (params.filter) {
    case "পিডিএফ":
      results = results.filter((b) => b.format === "pdf");
      break;
    case "ইপাব":
      results = results.filter((b) => b.format === "epub");
      break;
    case "প্রিয়":
      results = results.filter((b) => b.isFavorite);
      break;
    case "সাম্প্রতিক":
      results = results.filter((b) => b.lastReadPage > 0);
      break;
    case "সব":
    default:
      break;
  }

  const q = params.searchQuery.trim().toLowerCase();
  if (q.length > 0) {
    results = results.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.folderName.toLowerCase().includes(q) ||
        (b.author?.toLowerCase().includes(q) ?? false)
    );
  }

  if (params.filter === "সাম্প্রতিক" && params.sortMode === "recent_file") {
    results.sort((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0));
  } else {
    switch (params.sortMode) {
      case "recent_read":
        results.sort((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0));
        break;
      case "title_asc":
        results.sort((a, b) =>
          a.title.toLowerCase().localeCompare(b.title.toLowerCase())
        );
        break;
      case "size_desc":
        results.sort((a, b) => b.sizeBytes - a.sizeBytes);
        break;
      case "recent_file":
      default:
        results.sort((a, b) => b.modifiedAt - a.modifiedAt);
        break;
    }
  }

  return results;
}

export function pickContinueReadingBook(books: BookModel[]): BookModel | null {
  const started = books.filter((b) => b.lastReadPage > 0);
  if (started.length === 0) return books[0] ?? null;
  return [...started].sort(
    (a, b) => (b.lastReadAt ?? b.modifiedAt) - (a.lastReadAt ?? a.modifiedAt)
  )[0];
}
