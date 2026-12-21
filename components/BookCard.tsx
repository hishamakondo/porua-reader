"use client";

import { BookOpen, FileText, Heart, Trash2 } from "lucide-react";
import {
  formatBookSize,
  getBookProgressRatio,
  type BookModel,
} from "@/lib/types";

const PLACEHOLDER_COLORS = [
  "#1E293B",
  "#0F766E",
  "#3730A3",
  "#831843",
  "#14532D",
];

function hashCode(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

interface BookCardProps {
  book: BookModel;
  isGrid: boolean;
  onOpen: () => void;
  onToggleFavorite: () => void;
  onRemove?: () => void;
}

export default function BookCard({
  book,
  isGrid,
  onOpen,
  onToggleFavorite,
  onRemove,
}: BookCardProps) {
  const progress = getBookProgressRatio(book);
  const progressPercent = Math.floor(progress * 100);
  const isPdf = book.format === "pdf";
  const bgHex = PLACEHOLDER_COLORS[hashCode(book.title) % PLACEHOLDER_COLORS.length];
  const coverSrc = book.coverUrl || book.coverDataUrl || null;
  const coverScale = book.coverZoom ?? 1;

  const renderCover = () => {
    if (coverSrc) {
      return (
        <div className="h-full w-full transition-transform duration-300 group-hover:scale-[1.04]">
          <img
            src={coverSrc}
            alt={book.title}
            className="h-full w-full object-cover"
            style={
              coverScale !== 1 ? { transform: `scale(${coverScale})` } : undefined
            }
            referrerPolicy="no-referrer"
          />
        </div>
      );
    }

    return (
      <div
        className="flex h-full w-full flex-col items-center justify-center p-4 text-center text-white"
        style={{
          background: `linear-gradient(145deg, ${bgHex} 0%, ${bgHex}d9 100%)`,
        }}
      >
        {isPdf ? (
          <FileText className="mb-2 h-8 w-8 opacity-85" />
        ) : (
          <BookOpen className="mb-2 h-8 w-8 opacity-85" />
        )}
        <p className="line-clamp-2 text-xs font-semibold leading-snug">
          {book.title}
        </p>
      </div>
    );
  };

  if (isGrid) {
    return (
      <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0284C7]/40 hover:shadow-lg dark:border-white/10 dark:bg-[#1E293B]">
        {/* Cover + sibling action buttons */}
        <div className="relative aspect-[3/4] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={onOpen}
            aria-label={`বই খুলুন: ${book.title}`}
            className="block h-full w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0284C7]"
          >
            {renderCover()}
          </button>

          {/* Format corner label */}
          <span
            className={`pointer-events-none absolute left-2.5 top-2.5 rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white shadow-sm ${
              isPdf ? "bg-[#EF4444]" : "bg-[#10B981]"
            }`}
          >
            {book.format.toUpperCase()}
          </span>

          {/* Top-right controls */}
          <div className="absolute right-2 top-2 flex items-center gap-1">
            {onRemove && (
              <button
                type="button"
                aria-label={`লাইব্রেরি থেকে সরান: ${book.title}`}
                title="লাইব্রেরি থেকে সরান"
                onClick={onRemove}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white/95 opacity-0 backdrop-blur-sm transition hover:bg-red-600 focus-visible:opacity-100 group-hover:opacity-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              aria-label={
                book.isFavorite
                  ? `প্রিয় তালিকা থেকে সরান: ${book.title}`
                  : `প্রিয় তালিকায় যোগ করুন: ${book.title}`
              }
              onClick={onToggleFavorite}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-black/40 backdrop-blur-sm transition hover:bg-black/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Heart
                className={`h-4 w-4 ${
                  book.isFavorite
                    ? "fill-[#EF4444] text-[#EF4444]"
                    : "text-white"
                }`}
              />
            </button>
          </div>

          {/* Reading progress bar */}
          {book.lastReadPage > 0 && book.totalPages > 0 && (
            <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-1 bg-black/35">
              <div
                className="h-full bg-[#F59E0B] transition-all"
                style={{ width: `${Math.max(4, progressPercent)}%` }}
              />
            </div>
          )}
        </div>

        {/* Metadata: clean unboxed typography */}
        <button
          type="button"
          onClick={onOpen}
          className="flex flex-1 flex-col justify-between p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0284C7]"
        >
          <div>
            <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug text-[#0F172A] dark:text-white">
              {book.title}
            </h3>
            {book.author ? (
              <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                {book.author}
              </p>
            ) : null}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            <span className="truncate font-medium text-[#0284C7] dark:text-[#38BDF8]">
              {book.folderName}
            </span>
            <span className="shrink-0">
              {book.lastReadPage > 0 ? (
                <span className="font-semibold text-[#D97706] dark:text-[#FBBF24]">
                  {progressPercent}% পড়া
                </span>
              ) : (
                formatBookSize(book.sizeBytes)
              )}
            </span>
          </div>
        </button>
      </article>
    );
  }

  // List view row
  return (
    <article className="group flex items-center gap-4 rounded-2xl border border-slate-200/90 bg-white p-3 transition hover:border-[#0284C7]/40 hover:shadow-md dark:border-white/10 dark:bg-[#1E293B]">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`বই খুলুন: ${book.title}`}
        className="relative h-[84px] w-[60px] shrink-0 overflow-hidden rounded-lg bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] dark:bg-slate-800"
      >
        {renderCover()}
        {book.lastReadPage > 0 && book.totalPages > 0 && (
          <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[3px] bg-black/30">
            <div
              className="h-full bg-[#F59E0B]"
              style={{ width: `${Math.max(4, progressPercent)}%` }}
            />
          </div>
        )}
      </button>

      <button
        type="button"
        onClick={onOpen}
        className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7]"
      >
        <h3 className="line-clamp-1 text-[15px] font-semibold text-[#0F172A] dark:text-white">
          {book.title}
        </h3>
        {book.author ? (
          <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
            {book.author}
          </p>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
          <span
            className={`font-bold ${
              isPdf
                ? "text-[#DC2626] dark:text-[#F87171]"
                : "text-[#059669] dark:text-[#34D399]"
            }`}
          >
            {book.format.toUpperCase()}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-medium text-[#0284C7] dark:text-[#38BDF8]">
            {book.folderName}
          </span>
          <span aria-hidden="true">·</span>
          <span>{formatBookSize(book.sizeBytes)}</span>
          {book.lastReadPage > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#D97706] dark:text-[#FBBF24]">
                পাতা {book.lastReadPage}/{book.totalPages} ({progressPercent}%)
              </span>
            </>
          )}
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-1">
        {onRemove && (
          <button
            type="button"
            aria-label={`লাইব্রেরি থেকে সরান: ${book.title}`}
            title="লাইব্রেরি থেকে সরান"
            onClick={onRemove}
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          aria-label={
            book.isFavorite
              ? `প্রিয় তালিকা থেকে সরান: ${book.title}`
              : `প্রিয় তালিকায় যোগ করুন: ${book.title}`
          }
          onClick={onToggleFavorite}
          className="flex h-10 w-10 items-center justify-center rounded-full transition hover:bg-slate-100 dark:hover:bg-white/10"
        >
          <Heart
            className={`h-5 w-5 ${
              book.isFavorite
                ? "fill-[#EF4444] text-[#EF4444]"
                : "text-slate-400 dark:text-white/40"
            }`}
          />
        </button>
      </div>
    </article>
  );
}
