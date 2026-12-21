import 'dart:convert';
import 'dart:io';
import 'package:archive/archive.dart';
import 'package:crypto/crypto.dart';
import 'package:html/parser.dart' as html_parser;
import 'package:path_provider/path_provider.dart';
import 'package:xml/xml.dart';
import 'package:path/path.dart' as p;

class EpubChapter {
  final String title;
  final String content;
  final String id;

  EpubChapter({required this.title, required this.content, required this.id});
}

class EpubBookData {
  final String title;
  final String author;
  final List<EpubChapter> chapters;
  final String? coverPath;

  EpubBookData({
    required this.title,
    required this.author,
    required this.chapters,
    this.coverPath,
  });
}

class EpubService {
  static Future<EpubBookData> parseEpub(String filePath) async {
    final file = File(filePath);
    final bytes = await file.readAsBytes();
    final archive = ZipDecoder().decodeBytes(bytes);

    // 1. Locate container.xml to get OPF path
    final containerFile = archive.findFile('META-INF/container.xml');
    if (containerFile == null) {
      throw Exception('Invalid EPUB: META-INF/container.xml not found');
    }

    final containerXml = XmlDocument.parse(utf8.decode(containerFile.content as List<int>));
    final rootfileElement = containerXml.findAllElements('rootfile').firstOrNull;
    final opfPath = rootfileElement?.getAttribute('full-path') ?? 'content.opf';

    final opfFile = archive.findFile(opfPath);
    if (opfFile == null) {
      throw Exception('Invalid EPUB: OPF file not found at $opfPath');
    }

    final opfDir = p.dirname(opfPath);
    final opfXml = XmlDocument.parse(utf8.decode(opfFile.content as List<int>));

    // 2. Extract Metadata
    final title = opfXml.findAllElements('dc:title').firstOrNull?.innerText ?? p.basenameWithoutExtension(filePath);
    final author = opfXml.findAllElements('dc:creator').firstOrNull?.innerText ?? 'অজানা লেখক';

    // 3. Extract Manifest and Spine
    final manifestItems = <String, Map<String, String>>{};
    for (final item in opfXml.findAllElements('item')) {
      final id = item.getAttribute('id');
      final href = item.getAttribute('href');
      final mediaType = item.getAttribute('media-type');
      final properties = item.getAttribute('properties') ?? '';
      if (id != null && href != null) {
        manifestItems[id] = {
          'href': href,
          'mediaType': mediaType ?? '',
          'properties': properties,
        };
      }
    }

    // 4. Find Cover Image
    String? coverHref;
    // Method A: Check item with properties="cover-image"
    for (final entry in manifestItems.entries) {
      if (entry.value['properties']?.contains('cover-image') == true) {
        coverHref = entry.value['href'];
        break;
      }
    }
    // Method B: Check meta name="cover"
    if (coverHref == null) {
      for (final meta in opfXml.findAllElements('meta')) {
        if (meta.getAttribute('name') == 'cover') {
          final coverId = meta.getAttribute('content');
          if (coverId != null && manifestItems.containsKey(coverId)) {
            coverHref = manifestItems[coverId]!['href'];
            break;
          }
        }
      }
    }
    // Method C: Check id containing 'cover' and image media type
    if (coverHref == null) {
      for (final entry in manifestItems.entries) {
        if (entry.key.toLowerCase().contains('cover') && (entry.value['mediaType']?.startsWith('image/') == true)) {
          coverHref = entry.value['href'];
          break;
        }
      }
    }

    String? savedCoverPath;
    if (coverHref != null) {
      final fullCoverPath = opfDir.isEmpty || opfDir == '.' ? coverHref : '$opfDir/$coverHref';
      final normalizedPath = p.normalize(fullCoverPath).replaceAll('\\', '/');
      final coverFile = archive.findFile(normalizedPath) ??
          archive.files.firstOrNullWhere((f) => f.name.endsWith(p.basename(coverHref!)));

      if (coverFile != null) {
        savedCoverPath = await _saveCoverImage(filePath, coverFile.content as List<int>);
      }
    }

    // 5. Extract Chapters according to spine
    final chapters = <EpubChapter>[];
    int chapterIndex = 1;
    for (final itemref in opfXml.findAllElements('itemref')) {
      final idref = itemref.getAttribute('idref');
      if (idref != null && manifestItems.containsKey(idref)) {
        final href = manifestItems[idref]!['href']!;
        final fullChapterPath = opfDir.isEmpty || opfDir == '.' ? href : '$opfDir/$href';
        final normalizedPath = p.normalize(fullChapterPath).replaceAll('\\', '/');
        final chapterFile = archive.findFile(normalizedPath) ??
            archive.files.firstOrNullWhere((f) => f.name.endsWith(p.basename(href)));

        if (chapterFile != null) {
          final rawContent = utf8.decode(chapterFile.content as List<int>, allowMalformed: true);
          final document = html_parser.parse(rawContent);

          // Extract Chapter Title
          var chapterTitle = document.querySelector('h1, h2, h3, title')?.text.trim();
          if (chapterTitle == null || chapterTitle.isEmpty) {
            chapterTitle = 'অধ্যায় $chapterIndex';
          }

          // Extract text paragraphs
          final paragraphs = <String>[];
          final body = document.body;
          if (body != null) {
            for (final element in body.children) {
              final text = element.text.trim();
              if (text.isNotEmpty) {
                paragraphs.add(text);
              }
            }
          }

          final cleanText = paragraphs.isNotEmpty ? paragraphs.join('\n\n') : (body?.text.trim() ?? '');
          if (cleanText.isNotEmpty) {
            chapters.add(EpubChapter(
              title: chapterTitle,
              content: cleanText,
              id: idref,
            ));
            chapterIndex++;
          }
        }
      }
    }

    return EpubBookData(
      title: title,
      author: author,
      chapters: chapters,
      coverPath: savedCoverPath,
    );
  }

