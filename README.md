# পড়ুয়া (Porua Reader)

অফলাইন-ফার্স্ট **PDF ও EPUB** বুক রিডার — **Next.js 15**, **React 19**, **TypeScript**, **Tailwind CSS v4**, `pdfjs-dist`, এবং `jszip` দিয়ে নির্মিত।

## মূল ফিচারসমূহ
- **লাইব্রেরি হোম স্ক্রিন (`components/HomeScreen.tsx`):** স্থানীয় PDF ও EPUB ফাইল/ফোল্ডার ইমপোর্ট, ড্র্যাগ-অ্যান্ড-ড্রপ, IndexedDB অফলাইন স্টোরেজ, কভার থাম্বনেইল জেনারেটর, গ্রিড/লিস্ট ভিউ, নাম/ফোল্ডার সার্চ, ফিল্টার চিপ (`সব`, `পিডিএফ`, `ইপাব`, `সাম্প্রতিক`, `প্রিয়`), ফোল্ডার ফিল্টার, সর্টিং ও লাইব্রেরি পরিসংখ্যান।
- **EPUB রিডার (`components/EpubReaderScreen.tsx`):** JSZip ও DOMParser ভিত্তিক EPUB পার্সিং, সূচিপত্র ড্রয়ার, পুরো বইয়ে বাংলা ও ইংরেজি শব্দ অনুসন্ধান, অধ্যায়ভিত্তিক শব্দ/পঠন-সময় বিশ্লেষণ, বুকমার্ক, ফন্ট সাইজ ও লাইন স্পেসিং সেটিংস, এবং ৪টি পঠন থিম (`লাইট`, `সেপিয়া`, `ডার্ক`, `অ্যামোলেড ব্ল্যাক`)।
- **PDF রিডার ও অ্যানোটেশন (`components/PdfReaderScreen.tsx`, `components/DrawingCanvas.tsx`):** অফলাইন `pdf.worker.min.mjs` সহ `pdfjs-dist` রেন্ডারিং, অ্যাডাপ্টিভ প্রিফেচ উইন্ডো, ডকুমেন্ট সার্চ, জুম কন্ট্রোল, কালার ফিল্টার, Douglas-Peucker স্ট্রোক সিম্প্লিফিকেশন, সেগমেন্ট-নির্ভুল ইরেজার, আনডু/ক্লিয়ার, এবং Markdown স্টাডি নোট এক্সপোর্ট/শেয়ার।
- **পলিগ্লট ইঞ্জিন প্যারিটি (`lib/polyglot-engine.ts`):** মূল Rust (`analyzeTextStats`, `searchEpubChapters`, `fnv1a64Hex`, `formatStudyNotesMarkdown`) ও C++17 (`simplifyStroke`, `hitTestStroke`, `computePrefetchWindow`) অ্যালগরিদমের সম্পূর্ণ TypeScript পোর্ট।

## ডেভেলপমেন্ট ও বিল্ড
```bash
npm install
npm run dev
npm run build
npm run lint
```
