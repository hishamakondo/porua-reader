import 'dart:convert';
import 'dart:ffi';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui';

import 'package:ffi/ffi.dart';

class ReadingAnalytics {
  final int words;
  final int chars;
  final int paragraphs;
  final int readingMinutes;

  const ReadingAnalytics({
    required this.words,
    required this.chars,
    required this.paragraphs,
    required this.readingMinutes,
  });
}

class EpubSearchHit {
  final int chapterIndex;
  final String chapterTitle;
  final int matchCount;
  final String snippet;

  const EpubSearchHit({
    required this.chapterIndex,
    required this.chapterTitle,
    required this.matchCount,
    required this.snippet,
  });
}

// Rust C-ABI typedefs
typedef _RustVersionNative = Pointer<Utf8> Function();
typedef _RustVersionDart = Pointer<Utf8> Function();

typedef _RustFreeStrNative = Void Function(Pointer<Utf8> ptr);
typedef _RustFreeStrDart = void Function(Pointer<Utf8> ptr);

typedef _RustAnalyzeNative = Pointer<Utf8> Function(Pointer<Utf8> text, Int32 wpm);
typedef _RustAnalyzeDart = Pointer<Utf8> Function(Pointer<Utf8> text, int wpm);

typedef _RustSearchNative = Pointer<Utf8> Function(
  Pointer<Utf8> chapters,
  Pointer<Utf8> query,
  Int32 maxResults,
);
typedef _RustSearchDart = Pointer<Utf8> Function(
  Pointer<Utf8> chapters,
  Pointer<Utf8> query,
  int maxResults,
);

typedef _RustFingerprintNative = Pointer<Utf8> Function(Pointer<Utf8> input);
typedef _RustFingerprintDart = Pointer<Utf8> Function(Pointer<Utf8> input);

typedef _RustNotesMarkdownNative = Pointer<Utf8> Function(
  Pointer<Utf8> title,
  Pointer<Utf8> author,
  Pointer<Utf8> bookmarks,
  Pointer<Utf8> annotations,
);
typedef _RustNotesMarkdownDart = Pointer<Utf8> Function(
  Pointer<Utf8> title,
  Pointer<Utf8> author,
  Pointer<Utf8> bookmarks,
  Pointer<Utf8> annotations,
);

// C++ C-ABI typedefs
typedef _CppVersionNative = Pointer<Utf8> Function();
typedef _CppVersionDart = Pointer<Utf8> Function();

typedef _CppSimplifyNative = Int32 Function(
  Pointer<Double> xyPairs,
  Int32 pointCount,
  Double epsilon,
  Pointer<Pointer<Double>> outXyPairs,
  Pointer<Int32> outPointCount,
);
typedef _CppSimplifyDart = int Function(
  Pointer<Double> xyPairs,
  int pointCount,
  double epsilon,
  Pointer<Pointer<Double>> outXyPairs,
  Pointer<Int32> outPointCount,
);

typedef _CppFreeBufNative = Void Function(Pointer<Double> buffer);
typedef _CppFreeBufDart = void Function(Pointer<Double> buffer);

typedef _CppHitTestNative = Int32 Function(
  Pointer<Double> xyPairs,
  Int32 pointCount,
  Double testX,
  Double testY,
  Double maxDistance,
);
typedef _CppHitTestDart = int Function(
  Pointer<Double> xyPairs,
  int pointCount,
  double testX,
  double testY,
  double maxDistance,
);

typedef _CppPrefetchNative = Void Function(
  Int32 currentPage,
  Int32 totalPages,
  Int32 lowMemory,
  Pointer<Int32> outStart,
  Pointer<Int32> outEnd,
);
typedef _CppPrefetchDart = void Function(
  int currentPage,
  int totalPages,
  int lowMemory,
  Pointer<Int32> outStart,
  Pointer<Int32> outEnd,
);

