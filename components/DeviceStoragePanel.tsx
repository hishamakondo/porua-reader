"use client";

import React from "react";
import {
  FilePlus2,
  FolderOpen,
  FolderPlus,
  HardDrive,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  formatStorageBytes,
  type LinkedFolderRecord,
  type StorageQuotaInfo,
} from "@/lib/device-storage";
import { toBengaliDigits } from "@/lib/types";
import PWAInstallButton from "./PWAInstallButton";

interface DeviceStoragePanelProps {
  supportsDirectoryPicker: boolean;
  linkedFolders: LinkedFolderRecord[];
  quota: StorageQuotaInfo | null;
  isSyncing: boolean;
  onLinkAndScanFolder: () => void;
  onSyncFolder: (folder: LinkedFolderRecord) => void;
  onUnlinkFolder: (folderId: string) => void;
  onPickFiles: () => void;
  onPickFolderFallback: () => void;
}

export default function DeviceStoragePanel({
  supportsDirectoryPicker,
  linkedFolders,
  quota,
  isSyncing,
  onLinkAndScanFolder,
  onSyncFolder,
  onUnlinkFolder,
  onPickFiles,
  onPickFolderFallback,
}: DeviceStoragePanelProps) {
  const usageLabel = quota
    ? `${formatStorageBytes(quota.usageBytes)} ব্যবহৃত`
    : null;
  const quotaLabel =
    quota && quota.quotaBytes > 0
      ? `${formatStorageBytes(quota.quotaBytes)} বরাদ্দ`
      : null;

  return (
    <section
      aria-label="মোবাইল ও ডিভাইস স্টোরেজ সিঙ্ক"
      className="mb-7 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5 dark:border-white/10 dark:bg-[#1E293B]"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Clear Explanation + Real Quota */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <HardDrive className="h-4 w-4 shrink-0 text-[#0284C7] dark:text-[#38BDF8]" />
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
              ডিভাইস ও মোবাইল স্টোরেজ থেকে বই পড়ুন
            </h2>
            {quota?.persisted && (
              <span className="text-[11px] font-semibold text-[#059669] dark:text-[#34D399]">
                · স্থায়ী স্টোরেজ সচল
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            ফোন বা কম্পিউটারের <strong className="font-semibold">Download</strong> বা{" "}
            <strong className="font-semibold">Books</strong> ফোল্ডার একবার
            নির্বাচন করলে সব PDF ও EPUB সরাসরি পড়ুয়া লাইব্রেরিতে যুক্ত হয়ে অফলাইনে
            সংরক্ষিত থাকবে।
          </p>
          {usageLabel && (
            <p className="mt-1.5 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              অফলাইন স্টোরেজ: {usageLabel}
              {quotaLabel ? ` / ${quotaLabel}` : ""}
            </p>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {supportsDirectoryPicker ? (
            <button
              type="button"
              disabled={isSyncing}
              onClick={onLinkAndScanFolder}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-[#0284C7] px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0369A1] disabled:opacity-60"
            >
              <FolderPlus className="h-4 w-4" />
              <span>ফোল্ডার লিঙ্ক ও সিঙ্ক</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isSyncing}
              onClick={onPickFolderFallback}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-[#0284C7] px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0369A1] disabled:opacity-60"
            >
              <FolderPlus className="h-4 w-4" />
              <span>ফোল্ডার স্ক্যান করুন</span>
            </button>
          )}

          <button
            type="button"
            disabled={isSyncing}
            onClick={onPickFiles}
            className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-white/15 dark:bg-transparent dark:text-slate-200 dark:hover:bg-white/5"
          >
            <FilePlus2 className="h-4 w-4 text-[#10B981]" />
            <span>PDF / EPUB নির্বাচন করুন</span>
          </button>

          <PWAInstallButton />
        </div>
      </div>

      {/* Linked Folders List */}
      {linkedFolders.length > 0 && (
        <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200/80 dark:divide-white/10 dark:border-white/10">
          {linkedFolders.map((folder) => {
            const syncTime = new Date(folder.lastSyncedAt).toLocaleTimeString(
              "bn-BD",
              { hour: "2-digit", minute: "2-digit" }
            );
            return (
              <div
                key={folder.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FolderOpen className="h-4 w-4 shrink-0 text-[#0284C7] dark:text-[#38BDF8]" />
                  <span className="truncate font-semibold text-[#0F172A] dark:text-white">
                    {folder.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
                    ({toBengaliDigits(folder.fileCount)} টি বই · শেষ সিঙ্ক {syncTime})
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => onSyncFolder(folder)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] transition hover:bg-[#0284C7]/10 disabled:opacity-50 dark:border-white/15 dark:text-[#38BDF8]"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isSyncing ? "animate-spin" : ""}`}
                    />
                    <span>পুনরায় সিঙ্ক</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSyncing}
                    aria-label={`ফোল্ডার লিঙ্ক সরান: ${folder.name}`}
                    onClick={() => onUnlinkFolder(folder.id)}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
