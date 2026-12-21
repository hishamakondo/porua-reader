import type { ReadingEnvironment } from "./types";

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

interface NavigatorWithExtras extends Navigator {
  deviceMemory?: number;
  getBattery?: () => Promise<{ level: number }>;
}

let activeWakeLock: WakeLockSentinelLike | null = null;

export async function setKeepScreenOn(keepOn: boolean): Promise<boolean> {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as NavigatorWithExtras;
  if (!nav.wakeLock) return false;

  try {
    if (keepOn) {
      if (!activeWakeLock) {
        activeWakeLock = await nav.wakeLock.request("screen");
      }
      return true;
    } else if (activeWakeLock) {
      await activeWakeLock.release();
      activeWakeLock = null;
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function getReadingEnvironment(): Promise<ReadingEnvironment> {
  if (typeof navigator === "undefined") {
    return {
      platform: "Server",
      batteryPercent: null,
      deviceMemoryGb: null,
      wakeLockSupported: false,
      online: true,
    };
  }
  const nav = navigator as NavigatorWithExtras;
  let batteryPercent: number | null = null;
  if (typeof nav.getBattery === "function") {
    try {
      const battery = await nav.getBattery();
      batteryPercent = Math.round(battery.level * 100);
    } catch {
      batteryPercent = null;
    }
  }

  return {
    platform: nav.platform || "Web Browser",
    batteryPercent,
    deviceMemoryGb: typeof nav.deviceMemory === "number" ? nav.deviceMemory : null,
    wakeLockSupported: Boolean(nav.wakeLock),
    online: nav.onLine,
  };
}

export async function shareStudyNotes(
  title: string,
  content: string
): Promise<"shared" | "copied" | "failed"> {
  if (typeof navigator === "undefined") return "failed";

  let copied = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(content);
      copied = true;
    }
  } catch {
    copied = false;
  }

  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text: content });
      return "shared";
    } catch {
      // User canceled or unsupported
    }
  }

  return copied ? "copied" : "failed";
}