/// Polyglot native FFI service bridging Dart/Flutter to the compiled Rust (`porua_core`)
/// and C++17 (`porua_native_cpp`) shared libraries, with deterministic pure-Dart fallbacks.
class PolyglotEngineService {
  PolyglotEngineService._();

  static final PolyglotEngineService instance = PolyglotEngineService._();

  static bool _initialized = false;

  static DynamicLibrary? _rustLib;
  static _RustVersionDart? _rustVersion;
  static _RustFreeStrDart? _rustFreeString;
  static _RustAnalyzeDart? _rustAnalyzeText;
  static _RustSearchDart? _rustSearchChapters;
  static _RustFingerprintDart? _rustFingerprint;
  static _RustNotesMarkdownDart? _rustFormatNotes;

  static DynamicLibrary? _cppLib;
  static _CppVersionDart? _cppVersion;
  static _CppSimplifyDart? _cppSimplifyStroke;
  static _CppFreeBufDart? _cppFreeBuffer;
  static _CppHitTestDart? _cppHitTestStroke;
  static _CppPrefetchDart? _cppPrefetchWindow;

  static void _ensureInitialized() {
    if (_initialized) return;
    _initialized = true;

    _rustLib = _tryOpenLibrary(_rustCandidateNames());
    if (_rustLib != null) {
      try {
        _rustVersion = _rustLib!.lookupFunction<_RustVersionNative, _RustVersionDart>('porua_engine_version');
        _rustFreeString = _rustLib!.lookupFunction<_RustFreeStrNative, _RustFreeStrDart>('porua_free_string');
        _rustAnalyzeText = _rustLib!.lookupFunction<_RustAnalyzeNative, _RustAnalyzeDart>('porua_analyze_text_json');
        _rustSearchChapters =
            _rustLib!.lookupFunction<_RustSearchNative, _RustSearchDart>('porua_search_chapters_json');
        _rustFingerprint =
            _rustLib!.lookupFunction<_RustFingerprintNative, _RustFingerprintDart>('porua_fingerprint_hex');
        _rustFormatNotes =
            _rustLib!.lookupFunction<_RustNotesMarkdownNative, _RustNotesMarkdownDart>('porua_format_notes_markdown');
      } catch (_) {
        _rustLib = null;
      }
    }

    _cppLib = _tryOpenLibrary(_cppCandidateNames());
    if (_cppLib != null) {
      try {
        _cppVersion = _cppLib!.lookupFunction<_CppVersionNative, _CppVersionDart>('porua_cpp_version');
        _cppSimplifyStroke =
            _cppLib!.lookupFunction<_CppSimplifyNative, _CppSimplifyDart>('porua_cpp_simplify_stroke');
        _cppFreeBuffer = _cppLib!.lookupFunction<_CppFreeBufNative, _CppFreeBufDart>('porua_cpp_free_buffer');
        _cppHitTestStroke = _cppLib!.lookupFunction<_CppHitTestNative, _CppHitTestDart>('porua_cpp_hit_test_stroke');
        _cppPrefetchWindow =
            _cppLib!.lookupFunction<_CppPrefetchNative, _CppPrefetchDart>('porua_cpp_prefetch_window');
      } catch (_) {
        _cppLib = null;
      }
    }
  }

  static List<String> _rustCandidateNames() {
    if (Platform.isAndroid || Platform.isLinux) {
      return [
        'libporua_core.so',
        '${Directory.current.path}/rust_core/target/release/libporua_core.so',
      ];
    }
    if (Platform.isWindows) {
      final exeDir = File(Platform.resolvedExecutable).parent.path;
      return [
        'porua_core.dll',
        '$exeDir\\porua_core.dll',
        '${Directory.current.path}\\rust_core\\target\\release\\porua_core.dll',
      ];
    }
    if (Platform.isMacOS) {
      return ['libporua_core.dylib'];
    }
    return [];
  }

