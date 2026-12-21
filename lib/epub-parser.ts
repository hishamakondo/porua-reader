import JSZip from "jszip";
import type { EpubBookData, EpubChapter } from "./types";

function normalizeZipPath(dir: string, href: string): string {
  const cleanHref = decodeURIComponent(href.split("#")[0].split("?")[0]);
  const combined = dir && dir !== "." ? `${dir}/${cleanHref}` : cleanHref;
  const parts = combined.replace(/\\/g, "/").split("/");
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join("/");
}

function dirname(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx === -1 ? "" : normalized.slice(0, idx);
}

function basename(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx === -1 ? normalized : normalized.slice(idx + 1);
}

function findZipFile(zip: JSZip, targetPath: string): JSZip.JSZipObject | null {
  const direct = zip.file(targetPath);
  if (direct) return direct;

  const lower = targetPath.toLowerCase();
  const baseLower = basename(targetPath).toLowerCase();

  let suffixMatch: JSZip.JSZipObject | null = null;
  for (const [name, obj] of Object.entries(zip.files)) {
    if (obj.dir) continue;
    const nameLower = name.replace(/\\/g, "/").toLowerCase();
    if (nameLower === lower) return obj;
    if (!suffixMatch && nameLower.endsWith(baseLower)) {
      suffixMatch = obj;
    }
  }
  return suffixMatch;
}

function getElementsByLocalName(doc: Document | Element, localName: string): Element[] {
  const results: Element[] = [];
  const all = doc.getElementsByTagName("*");
  const target = localName.toLowerCase();
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName?.toLowerCase() === target || el.tagName.toLowerCase() === target) {
      results.push(el);
    }
  }
  return results;
}

function guessImageMime(path: string, declaredMime?: string): string {
  if (declaredMime && declaredMime.startsWith("image/")) return declaredMime;
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  return "image/jpeg";
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Browser-side EPUB parser (mirrors lib/services/epub_service.dart).
 */
export async function parseEpubBuffer(
  buffer: ArrayBuffer,
  fallbackTitle: string
): Promise<EpubBookData> {
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();

  // 1. Locate META-INF/container.xml
  const containerFile = findZipFile(zip, "META-INF/container.xml");
  if (!containerFile) {
    throw new Error("Invalid EPUB: META-INF/container.xml not found");
  }

  const containerXmlStr = await containerFile.async("string");
  const containerDoc = parser.parseFromString(containerXmlStr, "application/xml");
  const rootfileEl = getElementsByLocalName(containerDoc, "rootfile")[0];
  const opfPath = rootfileEl?.getAttribute("full-path") ?? "content.opf";

  const opfFile = findZipFile(zip, opfPath);
  if (!opfFile) {
    throw new Error(`Invalid EPUB: OPF file not found at ${opfPath}`);
  }

  const opfDir = dirname(opfPath);
  const opfXmlStr = await opfFile.async("string");
  const opfDoc = parser.parseFromString(opfXmlStr, "application/xml");

  // 2. Metadata
  const titleEl = getElementsByLocalName(opfDoc, "title")[0];
  const creatorEl = getElementsByLocalName(opfDoc, "creator")[0];
  const title = titleEl?.textContent?.trim() || fallbackTitle;
  const author = creatorEl?.textContent?.trim() || "অজানা লেখক";

  // 3. Manifest
  const manifest = new Map<
    string,
    { href: string; mediaType: string; properties: string }
  >();
  for (const item of getElementsByLocalName(opfDoc, "item")) {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    const mediaType = item.getAttribute("media-type") ?? "";
    const properties = item.getAttribute("properties") ?? "";
    if (id && href) {
      manifest.set(id, { href, mediaType, properties });
    }
  }

  // 4. Cover image (Methods A, B, C)
  let coverHref: string | null = null;
  let coverMime: string | undefined;

  for (const entry of manifest.values()) {
    if (entry.properties.includes("cover-image")) {
      coverHref = entry.href;
      coverMime = entry.mediaType;
      break;
    }
  }

  if (!coverHref) {
    for (const meta of getElementsByLocalName(opfDoc, "meta")) {
      if (meta.getAttribute("name") === "cover") {
        const coverId = meta.getAttribute("content");
        const found = coverId ? manifest.get(coverId) : undefined;
        if (found) {
          coverHref = found.href;
          coverMime = found.mediaType;
          break;
        }
      }
    }
  }

  if (!coverHref) {
    for (const [id, entry] of manifest.entries()) {
      if (
        id.toLowerCase().includes("cover") &&
        entry.mediaType.startsWith("image/")
      ) {
        coverHref = entry.href;
        coverMime = entry.mediaType;
        break;
      }
    }
  }

  let coverDataUrl: string | null = null;
  if (coverHref) {
    const normalizedCoverPath = normalizeZipPath(opfDir, coverHref);
    const coverFile = findZipFile(zip, normalizedCoverPath);
    if (coverFile) {
      const bytes = await coverFile.async("uint8array");
      const mime = guessImageMime(normalizedCoverPath, coverMime);
      coverDataUrl = `data:${mime};base64,${uint8ToBase64(bytes)}`;
    }
  }

  // 5. Chapters from spine
  const chapters: EpubChapter[] = [];
  let chapterIdx = 1;
  for (const itemref of getElementsByLocalName(opfDoc, "itemref")) {
    const idref = itemref.getAttribute("idref");
    if (!idref) continue;
    const item = manifest.get(idref);
    if (!item) continue;

    const normalizedChapterPath = normalizeZipPath(opfDir, item.href);
    const chapterFile = findZipFile(zip, normalizedChapterPath);
    if (!chapterFile) continue;

    const rawHtml = await chapterFile.async("string");
    const doc = parser.parseFromString(rawHtml, "text/html");

    const headingText = doc
      .querySelector("h1, h2, h3, title")
      ?.textContent?.trim();
    const chapterTitle =
      headingText && headingText.length > 0 ? headingText : `অধ্যায় ${chapterIdx}`;

    const paragraphs: string[] = [];
    const normTitle = chapterTitle.replace(/\s+/g, " ").trim().toLowerCase();
    let skippedTitleHeading = false;
    if (doc.body) {
      for (const child of Array.from(doc.body.children)) {
        const tag = child.tagName.toLowerCase();
        if (tag === "script" || tag === "style") continue;
        const text = child.textContent?.replace(/\s+/g, " ").trim() ?? "";
        if (text.length === 0) continue;
        if (
          !skippedTitleHeading &&
          (tag === "h1" || tag === "h2" || tag === "h3") &&
          text.toLowerCase() === normTitle
        ) {
          skippedTitleHeading = true;
          continue;
        }
        paragraphs.push(text);
      }
    }

    const cleanText =
      paragraphs.length > 0
        ? paragraphs.join("\n\n")
        : doc.body?.textContent?.replace(/\s+/g, " ").trim() ?? "";

    if (cleanText.length > 0) {
      chapters.push({
        id: idref,
        title: chapterTitle,
        content: cleanText,
      });
      chapterIdx++;
    }
  }

  return {
    title,
    author,
    chapters,
    coverDataUrl,
  };
}

/**
 * Extracts only the cover image data URL from an EPUB file buffer.
 */
export async function extractEpubCoverFromBuffer(
  buffer: ArrayBuffer
): Promise<string | null> {
  try {
    const parsed = await parseEpubBuffer(buffer, "");
    return parsed.coverDataUrl ?? null;
  } catch {
    return null;
  }
}
