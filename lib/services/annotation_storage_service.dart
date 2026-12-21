import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import '../models/annotation_model.dart';

class AnnotationStorageService {
  static Future<File> _getFile(String bookPath) async {
    final docDir = await getApplicationDocumentsDirectory();
    final hash = bookPath.hashCode.abs().toString();
    final dir = Directory('${docDir.path}/annotations');
    if (!dir.existsSync()) {
      dir.createSync(recursive: true);
    }
    return File('${dir.path}/ann_$hash.json');
  }

  /// Load all page annotations for a book
  static Future<Map<int, List<AnnotationStroke>>> loadAnnotations(String bookPath) async {
    try {
      final file = await _getFile(bookPath);
      if (!await file.exists()) return {};

      final content = await file.readAsString();
      if (content.isEmpty) return {};

      final dynamic decoded = json.decode(content);
      if (decoded is! Map<String, dynamic>) return {};

      final Map<int, List<AnnotationStroke>> result = {};
      decoded.forEach((key, val) {
        final pageNum = int.tryParse(key);
        if (pageNum != null && val is List) {
          result[pageNum] = val
              .map((item) => AnnotationStroke.fromJson(item as Map<String, dynamic>))
              .toList();
        }
      });
      return result;
    } catch (e) {
      debugPrint('Error loading annotations: $e');
      return {};
    }
  }

  /// Save all page annotations for a book
  static Future<void> saveAnnotations(
    String bookPath,
    Map<int, List<AnnotationStroke>> pageAnnotations,
  ) async {
    try {
      final file = await _getFile(bookPath);
      final Map<String, dynamic> serializableMap = {};
      pageAnnotations.forEach((page, strokes) {
        if (strokes.isNotEmpty) {
          serializableMap[page.toString()] = strokes.map((s) => s.toJson()).toList();
        }
      });

      await file.writeAsString(json.encode(serializableMap));
    } catch (e) {
      debugPrint('Error saving annotations: $e');
    }
  }
}