  static List<String> _cppCandidateNames() {
    if (Platform.isAndroid || Platform.isLinux) {
      return ['libporua_native_cpp.so'];
    }
    if (Platform.isWindows) {
      final exeDir = File(Platform.resolvedExecutable).parent.path;
      return [
        'porua_native_cpp.dll',
        '$exeDir\\porua_native_cpp.dll',
        '${Directory.current.path}\\native_cpp\\build\\porua_native_cpp.dll',
      ];
    }
    if (Platform.isMacOS) {
      return ['libporua_native_cpp.dylib'];
    }
    return [];
  }

  static DynamicLibrary? _tryOpenLibrary(List<String> candidates) {
    for (final name in candidates) {
      try {
        return DynamicLibrary.open(name);
      } catch (_) {}
    }
    return null;
  }

  static bool get isRustLoaded {
    _ensureInitialized();
    return _rustLib != null;
  }

  static bool get isCppLoaded {
    _ensureInitialized();
    return _cppLib != null;
  }

  static String get rustEngineLabel {
    _ensureInitialized();
    if (_rustVersion != null && _rustFreeString != null) {
      final ptr = _rustVersion!();
      if (ptr != nullptr) {
        final str = ptr.toDartString();
        _rustFreeString!(ptr);
        return str;
      }
    }
    return 'porua_core/dart-fallback';
  }

  static String get cppEngineLabel {
    _ensureInitialized();
    if (_cppVersion != null) {
      final ptr = _cppVersion!();
      if (ptr != nullptr) {
        return ptr.toDartString();
      }
    }
    return 'porua_native_cpp/dart-fallback';
  }

  /// Computes Bengali & multilingual word count, character count, and estimated reading time.
  static ReadingAnalytics analyzeText(String text, {int wordsPerMinute = 180}) {
    _ensureInitialized();
    if (_rustAnalyzeText != null && _rustFreeString != null) {
      final textPtr = text.toNativeUtf8();
      try {
        final resPtr = _rustAnalyzeText!(textPtr, wordsPerMinute);
        if (resPtr != nullptr) {
          final jsonStr = resPtr.toDartString();
          _rustFreeString!(resPtr);
          final map = json.decode(jsonStr) as Map<String, dynamic>;
          return ReadingAnalytics(
            words: (map['words'] as num).toInt(),
            chars: (map['chars'] as num).toInt(),
            paragraphs: (map['paragraphs'] as num).toInt(),
            readingMinutes: (map['readingMinutes'] as num).toInt(),
          );
        }
      } catch (_) {
      } finally {
        calloc.free(textPtr);
      }
    }

    return _analyzeTextFallback(text, wordsPerMinute);
  }

  /// Searches across EPUB chapters and returns chapter hits + context snippets.
  static List<EpubSearchHit> searchEpubChapters(
    List<({String title, String content})> chapters,
    String query, {
    int maxResults = 50,
  }) {
    final trimmed = query.trim();
    if (trimmed.isEmpty || chapters.isEmpty) return const [];

    _ensureInitialized();
    if (_rustSearchChapters != null && _rustFreeString != null) {
      final encoded = chapters
          .map((c) => '${_sanitizeDelimiter(c.title)}\u001F${_sanitizeDelimiter(c.content)}')
          .join('\u001E');
      final encodedPtr = encoded.toNativeUtf8();
      final queryPtr = trimmed.toNativeUtf8();
      try {
        final resPtr = _rustSearchChapters!(encodedPtr, queryPtr, maxResults);
        if (resPtr != nullptr) {
          final jsonStr = resPtr.toDartString();
          _rustFreeString!(resPtr);
          final list = json.decode(jsonStr) as List<dynamic>;
          return list
              .map(
                (item) => EpubSearchHit(
                  chapterIndex: ((item as Map<String, dynamic>)['chapterIndex'] as num).toInt(),
                  chapterTitle: item['chapterTitle'] as String,
                  matchCount: (item['matchCount'] as num).toInt(),
                  snippet: item['snippet'] as String,
                ),
              )
              .toList();
        }
      } catch (_) {
      } finally {
        calloc.free(encodedPtr);
        calloc.free(queryPtr);
      }
    }

    return _searchChaptersFallback(chapters, trimmed, maxResults);
  }

