import type { PDFDocumentProxy } from "pdfjs-dist";

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

export async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((mod) => {
      if (typeof window !== "undefined" && mod.GlobalWorkerOptions) {
        mod.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      }
      return mod;
    });
  }
  return pdfjsPromise;
}

export async function loadPdfDocument(
  buffer: ArrayBuffer
): Promise<PDFDocumentProxy> {
  const pdfjs = await getPdfJs();
  // Clone buffer so pdfjs worker transfer doesn't detach the caller's copy
  const copy = buffer.slice(0);
  const task = pdfjs.getDocument({ data: copy });
  return task.promise;
}

/**
 * Renders page 1 of a PDF into a compact JPEG data URL for library cover thumbnails.
 */
export async function generatePdfCoverThumbnail(
  buffer: ArrayBuffer
): Promise<string | null> {
  try {
    const pdfDoc = await loadPdfDocument(buffer);
    const page = await pdfDoc.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetWidth = 320;
    const scale = targetWidth / Math.max(1, baseViewport.width);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      await pdfDoc.destroy();
      return null;
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
    }).promise;

    const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
    await pdfDoc.destroy();
    return dataUrl;
  } catch {
    return null;
  }
}

export interface PdfSearchHit {
  pageNumber: number;
  snippet: string;
}

/**
 * Searches text across every page of a loaded PDF document.
 */
export async function searchPdfDocument(
  pdfDoc: PDFDocumentProxy,
  query: string
): Promise<PdfSearchHit[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const qLower = trimmed.toLowerCase();
  const hits: PdfSearchHit[] = [];

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const textContent = await page.getTextContent();
    const pageText = textContent.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ");
    const lower = pageText.toLowerCase();

    let from = 0;
    while (from < lower.length) {
      const idx = lower.indexOf(qLower, from);
      if (idx === -1) break;
      const start = Math.max(0, idx - 28);
      const end = Math.min(pageText.length, idx + qLower.length + 36);
      const snippet = pageText.slice(start, end).replace(/\s+/g, " ").trim();
      hits.push({
        pageNumber: p,
        snippet: `${start > 0 ? "..." : ""}${snippet}${end < pageText.length ? "..." : ""}`,
      });
      from = idx + Math.max(1, qLower.length);
      if (hits.length >= 200) return hits;
    }
  }
  return hits;
}
