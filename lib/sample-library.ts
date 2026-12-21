import JSZip from "jszip";
import { fnv1a64Hex } from "./polyglot-engine";
import type { BookModel } from "./types";

interface SampleChapter {
  id: string;
  title: string;
  paragraphs: string[];
}

interface SampleEpubSpec {
  path: string;
  title: string;
  author: string;
  folderName: string;
  coverUrl: string;
  coverZoom?: number;
  modifiedOffsetMs: number;
  chapters: SampleChapter[];
}

const SAMPLE_EPUBS: SampleEpubSpec[] = [
  {
    path: "সাহিত্য ও সংস্কৃতি/bangla-sahityer-alokdhara.epub",
    title: "বাংলা সাহিত্যের আলোকধারা",
    author: "পড়ুয়া সম্পাদকীয় সংগ্রহ",
    folderName: "সাহিত্য ও সংস্কৃতি",
    coverUrl: "/images/covers/bangla-literature.jpg",
    coverZoom: 1.14,
    modifiedOffsetMs: 1000 * 60 * 60 * 2,
    chapters: [
      {
        id: "ch1",
        title: "প্রথম অধ্যায়: নদীর তীরে শব্দের জন্ম",
        paragraphs: [
          "বাংলার নদীর ঢেউয়ের মতোই বাংলা সাহিত্যের ছন্দ কখনো স্থির থাকে না। পলিমাটির এই দেশে গান, কবিতা ও গদ্যের ভেতর মানুষ তার প্রতিদিনের সুখ-দুঃখ, বর্ষার মেঘ আর হেমন্তের নবান্নের গল্প লিখে রেখেছে।",
          "পুঁথির পাতা থেকে শুরু করে আধুনিক মুদ্রিত বই—প্রতিটি যুগেই পাঠকের কল্পনা লেখকের ভাষাকে নতুন অর্থ দিয়েছে। একটি ভালো বই শুধু তথ্য দেয় না, বরং ধীরে পড়ার অভ্যাস গড়ে তোলে এবং চিন্তার পরিসর বাড়ায়।",
          "সন্ধ্যার শান্ত আলোয় যখন কোনো বইয়ের প্রথম পৃষ্ঠা খোলা হয়, তখন চারপাশের কোলাহল মিলিয়ে যায়। পড়ুয়া তৈরি হয়েছে সেই নির্মল ও মনোযোগী পাঠের অভিজ্ঞতাকে ধরে রাখার জন্য।",
        ],
      },
      {
        id: "ch2",
        title: "দ্বিতীয় অধ্যায়: প্রান্তিক টীকা ও পাঠকের সংলাপ",
        paragraphs: [
          "একটি বই তখনই সত্যিকার অর্থে নিজের হয়ে ওঠে, যখন পাঠক তার পাতায় গুরুত্বপূর্ণ বাক্যগুলো চিহ্নিত করে এবং নিজের ভাবনাগুলো টুকে রাখে। প্রান্তে লেখা ছোট একটি নোট বহুদিন পর আবার পড়লে মনে হয় যেন পুরনো বন্ধুর সাথে দেখা হলো।",
          "ডিজিটাল যুগেও এই সংলাপ থেমে থাকে না। হাইলাইট, বুকমার্ক ও মার্জিন নোট পাঠককে শুধু মনে রাখতেই সাহায্য করে না, বরং লেখকের যুক্তিকে নতুনভাবে যাচাই করার সুযোগ করে দেয়।",
          "গবেষণার সময় প্রতিটি অধ্যায় থেকে মূল ভাবনাগুলো সংক্ষিপ্ত করে Markdown নোটে সংরক্ষণ করলে পরবর্তীতে প্রবন্ধ বা আলোচনা প্রস্তুত করা অনেক সহজ হয়।",
        ],
      },
      {
        id: "ch3",
        title: "তৃতীয় অধ্যায়: আলো, অক্ষর ও চোখের আরাম",
        paragraphs: [
          "দীর্ঘ সময় পর্দায় পড়ার সময় অক্ষরের আকার, লাইনের মাঝের দূরত্ব এবং পটভূমির রঙ আমাদের মনোযোগে গভীর প্রভাব ফেলে। সেপিয়া বা ডার্ক থিম রাতের বেলায় চোখের ক্লান্তি কমায়।",
          "সঠিক টাইপোগ্রাফি পাঠককে অক্ষর থেকে সরে গিয়ে ভাবনার জগতে প্রবেশ করতে সাহায্য করে। তাই ফন্ট সাইজ ও লাইন স্পেসিং নিজের চোখের স্বাচ্ছন্দ্য অনুযায়ী সাজিয়ে নেওয়া জরুরি।",
          "পড়া শেষে অজানা কোনো শব্দ বা উদ্ধৃতি খুঁজতে পুরো বইয়ে দ্রুত অনুসন্ধান করা গেলে পাঠের ছন্দ বজায় থাকে।",
        ],
      },
      {
        id: "ch4",
        title: "চতুর্থ অধ্যায়: একটি নিজস্ব লাইব্রেরির স্বপ্ন",
        paragraphs: [
          "নিজস্ব লাইব্রেরি মানে কেবল বইয়ের সংখ্যা নয়, বরং সময়ের সাথে গড়ে ওঠা নিজের চিন্তার মানচিত্র। যে বইটি আপনি আজ অর্ধেক পড়ে রেখেছেন, কয়েক মাস পর সেখানেই আবার ফিরে আসা যায়।",
          "অফলাইনে সংরক্ষিত বইয়ের সবচেয়ে বড় সুবিধা হলো—যেকোনো ভ্রমণে বা ইন্টারনেট ছাড়াই আপনার প্রিয় বইগুলো হাতের নাগালে থাকে।",
          "প্রতিদিন মাত্র বিশ মিনিট মনোযোগ দিয়ে পড়লেই বছরে বহু অসাধারণ বই শেষ করা সম্ভব। শুরু করুন একটি অধ্যায় দিয়ে।",
        ],
      },
    ],
  },
  {
    path: "Study Guides/focus-and-deep-reading.epub",
    title: "Focus & Deep Reading",
    author: "Porua Editorial Press",
    folderName: "Study Guides",
    coverUrl: "/images/covers/deep-reading.jpg",
    coverZoom: 1.24,
    modifiedOffsetMs: 1000 * 60 * 60 * 24,
    chapters: [
      {
        id: "ch1",
        title: "Chapter 1: Why Quiet Reading Still Matters",
        paragraphs: [
          "Modern reading is constantly interrupted by notifications, tabs, and infinite feeds. Deep reading requires a different posture: deliberate silence, steady pacing, and room for an idea to unfold across pages.",
          "When you sit with a long-form essay or chapter without checking a feed, your working memory stops juggling fragments and begins linking arguments across paragraphs. That shift turns passive scanning into durable comprehension.",
          "Even twenty uninterrupted minutes each morning builds a surprisingly strong reading habit over a single season.",
        ],
      },
      {
        id: "ch2",
        title: "Chapter 2: The Craft of Marginalia",
        paragraphs: [
          "Active readers leave gentle footprints. A brief bookmark marks where a surprising turn occurred, while a concise note captures why a sentence resonated in that moment.",
          "Avoid highlighting entire paragraphs. Instead, mark the single verb, claim, or definition that anchors the author's point, then paraphrase it in your own words in the notes drawer.",
          "Exporting your study notes to Markdown keeps your reading insights portable, searchable, and ready for future writing or review.",
        ],
      },
      {
        id: "ch3",
        title: "Chapter 3: Designing a Comfortable Reading Surface",
        paragraphs: [
          "Typography is quiet hospitality. A generous line height around 1.6 to 1.8 gives your eyes a clear track back to the left margin, while a comfortable measure between 60 and 75 characters prevents fatigue.",
          "Match your theme to your room light: crisp light paper during daylight, warm sepia in late afternoon, and dark or OLED black when reading after dusk.",
          "When a reader forgets the interface and remembers only the passage, the tool has done its job.",
        ],
      },
      {
        id: "ch4",
        title: "Chapter 4: Returning to Books Across Years",
        paragraphs: [
          "A personal library grows richer every time you revisit a volume. Passages you underlined three years ago often reveal how much your questions and perspective have evolved.",
          "Keep books organized in clear folders, mark favorites deliberately, and track your steady progress rather than rushing toward an arbitrary page count.",
          "Read slowly, note honestly, and let good books stay close at hand.",
        ],
      },
    ],
  },
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function buildSampleEpubBuffer(spec: SampleEpubSpec): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  const manifestItems = spec.chapters
    .map(
      (ch) =>
        `    <item id="${ch.id}" href="${ch.id}.xhtml" media-type="application/xhtml+xml"/>`
    )
    .join("\n");

  const spineItems = spec.chapters
    .map((ch) => `    <itemref idref="${ch.id}"/>`)
    .join("\n");

  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">porua:${escapeXml(fnv1a64Hex(spec.path))}</dc:identifier>
    <dc:title>${escapeXml(spec.title)}</dc:title>
    <dc:creator>${escapeXml(spec.author)}</dc:creator>
    <dc:language>bn</dc:language>
  </metadata>
  <manifest>
${manifestItems}
  </manifest>
  <spine>
${spineItems}
  </spine>
</package>`
  );

  for (const ch of spec.chapters) {
    const body = ch.paragraphs
      .map((p) => `    <p>${escapeXml(p)}</p>`)
      .join("\n");
    zip.file(
      `OEBPS/${ch.id}.xhtml`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head>
    <title>${escapeXml(ch.title)}</title>
  </head>
  <body>
    <h1>${escapeXml(ch.title)}</h1>
${body}
  </body>
</html>`
    );
  }

  return zip.generateAsync({ type: "arraybuffer" });
}