  /// Computes a deterministic 64-bit FNV-1a hex fingerprint.
  static String fingerprint(String input) {
    _ensureInitialized();
    if (_rustFingerprint != null && _rustFreeString != null) {
      final ptr = input.toNativeUtf8();
      try {
        final resPtr = _rustFingerprint!(ptr);
        if (resPtr != nullptr) {
          final out = resPtr.toDartString();
          _rustFreeString!(resPtr);
          return out;
        }
      } catch (_) {
      } finally {
        calloc.free(ptr);
      }
    }
    var hash = BigInt.parse('cbf29ce484222325', radix: 16);
    final prime = BigInt.parse('100000001b3', radix: 16);
    final mask64 = BigInt.parse('ffffffffffffffff', radix: 16);
    for (final byte in utf8.encode(input)) {
      hash = (hash ^ BigInt.from(byte)) & mask64;
      hash = (hash * prime) & mask64;
    }
    return hash.toRadixString(16).padLeft(16, '0');
  }

  /// Generates clean Markdown study notes for export/sharing.
  static String formatStudyNotesMarkdown({
    required String title,
    required String author,
    required List<String> bookmarks,
    required List<String> annotations,
  }) {
    _ensureInitialized();
    if (_rustFormatNotes != null && _rustFreeString != null) {
      final tPtr = title.toNativeUtf8();
      final aPtr = author.toNativeUtf8();
      final bPtr = bookmarks.map(_sanitizeDelimiter).join('\u001E').toNativeUtf8();
      final nPtr = annotations.map(_sanitizeDelimiter).join('\u001E').toNativeUtf8();
      try {
        final resPtr = _rustFormatNotes!(tPtr, aPtr, bPtr, nPtr);
        if (resPtr != nullptr) {
          final out = resPtr.toDartString();
          _rustFreeString!(resPtr);
          return out;
        }
      } catch (_) {
      } finally {
        calloc.free(tPtr);
        calloc.free(aPtr);
        calloc.free(bPtr);
        calloc.free(nPtr);
      }
    }

    final buf = StringBuffer('# $title\n');
    if (author.trim().isNotEmpty) {
      buf.writeln('**লেখক:** ${author.trim()}');
    }
    buf.writeln('\n## বুকমার্কসমূহ');
    if (bookmarks.isEmpty) {
      buf.writeln('- কোনো বুকমার্ক সংরক্ষিত নেই');
    } else {
      for (final b in bookmarks) {
        if (b.trim().isNotEmpty) buf.writeln('- ${b.trim()}');
      }
    }
    buf.writeln('\n## নোট ও হাইলাইট');
    if (annotations.isEmpty) {
      buf.writeln('- কোনো হাইলাইট বা সাইন সংরক্ষিত নেই');
    } else {
      for (final a in annotations) {
        if (a.trim().isNotEmpty) buf.writeln('- ${a.trim()}');
      }
    }
    return buf.toString();
  }

