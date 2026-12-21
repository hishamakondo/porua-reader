import 'dart:io';
import 'package:flutter/services.dart';
import 'epub_service.dart';

class ThumbnailService {
  static const MethodChannel _channel = MethodChannel('com.porua.porua/native_pdf');

  static Future<String?> getCoverThumbnail(String filePath, String format) async {
    try {
      final file = File(filePath);
      if (!await file.exists()) return null;

      if (format.toLowerCase() == 'epub') {
        return await EpubService.extractEpubCover(filePath);
      }

      if (format.toLowerCase() == 'pdf') {
        if (Platform.isAndroid) {
          final String? cachedPath = await _channel.invokeMethod<String>('getThumbnail', {
            'filePath': filePath,
            'width': 280,
            'height': 400,
          });
          return cachedPath;
        }
      }
    } catch (_) {
      // Graceful fallback to null so the app uses its clean vector placeholder
    }
    return null;
  }
}
