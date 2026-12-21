import 'dart:convert';
import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import '../models/book_model.dart';

class StorageScannerService {
  static const MethodChannel _channel = MethodChannel('com.porua.porua/native_pdf');
  static final Set<String> _supportedExtensions = {'.pdf', '.epub'};

  static final Set<String> _blacklistedDirs = {
    'android/data',
    'android/obb',
    '.thumbnails',
    '.trashed',
    '.git',
    '.cache',
    'node_modules',
  };

  /// Request storage permissions with clear handling for Android 11+
  static Future<bool> requestStoragePermission() async {
    if (!Platform.isAndroid) return true;

    try {
      if (await Permission.manageExternalStorage.isGranted) {
        return true;
      }
      final manageStatus = await Permission.manageExternalStorage.request();
      if (manageStatus.isGranted) return true;

      final storageStatus = await Permission.storage.request();
      return storageStatus.isGranted;
    } catch (e) {
      debugPrint('Permission error: $e');
      return false;
    }
  }

  /// Instant Library Cache File
  static Future<File> _getCacheFile() async {
    final dir = await getApplicationDocumentsDirectory();
    return File('${dir.path}/cached_library.json');
  }

  /// Load cached library instantly (0.01s on startup)
  static Future<List<BookModel>> loadCachedLibrary() async {
    try {
      final file = await _getCacheFile();
      if (await file.exists()) {
        final content = await file.readAsString();
        if (content.isNotEmpty) {
          final decoded = json.decode(content) as List<dynamic>;
          return decoded.map((e) => BookModel.fromMap(e as Map<String, dynamic>)).toList();
        }
      }
    } catch (e) {
      debugPrint('Error loading cached library: $e');
    }
    return [];
  }

  /// Save library to cache
  static Future<void> saveCachedLibrary(List<BookModel> books) async {
    try {
      final file = await _getCacheFile();
      final list = books.map((b) => b.toMap()).toList();
      await file.writeAsString(json.encode(list));
    } catch (e) {
      debugPrint('Error saving library cache: $e');
    }
  }

  /// Deep scan device storage across all internal memory, SD cards, and app storage
  static Future<List<BookModel>> scanDeviceStorage({
    void Function(String currentFolder)? onProgress,
  }) async {
    final Map<String, File> foundFileMap = {};

    if (Platform.isAndroid) {
      // 1. Android MediaStore Query (All indexed PDF/EPUB files across device and SD card)
      try {
        final dynamic nativeResult = await _channel.invokeMethod('queryAllDeviceDocuments');
        if (nativeResult is Map) {
          final dynamic mediaFiles = nativeResult['mediaStoreFiles'];
          if (mediaFiles is List) {
            for (final path in mediaFiles) {
              if (path is String) {
                final file = File(path);
                if (file.existsSync()) {
                  foundFileMap[path] = file;
                }
              }
            }
          }
        }
      } catch (e) {
        debugPrint('Native query error: $e');
      }

      // 2. Discover all storage volume roots (Internal + External SD Cards)
      final List<String> storageRoots = [
        '/storage/emulated/0',
      ];

      try {
        final dynamic nativeResult = await _channel.invokeMethod('queryAllDeviceDocuments');
        if (nativeResult is Map) {
          final dynamic roots = nativeResult['volumeRoots'];
          if (roots is List) {
            for (final r in roots) {
              if (r is String && !storageRoots.contains(r) && Directory(r).existsSync()) {
                storageRoots.add(r);
              }
            }
          }
        }
      } catch (_) {}

      // 3. Scan high-priority application directories across all detected storage roots
      final List<String> subPathsToScan = [
        'Download',
        'Downloads',
        'Documents',
        'Books',
        'eBooks',
        'PDF',
        'PDFs',
        'Telegram',
        'Telegram/Telegram Documents',
        'WhatsApp/Media/WhatsApp Documents',
        'WhatsApp/Media/WhatsApp Documents/Sent',
        'Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Documents',
        'Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Documents/Sent',
        'WhatsApp Business/Media/WhatsApp Business Documents',
        'Android/media/com.whatsapp.w4b/WhatsApp Business/Media/WhatsApp Business Documents',
        'Android/media/org.telegram.messenger',
        'Bluetooth',
        'CamScanner',
        'Xender',
        'ShareIt',
        'ShareMe',
        'UCBrowser',
        'UCDownloads',
        'Opera',
        'ADM',
        '1DM',
        'DCIM',
        'Pictures',
      ];

      for (final root in storageRoots) {
        // Scan specific known directories
        for (final sub in subPathsToScan) {
          final dirPath = p.join(root, sub);
          final dir = Directory(dirPath);
          if (dir.existsSync()) {
            onProgress?.call(p.basename(dirPath));
            await _scanDirectory(dir, foundFileMap, maxDepth: 4);
          }
        }

        // Scan all top-level user directories on this volume
        final rootDir = Directory(root);
        if (rootDir.existsSync()) {
          try {
            final entities = rootDir.listSync(followLinks: false);
            for (final entity in entities) {
              if (entity is Directory) {
                final dirName = p.basename(entity.path);
                final dirNameLower = dirName.toLowerCase();
                if (!_blacklistedDirs.contains(dirNameLower) &&
                    !dirName.startsWith('.') &&
                    !subPathsToScan.any((s) => s.toLowerCase() == dirNameLower)) {
                  onProgress?.call(dirName);
                  await _scanDirectory(entity, foundFileMap, maxDepth: 4);
                }
              }
            }
          } catch (_) {}
        }
      }
    } else {
      // Desktop / Other OS (Windows, macOS, Linux)
      try {
        final docs = await getApplicationDocumentsDirectory();
        final downloads = await getDownloadsDirectory();
        final dirs = [docs, downloads].whereType<Directory>().toList();

        for (final dir in dirs) {
          onProgress?.call(p.basename(dir.path));
          await _scanDirectory(dir, foundFileMap, maxDepth: 4);
        }
      } catch (_) {}
    }

    final books = _convertFilesToBooks(foundFileMap.values.toList());
    await saveCachedLibrary(books);
    return books;
  }

