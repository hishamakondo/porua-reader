import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/book_model.dart';

class BookPreferencesService {
  static const String _keyTheme = 'pref_reading_theme';
  static const String _keyIsGrid = 'pref_is_grid_view';
  static const String _keyProgressPrefix = 'book_prog_';
  static const String _keyFavorites = 'pref_favorites_set';
  static const String _keyEpubFontSize = 'pref_epub_font_size';
  static const String _keyEpubLineHeight = 'pref_epub_line_height';
  static const String _keyVolumeKeyPaging = 'pref_volume_key_paging';
  static const String _keyLibrarySort = 'pref_library_sort';

  static Future<AppReadingTheme> getReadingTheme() async {
    final prefs = await SharedPreferences.getInstance();
    final val = prefs.getString(_keyTheme) ?? 'system';
    switch (val) {
      case 'light':
        return AppReadingTheme.light;
      case 'dark':
        return AppReadingTheme.dark;
      case 'sepia':
        return AppReadingTheme.sepia;
      case 'oled':
        return AppReadingTheme.oled;
      default:
        return AppReadingTheme.dark;
    }
  }

  static Future<void> setReadingTheme(AppReadingTheme theme) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyTheme, theme.name);
  }

  static Future<bool> isGridView() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_keyIsGrid) ?? true;
  }

  static Future<void> setGridView(bool isGrid) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_keyIsGrid, isGrid);
  }

  static Future<Map<String, dynamic>?> getBookProgress(String path) async {
    final prefs = await SharedPreferences.getInstance();
    final str = prefs.getString('$_keyProgressPrefix${path.hashCode}');
    if (str != null) {
      try {
        return json.decode(str) as Map<String, dynamic>;
      } catch (_) {}
    }
    return null;
  }

  static Future<void> saveBookProgress({
    required String path,
    required int page,
    required int totalPages,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final data = {
      'page': page,
      'totalPages': totalPages,
      'lastReadAt': DateTime.now().millisecondsSinceEpoch,
    };
    await prefs.setString('$_keyProgressPrefix${path.hashCode}', json.encode(data));
  }

  static Future<Set<String>> getFavorites() async {
    final prefs = await SharedPreferences.getInstance();
    final list = prefs.getStringList(_keyFavorites) ?? [];
    return list.toSet();
  }

  static Future<void> toggleFavorite(String path) async {
    final prefs = await SharedPreferences.getInstance();
    final set = (prefs.getStringList(_keyFavorites) ?? []).toSet();
    if (set.contains(path)) {
      set.remove(path);
    } else {
      set.add(path);
    }
    await prefs.setStringList(_keyFavorites, set.toList());
  }

  static Future<List<Map<String, dynamic>>> getBookmarks(String path) async {
    final prefs = await SharedPreferences.getInstance();
    final str = prefs.getString('bm_${path.hashCode}');
    if (str != null) {
      try {
        final decoded = json.decode(str) as List;
        return decoded.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      } catch (_) {}
    }
    return [];
  }

  static Future<void> addBookmark({
    required String path,
    required int page,
    required String label,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final bookmarks = await getBookmarks(path);
    bookmarks.removeWhere((b) => b['page'] == page);
    bookmarks.add({
      'page': page,
      'label': label,
      'createdAt': DateTime.now().millisecondsSinceEpoch,
    });
    await prefs.setString('bm_${path.hashCode}', json.encode(bookmarks));
  }

  static Future<void> removeBookmark({
    required String path,
    required int page,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final bookmarks = await getBookmarks(path);
    bookmarks.removeWhere((b) => b['page'] == page);
    await prefs.setString('bm_${path.hashCode}', json.encode(bookmarks));
  }

  static Future<double> getEpubFontSize() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getDouble(_keyEpubFontSize) ?? 17.0;
  }

  static Future<void> setEpubFontSize(double size) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setDouble(_keyEpubFontSize, size.clamp(12.0, 32.0));
  }

  static Future<double> getEpubLineHeight() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getDouble(_keyEpubLineHeight) ?? 1.7;
  }

  static Future<void> setEpubLineHeight(double height) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setDouble(_keyEpubLineHeight, height.clamp(1.2, 2.4));
  }

  static Future<bool> isVolumeKeyPagingEnabled() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_keyVolumeKeyPaging) ?? false;
  }

  static Future<void> setVolumeKeyPagingEnabled(bool enabled) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_keyVolumeKeyPaging, enabled);
  }

  static Future<String> getLibrarySortMode() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_keyLibrarySort) ?? 'recent_file';
  }

  static Future<void> setLibrarySortMode(String mode) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyLibrarySort, mode);
  }
}