  /// Simplifies an ink stroke using Douglas-Peucker (C++ FFI when loaded, Dart fallback otherwise).
  static List<Offset> simplifyStroke(List<Offset> points, {double epsilon = 1.6}) {
    if (points.length <= 2 || epsilon <= 0) return points;

    _ensureInitialized();
    if (_cppSimplifyStroke != null && _cppFreeBuffer != null) {
      final inBuf = calloc<Double>(points.length * 2);
      final outPtrPtr = calloc<Pointer<Double>>();
      final outCountPtr = calloc<Int32>();
      try {
        for (var i = 0; i < points.length; i++) {
          inBuf[i * 2] = points[i].dx;
          inBuf[i * 2 + 1] = points[i].dy;
        }
        final ok = _cppSimplifyStroke!(inBuf, points.length, epsilon, outPtrPtr, outCountPtr);
        if (ok == 1 && outPtrPtr.value != nullptr && outCountPtr.value > 0) {
          final outBuf = outPtrPtr.value;
          final outCount = outCountPtr.value;
          final simplified = List<Offset>.generate(
            outCount,
            (i) => Offset(outBuf[i * 2], outBuf[i * 2 + 1]),
          );
          _cppFreeBuffer!(outBuf);
          return simplified;
        }
      } catch (_) {
      } finally {
        calloc.free(inBuf);
        calloc.free(outPtrPtr);
        calloc.free(outCountPtr);
      }
    }

    return _simplifyStrokeFallback(points, epsilon);
  }

  /// Segment-accurate hit test for the annotation eraser.
  static bool hitTestStroke(
    List<Offset> points,
    Offset testPoint, {
    double maxDistance = 20.0,
  }) {
    if (points.isEmpty || maxDistance < 0) return false;

    _ensureInitialized();
    if (_cppHitTestStroke != null) {
      final inBuf = calloc<Double>(points.length * 2);
      try {
        for (var i = 0; i < points.length; i++) {
          inBuf[i * 2] = points[i].dx;
          inBuf[i * 2 + 1] = points[i].dy;
        }
        return _cppHitTestStroke!(inBuf, points.length, testPoint.dx, testPoint.dy, maxDistance) == 1;
      } catch (_) {
      } finally {
        calloc.free(inBuf);
      }
    }

    return _hitTestStrokeFallback(points, testPoint, maxDistance);
  }

  /// Computes adaptive prefetch window [startPage, endPage] (1-indexed inclusive).
  static ({int startPage, int endPage}) computePrefetchWindow(
    int currentPage,
    int totalPages, {
    bool lowMemory = false,
  }) {
    _ensureInitialized();
    if (_cppPrefetchWindow != null) {
      final outStart = calloc<Int32>();
      final outEnd = calloc<Int32>();
      try {
        _cppPrefetchWindow!(currentPage, totalPages, lowMemory ? 1 : 0, outStart, outEnd);
        return (startPage: outStart.value, endPage: outEnd.value);
      } catch (_) {
      } finally {
        calloc.free(outStart);
        calloc.free(outEnd);
      }
    }

    if (totalPages <= 0) return (startPage: 1, endPage: 1);
    final safePage = currentPage.clamp(1, totalPages);
    final ahead = lowMemory ? 1 : 3;
    final behind = lowMemory ? 1 : 2;
    return (
      startPage: math.max(1, safePage - behind),
      endPage: math.min(totalPages, safePage + ahead),
    );
  }

  static String _sanitizeDelimiter(String value) =>
      value.replaceAll('\u001E', ' ').replaceAll('\u001F', ' ');

  // Pure-Dart fallbacks (deterministic parity with Rust & C++ engines)
  static ReadingAnalytics _analyzeTextFallback(String text, int wordsPerMinute) {
    final safeWpm = wordsPerMinute < 60 ? 60 : wordsPerMinute;
    var words = 0;
    var inWord = false;
    var chars = 0;
    const delimiters = {
      '.', ',', '!', '?', ';', ':', '(', ')', '[', ']', '{', '}', '"', '\'',
      '—', '–', '/', '\\', '|', '।', '॥',
    };

    for (final rune in text.runes) {
      final ch = String.fromCharCode(rune);
      if (ch.trim().isEmpty) {
        if (inWord) {
          words++;
          inWord = false;
        }
      } else {
        chars++;
        if (delimiters.contains(ch)) {
          if (inWord) {
            words++;
            inWord = false;
          }
        } else {
          inWord = true;
        }
      }
    }
    if (inWord) words++;

    final paragraphs = text.split('\n').where((l) => l.trim().isNotEmpty).length;
    final readingMinutes = words == 0 ? 0 : ((words + safeWpm - 1) ~/ safeWpm);
    return ReadingAnalytics(
      words: words,
      chars: chars,
      paragraphs: paragraphs,
      readingMinutes: readingMinutes,
    );
  }