  /// Scan a specific folder picked by user
  static Future<List<BookModel>> scanCustomFolder(String folderPath) async {
    final dir = Directory(folderPath);
    if (!await dir.exists()) return [];

    final Map<String, File> foundFileMap = {};
    await _scanDirectory(dir, foundFileMap, maxDepth: 6);
    return _convertFilesToBooks(foundFileMap.values.toList());
  }

  /// Pick individual files directly via system file picker
  static Future<List<BookModel>> pickFilesDirectly() async {
    try {
      final pickedFiles = await FilePicker.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['pdf', 'epub'],
      );

      if (pickedFiles.isNotEmpty) {
        final List<File> files = [];
        for (final f in pickedFiles) {
          if (f.path != null) {
            files.add(File(f.path!));
          }
        }
        return _convertFilesToBooks(files);
      }
    } catch (e) {
      debugPrint('File picker error: $e');
    }
    return [];
  }

  /// Pick custom directory via system picker
  static Future<String?> pickFolderDirectly() async {
    try {
      return await FilePicker.getDirectoryPath();
    } catch (e) {
      debugPrint('Directory picker error: $e');
      return null;
    }
  }

  static Future<void> _scanDirectory(
    Directory dir,
    Map<String, File> resultFileMap, {
    int currentDepth = 0,
    int maxDepth = 4,
  }) async {
    if (currentDepth > maxDepth) return;

    try {
      final List<FileSystemEntity> entities = dir.listSync(followLinks: false);
      for (final entity in entities) {
        final pathLower = entity.path.toLowerCase().replaceAll('\\', '/');

        // Skip blacklisted paths
        if (_blacklistedDirs.any((b) => pathLower.contains(b))) {
          continue;
        }

        if (entity is File) {
          final ext = p.extension(entity.path).toLowerCase();
          if (_supportedExtensions.contains(ext)) {
            resultFileMap[entity.path] = entity;
          }
        } else if (entity is Directory) {
          final dirName = p.basename(entity.path);
          if (!dirName.startsWith('.')) {
            await _scanDirectory(
              entity,
              resultFileMap,
              currentDepth: currentDepth + 1,
              maxDepth: maxDepth,
            );
          }
        }
      }
    } catch (_) {
      // Permission denied or unreadable directory
    }
  }

  static List<BookModel> _convertFilesToBooks(List<File> files) {
    final Map<String, BookModel> uniqueBooks = {};

    for (final file in files) {
      try {
        final path = file.path;
        if (uniqueBooks.containsKey(path)) continue;
        if (!file.existsSync()) continue;

        final stat = file.statSync();
        if (stat.size <= 0) continue;

        final ext = p.extension(path).toLowerCase();
        final format = ext == '.epub' ? 'epub' : 'pdf';
        final fileNameWithoutExt = p.basenameWithoutExtension(path);

        // Exact parent folder name
        final folderName = p.basename(p.dirname(path));
        final id = path.hashCode.toString();

        uniqueBooks[path] = BookModel(
          id: id,
          title: fileNameWithoutExt,
          path: path,
          folderName: folderName,
          sizeBytes: stat.size,
          modifiedAt: stat.modified,
          format: format,
        );
      } catch (_) {}
    }

    final list = uniqueBooks.values.toList();
    list.sort((a, b) => b.modifiedAt.compareTo(a.modifiedAt));
    return list;
  }
}