// ===================================================
// Minimal valid PDF 1.4 Generator (pure TypeScript)
// ===================================================

function pdfEscapeText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

interface PdfPageSpec {
  kicker: string;
  heading: string;
  paragraphs: string[];
  footerNote: string;
}

const SAMPLE_PDF_PAGES: PdfPageSpec[] = [
  {
    kicker: "DESIGN ESSAYS  /  CHAPTER 01",
    heading: "Field Notes on Typography",
    paragraphs: [
      "Typography gives silent structure to written thought. Before a reader decodes",
      "a single sentence, the eye measures line length, margin breathing room, and",
      "the gentle rhythm separating headings from running prose.",
      "",
      "On a printed page or a calibrated screen, the finest type decisions rarely",
      "announce themselves. Instead, they remove friction so the reader can stay",
      "immersed in an argument, story, or technical proof without fatigue.",
      "",
      "Key principles for long-form readability:",
      "  1. Keep measure comfortable: 60 to 75 characters per line.",
      "  2. Match leading to measure: 1.5x to 1.75x for sustained reading.",
      "  3. Reserve strong contrast for headings, actions, and active navigation.",
    ],
    footerNote: "Porua Reader Sample Edition  -  Try highlighting or searching this page.",
  },
  {
    kicker: "DESIGN ESSAYS  /  CHAPTER 02",
    heading: "Proportion, Grids & White Space",
    paragraphs: [
      "Empty space is not wasted space; it is the container that grants clarity to",
      "every paragraph and diagram. Generous outer margins cushion text away from",
      "the edge of the viewport and invite calm, focused reading.",
      "",
      "Swiss modernist book designers showed that a simple modular grid lets titles,",
      "footnotes, side annotations, and figures share a unified visual tempo.",
      "Consistent alignment quietly communicates reliability and editorial care.",
      "",
      "When annotating PDF pages, leave crisp visual markers beside key claims.",
      "You can test the highlighter, pen, and segment-accurate eraser directly on",
      "this document using the Annotate button in the bottom toolbar.",
    ],
    footerNote: "Every stroke is simplified with the Douglas-Peucker algorithm.",
  },
  {
    kicker: "DESIGN ESSAYS  /  CHAPTER 03",
    heading: "Light, Sepia & Nocturnal Reading",
    paragraphs: [
      "A reading surface should adapt to the hour of the day. Crisp off-white",
      "paper excels under bright daylight. Warm sepia softens glare during late",
      "afternoon sessions, while inverted dark and OLED themes preserve eye",
      "comfort during evening study.",
      "",
      "Switch themes anytime from the Palette menu in the top bar. Combine your",
      "chosen theme with the Night Dimmer overlay inside Display Settings to dial",
      "in comfortable brightness without leaving your current page.",
    ],
    footerNote: "Try searching for the word 'sepia' or 'grid' using the Search icon.",
  },
  {
    kicker: "DESIGN ESSAYS  /  CHAPTER 04",
    heading: "Portable Notes & Offline Libraries",
    paragraphs: [
      "Your library belongs close at hand. Every PDF and EPUB imported into Porua",
      "stays persisted locally in IndexedDB inside your browser, alongside reading",
      "progress, bookmarks, and per-page ink annotations.",
      "",
      "When you finish studying a chapter, open the Study Notes sheet to jump",
      "between annotated pages or export a clean Markdown summary of your bookmarks",
      "and highlights ready to paste into any notebook.",
      "",
      "Happy reading. Add your own PDF or EPUB files anytime via the + button",
      "or by dragging them directly onto the library screen.",
    ],
    footerNote: "End of sample monograph  -  Field Notes on Typography.",
  },
];

