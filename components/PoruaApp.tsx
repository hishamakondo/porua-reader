"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { getUiThemeMode, setUiThemeMode } from "@/lib/storage";
import type { BookModel, UiThemeMode } from "@/lib/types";
import EpubReaderScreen from "./EpubReaderScreen";
import HomeScreen from "./HomeScreen";
import PdfReaderScreen from "./PdfReaderScreen";

export default function PoruaApp() {
  const [activeBook, setActiveBook] = useState<BookModel | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [uiTheme, setUiTheme] = useState<UiThemeMode>("light");

  useEffect(() => {
    const initial = getUiThemeMode();
    setUiTheme(initial);
    document.documentElement.classList.toggle("dark", initial === "dark");
  }, []);

  const handleToggleUiTheme = () => {
    setUiTheme((prev) => {
      const next: UiThemeMode = prev === "dark" ? "light" : "dark";
      setUiThemeMode(next);
      document.documentElement.classList.toggle("dark", next === "dark");
      return next;
    });
  };

  const handleCloseBook = () => {
    setActiveBook(null);
    setRefreshToken((t) => t + 1);
  };

  return (
    <AnimatePresence mode="wait">
      {!activeBook ? (
        <motion.div
          key="home"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          <HomeScreen
            refreshToken={refreshToken}
            uiTheme={uiTheme}
            onToggleUiTheme={handleToggleUiTheme}
            onOpenBook={(book) => setActiveBook(book)}
          />
        </motion.div>
      ) : activeBook.format === "epub" ? (
        <motion.div
          key={`epub-${activeBook.id}`}
          initial={{ opacity: 0, x: 14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 14 }}
          transition={{ duration: 0.18 }}
        >
          <EpubReaderScreen book={activeBook} onBack={handleCloseBook} />
        </motion.div>
      ) : (
        <motion.div
          key={`pdf-${activeBook.id}`}
          initial={{ opacity: 0, x: 14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 14 }}
          transition={{ duration: 0.18 }}
        >
          <PdfReaderScreen book={activeBook} onBack={handleCloseBook} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
