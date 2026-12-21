"use client";

import { Moon, SlidersHorizontal, Sun, X } from "lucide-react";

interface DisplaySettingsModalProps {
  open: boolean;
  accentColor: string;
  brightness: number; // -1 = auto, 0.25..1.0
  screenDimLevel: number; // 0..0.75
  keepScreenOn: boolean;
  volumeKeyPaging: boolean;
  onClose: () => void;
  onChangeBrightness: (val: number) => void;
  onChangeDimLevel: (val: number) => void;
  onToggleKeepScreenOn: (val: boolean) => void;
  onToggleVolumeKeyPaging: (val: boolean) => void;
}

export default function DisplaySettingsModal({
  open,
  accentColor,
  brightness,
  screenDimLevel,
  keepScreenOn,
  volumeKeyPaging,
  onClose,
  onChangeBrightness,
  onChangeDimLevel,
  onToggleKeepScreenOn,
  onToggleVolumeKeyPaging,
}: DisplaySettingsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-2xl bg-white p-5 text-[#0F172A] shadow-2xl dark:bg-[#1E293B] dark:text-white sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5" style={{ color: accentColor }} />
            <h2 className="text-base font-bold">স্ক্রিন ও ডিসপ্লে সেটিংস</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="rounded-full p-1.5 text-slate-500 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Screen Brightness */}
        <div className="mb-4">
          <div className="mb-1.5 flex items-center justify-between text-[13px]">
            <span className="font-semibold">স্ক্রিন ব্রাইটনেস:</span>
            <span className="font-bold tabular-nums" style={{ color: accentColor }}>
              {brightness < 0 ? "সিস্টেম স্বয়ংক্রিয়" : `${Math.round(brightness * 100)}%`}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Sun className="h-4 w-4 text-slate-400" />
            <input
              type="range"
              min={0.25}
              max={1}
              step={0.05}
              value={brightness < 0 ? 1 : brightness}
              onChange={(e) => onChangeBrightness(Number(e.target.value))}
              className="flex-1 accent-[#0284C7]"
              style={{ accentColor }}
            />
            <button
              type="button"
              onClick={() => onChangeBrightness(-1)}
              className="rounded-md px-2 py-1 text-[11px] font-semibold transition hover:bg-slate-100 dark:hover:bg-white/10"
              style={{ color: accentColor }}
            >
              অটো
            </button>
          </div>
        </div>

        <hr className="my-3 border-slate-200 dark:border-white/10" />

        {/* Night Dimmer */}
        <div className="mb-4">
          <div className="mb-1.5 flex items-center justify-between text-[13px]">
            <span className="font-semibold">
              নাইট ডিমার (চোখের সুরক্ষার জন্য বাড়তি অন্ধকার):
            </span>
            {screenDimLevel > 0 && (
              <button
                type="button"
                onClick={() => onChangeDimLevel(0)}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400"
              >
                রিসেট
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <Sun className="h-4 w-4 text-slate-400" />
            <input
              type="range"
              min={0}
              max={0.75}
              step={0.05}
              value={screenDimLevel}
              onChange={(e) => onChangeDimLevel(Number(e.target.value))}
              className="flex-1 accent-indigo-500"
            />
            <Moon className="h-4 w-4 text-indigo-500" />
          </div>
        </div>

        <hr className="my-3 border-slate-200 dark:border-white/10" />

        {/* Keep screen on */}
        <label className="mb-3 flex cursor-pointer items-center justify-between gap-3 py-1">
          <div>
            <p className="text-[13px] font-semibold">
              পড়ার সময় স্ক্রিন সর্বদা সচল রাখুন
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              বই পড়ার মাঝে স্ক্রিন বন্ধ হওয়া ঠেকাবে (Wake Lock)
            </p>
          </div>
          <input
            type="checkbox"
            checked={keepScreenOn}
            onChange={(e) => onToggleKeepScreenOn(e.target.checked)}
            className="h-4 w-4 rounded accent-[#10B981]"
          />
        </label>

        {/* Keyboard / volume key paging */}
        <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
          <div>
            <p className="text-[13px] font-semibold">
              অ্যারো / পেজ বাটন দিয়ে পাতা উল্টানো
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              কীবোর্ডের Up/Down বা Left/Right বাটনে আগের বা পরের পাতা
            </p>
          </div>
          <input
            type="checkbox"
            checked={volumeKeyPaging}
            onChange={(e) => onToggleVolumeKeyPaging(e.target.checked)}
            className="h-4 w-4 rounded"
            style={{ accentColor }}
          />
        </label>
      </div>
    </div>
  );
}