  static Future<String?> extractEpubCover(String filePath) async {
    try {
      final file = File(filePath);
      if (!await file.exists()) return null;

      final md5Hash = md5.convert(utf8.encode(filePath)).toString();
      final cacheDir = await getTemporaryDirectory();
      final coverDir = Directory('${cacheDir.path}/epub_covers');
      if (!await coverDir.exists()) {
        await coverDir.create(recursive: true);
      }
      final targetFile = File('${coverDir.path}/$md5Hash.jpg');
      if (await targetFile.exists() && await targetFile.length() > 0) {
        return targetFile.path;
      }

      final bytes = await file.readAsBytes();
      final archive = ZipDecoder().decodeBytes(bytes);

      final containerFile = archive.findFile('META-INF/container.xml');
      if (containerFile == null) return null;

      final containerXml = XmlDocument.parse(utf8.decode(containerFile.content as List<int>));
      final rootfileElement = containerXml.findAllElements('rootfile').firstOrNull;
      final opfPath = rootfileElement?.getAttribute('full-path') ?? 'content.opf';

      final opfFile = archive.findFile(opfPath);
      if (opfFile == null) return null;

      final opfDir = p.dirname(opfPath);
      final opfXml = XmlDocument.parse(utf8.decode(opfFile.content as List<int>));

      String? coverHref;
      for (final item in opfXml.findAllElements('item')) {
        final href = item.getAttribute('href');
        final properties = item.getAttribute('properties') ?? '';
        final mediaType = item.getAttribute('media-type') ?? '';
        final id = item.getAttribute('id') ?? '';
        if (properties.contains('cover-image') ||
            id.toLowerCase().contains('cover') ||
            (mediaType.startsWith('image/') && href?.toLowerCase().contains('cover') == true)) {
          coverHref = href;
          break;
        }
      }

      if (coverHref != null) {
        final fullCoverPath = opfDir.isEmpty || opfDir == '.' ? coverHref : '$opfDir/$coverHref';
        final normalizedPath = p.normalize(fullCoverPath).replaceAll('\\', '/');
        final coverFile = archive.findFile(normalizedPath) ??
            archive.files.firstOrNullWhere((f) => f.name.endsWith(p.basename(coverHref!)));

        if (coverFile != null) {
          await targetFile.writeAsBytes(coverFile.content as List<int>);
          return targetFile.path;
        }
      }
    } catch (_) {}
    return null;
  }

  static Future<String> _saveCoverImage(String filePath, List<int> imageBytes) async {
    final md5Hash = md5.convert(utf8.encode(filePath)).toString();
    final cacheDir = await getTemporaryDirectory();
    final coverDir = Directory('${cacheDir.path}/epub_covers');
    if (!await coverDir.exists()) {
      await coverDir.create(recursive: true);
    }
    final targetFile = File('${coverDir.path}/$md5Hash.jpg');
    await targetFile.writeAsBytes(imageBytes);
    return targetFile.path;
  }
}

extension FirstOrNullExtension<E> on Iterable<E> {
  E? firstOrNullWhere(bool Function(E) test) {
    for (E element in this) {
      if (test(element)) return element;
    }
    return null;
  }
}