export function buildSamplePdfBytes(): Uint8Array {
  const pageWidth = 612;
  const pageHeight = 792;
  const objects: string[] = [];

  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  // Reserve 1 = Catalog, 2 = Pages, 3 = Regular Font, 4 = Bold Font
  addObj(""); // placeholder 1
  addObj(""); // placeholder 2
  const fontRegularId = addObj(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
  );
  const fontBoldId = addObj(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"
  );

  const pageIds: number[] = [];

  SAMPLE_PDF_PAGES.forEach((pg, index) => {
    const cmds: string[] = [];

    // Subtle accent bar at top
    cmds.push("0.008 0.518 0.78 rg");
    cmds.push(`56 ${pageHeight - 58} 56 3 re f`);

    // Kicker
    cmds.push("0.39 0.45 0.55 rg");
    cmds.push(`BT /F2 9 Tf 56 ${pageHeight - 82} Td (${pdfEscapeText(pg.kicker)}) Tj ET`);

    // Heading
    cmds.push("0.06 0.09 0.16 rg");
    cmds.push(`BT /F2 26 Tf 56 ${pageHeight - 122} Td (${pdfEscapeText(pg.heading)}) Tj ET`);

    // Hairline divider
    cmds.push("0.88 0.91 0.94 RG 0.8 w");
    cmds.push(`56 ${pageHeight - 140} m ${pageWidth - 56} ${pageHeight - 140} l S`);

    // Body text
    cmds.push("0.12 0.16 0.23 rg");
    let y = pageHeight - 182;
    for (const line of pg.paragraphs) {
      if (line.length === 0) {
        y -= 14;
        continue;
      }
      cmds.push(`BT /F1 12.5 Tf 56 ${y} Td (${pdfEscapeText(line)}) Tj ET`);
      y -= 21;
    }

    // Footer rule & page number
    cmds.push("0.88 0.91 0.94 RG 0.6 w");
    cmds.push(`56 76 m ${pageWidth - 56} 76 l S`);
    cmds.push("0.39 0.45 0.55 rg");
    cmds.push(`BT /F1 9.5 Tf 56 56 Td (${pdfEscapeText(pg.footerNote)}) Tj ET`);
    cmds.push(
      `BT /F2 9.5 Tf ${pageWidth - 96} 56 Td (${pdfEscapeText(
        `Page ${index + 1} / ${SAMPLE_PDF_PAGES.length}`
      )}) Tj ET`
    );

    const stream = cmds.join("\n");
    const contentId = addObj(
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
    );
    const pageId = addObj(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  });

  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(" ")}] /Count ${pageIds.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];

  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const encoder = new TextEncoder();
  return encoder.encode(pdf);
}

