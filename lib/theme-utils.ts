import type { AppReadingTheme } from "./types";

export interface ThemePalette {
  bg: string;
  text: string;
  textMuted: string;
  toolbarBg: string;
  toolbarText: string;
  toolbarBorder: string;
  isDarkSurface: boolean;
}

export function getReadingThemePalette(theme: AppReadingTheme): ThemePalette {
  switch (theme) {
    case "oled":
      return {
        bg: "#000000",
        text: "#E2E8F0",
        textMuted: "rgba(226, 232, 240, 0.6)",
        toolbarBg: "#0A0A0A",
        toolbarText: "#FFFFFF",
        toolbarBorder: "rgba(255, 255, 255, 0.1)",
        isDarkSurface: true,
      };
    case "dark":
      return {
        bg: "#121212",
        text: "#CBD5E1",
        textMuted: "rgba(203, 213, 225, 0.62)",
        toolbarBg: "#1E293B",
        toolbarText: "#FFFFFF",
        toolbarBorder: "rgba(255, 255, 255, 0.12)",
        isDarkSurface: true,
      };
    case "sepia":
      return {
        bg: "#FBF0D9",
        text: "#33200E",
        textMuted: "rgba(51, 32, 14, 0.65)",
        toolbarBg: "#EFE2C6",
        toolbarText: "#452B14",
        toolbarBorder: "rgba(69, 43, 20, 0.15)",
        isDarkSurface: false,
      };
    case "light":
    default:
      return {
        bg: "#F8FAFC",
        text: "#0F172A",
        textMuted: "rgba(15, 23, 42, 0.6)",
        toolbarBg: "#FFFFFF",
        toolbarText: "#0F172A",
        toolbarBorder: "#E2E8F0",
        isDarkSurface: false,
      };
  }
}

export const THEME_OPTIONS: Array<{
  id: AppReadingTheme;
  label: string;
  shortLabel: string;
}> = [
  { id: "light", label: "লাইট থিম (স্বাভাবিক)", shortLabel: "লাইট থিম" },
  { id: "sepia", label: "সেপিয়া থিম (চোখের আরাম)", shortLabel: "সেপিয়া থিম" },
  { id: "dark", label: "ডার্ক থিম (রাত)", shortLabel: "ডার্ক থিম" },
  { id: "oled", label: "অ্যামোলেড ব্ল্যাক", shortLabel: "অ্যামোলেড ব্ল্যাক" },
];