  static List<EpubSearchHit> _searchChaptersFallback(
    List<({String title, String content})> chapters,
    String query,
    int maxResults,
  ) {
    final qLower = query.toLowerCase();
    final hits = <EpubSearchHit>[];

    for (var i = 0; i < chapters.length; i++) {
      final ch = chapters[i];
      final contentLower = ch.content.toLowerCase();
      var count = 0;
      var firstPos = -1;
      var from = 0;
      while (true) {
        final idx = contentLower.indexOf(qLower, from);
        if (idx == -1) break;
        if (firstPos == -1) firstPos = idx;
        count++;
        from = idx + math.max(1, qLower.length);
      }

      if (count > 0) {
        final start = math.max(0, firstPos - 36);
        final end = math.min(ch.content.length, firstPos + qLower.length + 44);
        final compact = ch.content.substring(start, end).replaceAll(RegExp(r'\s+'), ' ').trim();
        final prefix = start > 0 ? '...' : '';
        final suffix = end < ch.content.length ? '...' : '';
        hits.add(
          EpubSearchHit(
            chapterIndex: i,
            chapterTitle: ch.title,
            matchCount: count,
            snippet: '$prefix$compact$suffix',
          ),
        );
        if (hits.length >= maxResults) break;
      }
    }
    return hits;
  }

  static double _perpendicularDistSq(Offset p, Offset a, Offset b) {
    final dx = b.dx - a.dx;
    final dy = b.dy - a.dy;
    final lenSq = dx * dx + dy * dy;
    if (lenSq <= 1e-12) {
      final px = p.dx - a.dx;
      final py = p.dy - a.dy;
      return px * px + py * py;
    }
    final t = (((p.dx - a.dx) * dx + (p.dy - a.dy) * dy) / lenSq).clamp(0.0, 1.0);
    final projX = a.dx + t * dx;
    final projY = a.dy + t * dy;
    final ex = p.dx - projX;
    final ey = p.dy - projY;
    return ex * ex + ey * ey;
  }

  static List<Offset> _simplifyStrokeFallback(List<Offset> points, double epsilon) {
    final epsSq = epsilon * epsilon;
    final keep = List<bool>.filled(points.length, false);
    keep[0] = true;
    keep[points.length - 1] = true;

    final stack = <(int, int)>[(0, points.length - 1)];
    while (stack.isNotEmpty) {
      final (start, end) = stack.removeLast();
      if (end <= start + 1) continue;
      var maxDistSq = 0.0;
      var maxIdx = start;
      for (var i = start + 1; i < end; i++) {
        final dSq = _perpendicularDistSq(points[i], points[start], points[end]);
        if (dSq > maxDistSq) {
          maxDistSq = dSq;
          maxIdx = i;
        }
      }
      if (maxDistSq > epsSq) {
        keep[maxIdx] = true;
        stack.add((start, maxIdx));
        stack.add((maxIdx, end));
      }
    }

    final out = <Offset>[];
    for (var i = 0; i < points.length; i++) {
      if (keep[i]) out.add(points[i]);
    }
    return out;
  }

  static bool _hitTestStrokeFallback(
    List<Offset> points,
    Offset testPoint,
    double maxDistance,
  ) {
    final maxDistSq = maxDistance * maxDistance;
    if (points.length == 1) {
      final dx = testPoint.dx - points.first.dx;
      final dy = testPoint.dy - points.first.dy;
      return dx * dx + dy * dy <= maxDistSq;
    }
    for (var i = 0; i + 1 < points.length; i++) {
      if (_perpendicularDistSq(testPoint, points[i], points[i + 1]) <= maxDistSq) {
        return true;
      }
    }
    return false;
  }
}