export interface BuiltSampleBook {
  book: BookModel;
  binary: ArrayBuffer;
}

export async function buildSampleBooks(): Promise<BuiltSampleBook[]> {
  const now = Date.now();
  const results: BuiltSampleBook[] = [];

  for (const spec of SAMPLE_EPUBS) {
    const buffer = await buildSampleEpubBuffer(spec);
    results.push({
      binary: buffer,
      book: {
        id: fnv1a64Hex(spec.path),
        title: spec.title,
        author: spec.author,
        path: spec.path,
        folderName: spec.folderName,
        sizeBytes: buffer.byteLength,
        modifiedAt: now - spec.modifiedOffsetMs,
        format: "epub",
        coverUrl: spec.coverUrl,
        coverZoom: spec.coverZoom,
        lastReadPage: 0,
        totalPages: spec.chapters.length,
        lastReadAt: null,
        isFavorite: spec.path.includes("bangla-sahityer-alokdhara"),
        isSample: true,
      },
    });
  }

  const pdfBytes = buildSamplePdfBytes();
  const pdfBuffer = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength
  ) as ArrayBuffer;
  const pdfPath = "Design Essays/field-notes-on-typography.pdf";

  results.push({
    binary: pdfBuffer,
    book: {
      id: fnv1a64Hex(pdfPath),
      title: "Field Notes on Typography",
      author: "Porua Design Monograph",
      path: pdfPath,
      folderName: "Design Essays",
      sizeBytes: pdfBuffer.byteLength,
      modifiedAt: now - 1000 * 60 * 60 * 5,
      format: "pdf",
      coverUrl: "/images/covers/typography-pdf.jpg",
      coverZoom: 1.24,
      lastReadPage: 1,
      totalPages: SAMPLE_PDF_PAGES.length,
      lastReadAt: now - 1000 * 60 * 30,
      isFavorite: false,
      isSample: true,
    },
  });

  return results;
}
