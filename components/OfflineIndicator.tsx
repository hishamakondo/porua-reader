"use client";

import React, { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

export default function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white shadow-lg dark:bg-amber-500 dark:text-[#0F172A]"
    >
      <WifiOff className="h-3.5 w-3.5" />
      <span>অফলাইন মোড — সংরক্ষিত বইগুলো স্বাভাবিকভাবেই পড়তে পারবেন</span>
    </div>
  );
}
