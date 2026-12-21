import 'package:flutter_test/flutter_test.dart';
import 'package:porua/services/polyglot_engine_service.dart';

void main() {
  group('PolyglotEngineService', () {
    test('analyzeText counts Bengali and English words accurately', () {
      const sample = 'বাংলা ভাষায় পড়ুয়া অ্যাপ। দ্রুত পড়ার জন্য তৈরি।\n\nSecond line with four words.';
      final stats = PolyglotEngineService.analyzeText(sample, wordsPerMinute: 180);

      expect(stats.paragraphs, 2);
      expect(stats.words, 13);
      expect(stats.chars, greaterThan(45));
      expect(stats.readingMinutes, 1);
    });

    test('searchEpubChapters finds matching chapters and safe snippets', () {
      final chapters = [
        (
          title: 'প্রথম অধ্যায়',
          content: 'বাংলাদেশের ইতিহাস ও ঐতিহ্য সমৃদ্ধ। পড়ুয়া অ্যাপে বই পড়া সহজ।'
        ),
        (
          title: 'দ্বিতীয় অধ্যায়',
          content: 'এখানে কোনো মিল নেই।'
        ),
        (
          title: 'Third Chapter',
          content: 'Rust core search engine works reliably inside Flutter.'
        ),
      ];

      final bnHits = PolyglotEngineService.searchEpubChapters(chapters, 'পড়ুয়া');
      expect(bnHits.length, 1);
      expect(bnHits.first.chapterIndex, 0);
      expect(bnHits.first.matchCount, 1);
      expect(bnHits.first.snippet, contains('পড়ুয়া'));

      final enHits = PolyglotEngineService.searchEpubChapters(chapters, 'RUST');
      expect(enHits.length, 1);
      expect(enHits.first.chapterIndex, 2);
    });

    test('fingerprint returns deterministic 16-char hex digest', () {
      final h1 = PolyglotEngineService.fingerprint('/books/porua.epub');
      final h2 = PolyglotEngineService.fingerprint('/books/porua.epub');
      final h3 = PolyglotEngineService.fingerprint('/books/other.epub');

      expect(h1.length, 16);
      expect(h1, equals(h2));
      expect(h1, isNot(equals(h3)));
    });

    test('formatStudyNotesMarkdown builds structured Markdown', () {
      final md = PolyglotEngineService.formatStudyNotesMarkdown(
        title: 'বাংলা সাহিত্য',
        author: 'ড. এনামুল হক',
        bookmarks: ['অধ্যায় ১ (পৃষ্ঠা ১)'],
        annotations: ['পৃষ্ঠা ১২: ২ টি হাইলাইট'],
      );

      expect(md, contains('# বাংলা সাহিত্য'));
      expect(md, contains('**লেখক:** ড. এনামুল হক'));
      expect(md, contains('অধ্যায় ১ (পৃষ্ঠা ১)'));
      expect(md, contains('পৃষ্ঠা ১২: ২ টি হাইলাইট'));
    });

    test('simplifyStroke prunes colinear jitter and preserves corners', () {
      final pts = <Offset>[
        const Offset(0, 0),
        const Offset(25, 0.2),
        const Offset(50, 0.1),
        const Offset(100, 0),
        const Offset(100, 80),
      ];

      final simplified = PolyglotEngineService.simplifyStroke(pts, epsilon: 1.5);
      expect(simplified.length, 3);
      expect(simplified.first, const Offset(0, 0));
      expect(simplified[1], const Offset(100, 0));
      expect(simplified.last, const Offset(100, 80));
    });

    test('hitTestStroke detects midpoint hits along long line segments', () {
      final stroke = <Offset>[
        const Offset(0, 0),
        const Offset(100, 0),
      ];

      expect(
        PolyglotEngineService.hitTestStroke(stroke, const Offset(50, 5), maxDistance: 10),
        isTrue,
      );
      expect(
        PolyglotEngineService.hitTestStroke(stroke, const Offset(50, 25), maxDistance: 10),
        isFalse,
      );
    });

    test('computePrefetchWindow adapts for normal and low memory', () {
      final normal = PolyglotEngineService.computePrefetchWindow(5, 20, lowMemory: false);
      expect(normal.startPage, 3);
      expect(normal.endPage, 8);

      final lowMem = PolyglotEngineService.computePrefetchWindow(5, 20, lowMemory: true);
      expect(lowMem.startPage, 4);
      expect(lowMem.endPage, 6);
    });
  });
}
