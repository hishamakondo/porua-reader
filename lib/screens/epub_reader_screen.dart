import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../models/book_model.dart';
import '../services/book_preferences_service.dart';
import '../services/display_service.dart';
import '../services/epub_service.dart';
import '../services/polyglot_engine_service.dart';
import 'pdf_reader_screen.dart';

class EpubReaderScreen extends StatefulWidget {
  final BookModel book;

  const EpubReaderScreen({super.key, required this.book});

  @override
  State<EpubReaderScreen> createState() => _EpubReaderScreenState();
}

class _EpubReaderScreenState extends State<EpubReaderScreen> {
  bool _isLoading = true;
  String? _errorMessage;
  EpubBookData? _epubData;

  int _currentChapterIndex = 0;
  double _fontSize = 17.0;
  double _lineHeight = 1.7;
  AppReadingTheme _currentTheme = AppReadingTheme.light;
  bool _showControls = true;

  // Screen Rotation
  ScreenOrientationMode _orientationMode = ScreenOrientationMode.autoRotate;

  // Screen Dimmer & Hardware Brightness
  double _screenDimLevel = 0.0;
  double _hardwareBrightness = -1.0;
  bool _keepScreenOn = true;
  bool _volumeKeyPaging = false;
  StreamSubscription<String>? _volumeSub;

  // Bookmarks, Search & Rust Analytics
  List<Map<String, dynamic>> _bookmarks = [];
  ReadingAnalytics? _chapterStats;
  bool _isSearchActive = false;
  final TextEditingController _searchController = TextEditingController();
  List<EpubSearchHit> _searchHits = [];
  String _lastSearchQuery = '';

  final ScrollController _scrollController = ScrollController();

  @override
  void initState() {
    super.initState();
    _loadEpubAndPreferences();
    DisplayService.setKeepScreenOn(true);
    _volumeSub = DisplayService.volumeKeyEvents.listen((event) {
      if (!mounted || !_volumeKeyPaging) return;
      if (event == 'volume_up') {
        _goToChapter(_currentChapterIndex - 1);
      } else if (event == 'volume_down') {
        _goToChapter(_currentChapterIndex + 1);
      }
    });
  }

  @override
  void dispose() {
    _volumeSub?.cancel();
    DisplayService.setVolumeKeyPagingEnabled(false);
    DisplayService.setHardwareBrightness(-1.0);
    DisplayService.setKeepScreenOn(false);
    _searchController.dispose();

    // Reset orientation on exit
    SystemChrome.setPreferredOrientations([
      DeviceOrientation.portraitUp,
      DeviceOrientation.portraitDown,
      DeviceOrientation.landscapeLeft,
      DeviceOrientation.landscapeRight,
    ]);
    _scrollController.dispose();
    super.dispose();
  }

  Future<void> _loadEpubAndPreferences() async {
    final theme = await BookPreferencesService.getReadingTheme();
    final progress = await BookPreferencesService.getBookProgress(widget.book.path);
    final savedFontSize = await BookPreferencesService.getEpubFontSize();
    final savedLineHeight = await BookPreferencesService.getEpubLineHeight();
    final bookmarks = await BookPreferencesService.getBookmarks(widget.book.path);
    final volumePaging = await BookPreferencesService.isVolumeKeyPagingEnabled();
    await DisplayService.setVolumeKeyPagingEnabled(volumePaging);

    try {
      final epub = await EpubService.parseEpub(widget.book.path);
      int initialChapter = 0;
      if (progress != null && progress['page'] != null) {
        final saved = progress['page'] as int;
        if (saved >= 0 && saved < epub.chapters.length) {
          initialChapter = saved;
        }
      }

      final stats = epub.chapters.isNotEmpty
          ? PolyglotEngineService.analyzeText(epub.chapters[initialChapter].content)
          : null;

      if (mounted) {
        setState(() {
          _epubData = epub;
          _currentTheme = theme;
          _fontSize = savedFontSize;
          _lineHeight = savedLineHeight;
          _bookmarks = bookmarks;
          _volumeKeyPaging = volumePaging;
          _currentChapterIndex = initialChapter;
          _chapterStats = stats;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _errorMessage = 'ইপাব ফাইলটি পড়তে ত্রুটি হয়েছে: $e';
          _isLoading = false;
        });
      }
    }
  }

  void _saveProgress(int chapterIndex) {
    if (_epubData == null) return;
    BookPreferencesService.saveBookProgress(
      path: widget.book.path,
      page: chapterIndex,
      totalPages: _epubData!.chapters.length,
    );
  }

  void _goToChapter(int index) {
    if (_epubData == null || index < 0 || index >= _epubData!.chapters.length) return;
    final stats = PolyglotEngineService.analyzeText(_epubData!.chapters[index].content);
    setState(() {
      _currentChapterIndex = index;
      _chapterStats = stats;
    });
    _saveProgress(index);
    if (_scrollController.hasClients) {
      _scrollController.jumpTo(0);
    }
  }

  Future<void> _toggleChapterBookmark() async {
    if (_epubData == null) return;
    final chapterNumber = _currentChapterIndex + 1;
    final isBookmarked = _bookmarks.any((b) => b['page'] == chapterNumber);
    if (isBookmarked) {
      await BookPreferencesService.removeBookmark(
        path: widget.book.path,
        page: chapterNumber,
      );
      _showToast('অধ্যায় $chapterNumber বুকমার্ক সরানো হয়েছে');
    } else {
      final chapterTitle = _epubData!.chapters[_currentChapterIndex].title;
      await BookPreferencesService.addBookmark(
        path: widget.book.path,
        page: chapterNumber,
        label: chapterTitle,
      );
      _showToast('অধ্যায় $chapterNumber বুকমার্কে যুক্ত হয়েছে');
    }
    final updated = await BookPreferencesService.getBookmarks(widget.book.path);
    if (mounted) setState(() => _bookmarks = updated);
  }

  void _runEpubSearch(String query) {
    if (_epubData == null) return;
    final trimmed = query.trim();
    if (trimmed.isEmpty) {
      setState(() {
        _lastSearchQuery = '';
        _searchHits = [];
      });
      return;
    }
    final chapters = _epubData!.chapters
        .map((c) => (title: c.title, content: c.content))
        .toList();
    final hits = PolyglotEngineService.searchEpubChapters(chapters, trimmed);
    setState(() {
      _lastSearchQuery = trimmed;
      _searchHits = hits;
    });
  }

  void _toggleControls() {
    setState(() {
      _showControls = !_showControls;
    });
  }

  void _setTheme(AppReadingTheme theme) {
    setState(() {
      _currentTheme = theme;
    });
    BookPreferencesService.setReadingTheme(theme);
  }

  // Toggle Screen Orientation
  void _toggleOrientation() {
    setState(() {
      if (_orientationMode == ScreenOrientationMode.autoRotate) {
        _orientationMode = ScreenOrientationMode.portrait;
        SystemChrome.setPreferredOrientations([
          DeviceOrientation.portraitUp,
          DeviceOrientation.portraitDown,
        ]);
        _showToast('স্ক্রিন উল্লম্ব (Portrait) লক করা হয়েছে');
      } else if (_orientationMode == ScreenOrientationMode.portrait) {
        _orientationMode = ScreenOrientationMode.landscape;
        SystemChrome.setPreferredOrientations([
          DeviceOrientation.landscapeLeft,
          DeviceOrientation.landscapeRight,
        ]);
        _showToast('স্ক্রিন অনুভূমিক (Landscape) লক করা হয়েছে');
      } else {
        _orientationMode = ScreenOrientationMode.autoRotate;
        SystemChrome.setPreferredOrientations([
          DeviceOrientation.portraitUp,
          DeviceOrientation.portraitDown,
          DeviceOrientation.landscapeLeft,
          DeviceOrientation.landscapeRight,
        ]);
        _showToast('স্বয়ংক্রিয় রোটেশন চালু হয়েছে');
      }
    });
  }

  void _showToast(String message) {
    ScaffoldMessenger.of(context).removeCurrentSnackBar();
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message, style: const TextStyle(fontSize: 12)),
        duration: const Duration(milliseconds: 1200),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return Scaffold(
        backgroundColor: _getBackgroundColor(),
        body: const Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              CircularProgressIndicator(color: Color(0xFF10B981)),
              SizedBox(height: 16),
              Text(
                'বইয়ের অধ্যায়গুলো সাজানো হচ্ছে...',
                style: TextStyle(fontWeight: FontWeight.w600),
              ),
            ],
          ),
        ),
      );
    }

    if (_errorMessage != null || _epubData == null || _epubData!.chapters.isEmpty) {
      return Scaffold(
        appBar: AppBar(
          title: Text(widget.book.title),
        ),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.error_outline_rounded, size: 48, color: Colors.redAccent),
                const SizedBox(height: 12),
                Text(
                  _errorMessage ?? 'বইটিতে কোনো অধ্যায় খুঁজে পাওয়া যায়নি।',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 14),
                ),
                const SizedBox(height: 16),
                ElevatedButton(
                  onPressed: () => Navigator.pop(context),
                  child: const Text('ফিরে যান'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    final currentChapter = _epubData!.chapters[_currentChapterIndex];
    final totalChapters = _epubData!.chapters.length;

    return Scaffold(
      backgroundColor: _getBackgroundColor(),
      drawer: _buildChapterDrawer(),
      body: AnnotatedRegion<SystemUiOverlayStyle>(
        value: _currentTheme == AppReadingTheme.dark || _currentTheme == AppReadingTheme.oled
            ? SystemUiOverlayStyle.light
            : SystemUiOverlayStyle.dark,
        child: SafeArea(
          child: Stack(
            children: [
              // Chapter Content
              GestureDetector(
                onTap: _toggleControls,
                child: SingleChildScrollView(
                  controller: _scrollController,
                  padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 64),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Chapter Title Header
                      Text(
                        currentChapter.title,
                        style: TextStyle(
                          fontSize: _fontSize + 6,
                          fontWeight: FontWeight.bold,
                          color: _getTextColor(),
                          height: 1.3,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Container(
                        height: 2,
                        width: 48,
                        color: const Color(0xFF10B981),
                      ),
                      if (_chapterStats != null) ...[
                        const SizedBox(height: 8),
                        Text(
                          '~${_chapterStats!.readingMinutes} মিনিট পড়া • ${_chapterStats!.words} শব্দ',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w500,
                            color: _getTextColor().withValues(alpha: 0.6),
                          ),
                        ),
                      ],
                      const SizedBox(height: 20),

                      // Chapter Body Text
                      SelectableText(
                        currentChapter.content,
                        style: TextStyle(
                          fontSize: _fontSize,
                          height: _lineHeight,
                          color: _getTextColor(),
                          letterSpacing: 0.2,
                        ),
                      ),
                      const SizedBox(height: 48),

                      // Chapter Navigation Buttons at bottom
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          if (_currentChapterIndex > 0)
                            ElevatedButton.icon(
                              icon: const Icon(Icons.arrow_back_rounded, size: 16),
                              label: const Text('পূর্ববর্তী অধ্যায়'),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: _getToolbarBgColor(),
                                foregroundColor: _getToolbarTextColor(),
                              ),
                              onPressed: () => _goToChapter(_currentChapterIndex - 1),
                            )
                          else
                            const SizedBox.shrink(),
                          if (_currentChapterIndex < totalChapters - 1)
                            ElevatedButton.icon(
                              icon: const Icon(Icons.arrow_forward_rounded, size: 16),
                              label: const Text('পরবর্তী অধ্যায়'),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: const Color(0xFF10B981),
                                foregroundColor: Colors.white,
                              ),
                              onPressed: () => _goToChapter(_currentChapterIndex + 1),
                            )
                          else
                            const Text('সমাপ্ত', style: TextStyle(fontWeight: FontWeight.bold)),
                        ],
                      ),
                      const SizedBox(height: 40),
                    ],
                  ),
                ),
              ),

              // Screen Dimmer Overlay
              if (_screenDimLevel > 0.0)
                Positioned.fill(
                  child: IgnorePointer(
                    child: Container(
                      color: Colors.black.withValues(alpha: _screenDimLevel),
                    ),
                  ),
                ),

              // Top Controls Bar
              if (_showControls && !_isSearchActive)
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  child: _buildTopBar(),
                ),

              // Top Search Bar & Results
              if (_isSearchActive)
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  child: _buildSearchOverlay(),
                ),

              // Bottom Controls Bar
              if (_showControls)
                Positioned(
                  bottom: 0,
                  left: 0,
                  right: 0,
                  child: _buildBottomBar(totalChapters),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildTopBar() {
    return Container(
      decoration: BoxDecoration(
        color: _getToolbarBgColor(),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.08),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
      child: Row(
        children: [
          IconButton(
            icon: Icon(Icons.arrow_back_rounded, color: _getToolbarTextColor()),
            onPressed: () => Navigator.of(context).pop(),
          ),
          Builder(
            builder: (ctx) => IconButton(
              icon: Icon(Icons.menu_book_rounded, color: _getToolbarTextColor()),
              tooltip: 'সূচিপত্র',
              onPressed: () => Scaffold.of(ctx).openDrawer(),
            ),
          ),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  _epubData?.title ?? widget.book.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.bold,
                    color: _getToolbarTextColor(),
                  ),
                ),
                Text(
                  _epubData?.author ?? 'অজানা লেখক',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 11,
                    color: _getToolbarTextColor().withValues(alpha: 0.7),
                  ),
                ),
              ],
            ),
          ),
          // Search Button
          IconButton(
            icon: Icon(Icons.search_rounded, color: _getToolbarTextColor()),
            tooltip: 'বইয়ের ভেতর খুঁজুন',
            onPressed: () {
              setState(() => _isSearchActive = true);
            },
          ),
          // Chapter Bookmark Button
          IconButton(
            icon: Icon(
              _bookmarks.any((b) => b['page'] == _currentChapterIndex + 1)
                  ? Icons.bookmark_rounded
                  : Icons.bookmark_border_rounded,
              color: _bookmarks.any((b) => b['page'] == _currentChapterIndex + 1)
                  ? const Color(0xFFF59E0B)
                  : _getToolbarTextColor(),
            ),
            tooltip: 'অধ্যায় বুকমার্ক',
            onPressed: _toggleChapterBookmark,
          ),
          // Screen Orientation Button
          IconButton(
            icon: Icon(
              _orientationMode == ScreenOrientationMode.autoRotate
                  ? Icons.screen_rotation_rounded
                  : (_orientationMode == ScreenOrientationMode.landscape
                      ? Icons.stay_current_landscape_rounded
                      : Icons.stay_current_portrait_rounded),
              color: _orientationMode != ScreenOrientationMode.autoRotate
                  ? const Color(0xFF10B981)
                  : _getToolbarTextColor(),
            ),
            tooltip: 'স্ক্রিন ঘোরান',
            onPressed: _toggleOrientation,
          ),
          // Brightness Dimmer Button
          IconButton(
            icon: Icon(
              _screenDimLevel > 0.0 ? Icons.brightness_medium_rounded : Icons.brightness_6_outlined,
              color: _screenDimLevel > 0.0 ? const Color(0xFFF59E0B) : _getToolbarTextColor(),
            ),
            tooltip: 'ব্রাইটনেস ডিমার',
            onPressed: _showBrightnessSheet,
          ),
          // Font size options
          IconButton(
            icon: Icon(Icons.text_fields_rounded, color: _getToolbarTextColor()),
            tooltip: 'ফন্ট সাইজ',
            onPressed: _showTypographySheet,
          ),
          // Theme Switcher Menu
          PopupMenuButton<AppReadingTheme>(
            icon: Icon(Icons.palette_outlined, color: _getToolbarTextColor()),
            tooltip: 'থিম পরিবর্তন',
            onSelected: _setTheme,
            itemBuilder: (context) => [
              _buildThemeMenuItem(AppReadingTheme.light, 'লাইট থিম', Icons.light_mode_outlined),
              _buildThemeMenuItem(AppReadingTheme.sepia, 'সেপিয়া থিম', Icons.chrome_reader_mode_outlined),
              _buildThemeMenuItem(AppReadingTheme.dark, 'ডার্ক থিম', Icons.dark_mode_outlined),
              _buildThemeMenuItem(AppReadingTheme.oled, 'অ্যামোলেড ব্ল্যাক', Icons.brightness_2_rounded),
            ],
          ),
        ],
      ),
    );
  }

  void _showBrightnessSheet() {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (context, setSheetState) {
            return SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(22),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Row(
                      children: [
                        Icon(Icons.tune_rounded, color: Color(0xFF10B981)),
                        SizedBox(width: 8),
                        Text(
                          'স্ক্রিন ও ডিসপ্লে সেটিংস',
                          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),

                    // Hardware Screen Brightness
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'মোবাইলের স্ক্রিন ব্রাইটনেস:',
                          style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                        ),
                        Text(
                          _hardwareBrightness < 0
                              ? 'সিস্টেম স্বয়ংক্রিয়'
                              : '${(_hardwareBrightness * 100).toInt()}%',
                          style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF10B981)),
                        ),
                      ],
                    ),
                    Row(
                      children: [
                        const Icon(Icons.brightness_low_rounded, size: 18, color: Colors.grey),
                        Expanded(
                          child: Slider(
                            value: _hardwareBrightness < 0 ? 0.5 : _hardwareBrightness,
                            min: 0.05,
                            max: 1.0,
                            activeColor: const Color(0xFF10B981),
                            onChanged: (val) {
                              setState(() => _hardwareBrightness = val);
                              setSheetState(() {});
                              DisplayService.setHardwareBrightness(val);
                            },
                          ),
                        ),
                        const Icon(Icons.brightness_high_rounded, size: 18, color: Colors.orange),
                        TextButton(
                          onPressed: () {
                            setState(() => _hardwareBrightness = -1.0);
                            setSheetState(() {});
                            DisplayService.setHardwareBrightness(-1.0);
                          },
                          child: const Text('অটো', style: TextStyle(fontSize: 11)),
                        ),
                      ],
                    ),
                    const Divider(height: 16),

                    // Night Dimmer (For ultra-dark night study)
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'নাইট ডিমার (চোখের সুরক্ষার জন্য বাড়তি অন্ধকার):',
                          style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                        ),
                        if (_screenDimLevel > 0)
                          TextButton(
                            onPressed: () {
                              setState(() => _screenDimLevel = 0.0);
                              setSheetState(() {});
                            },
                            child: const Text('রিসেট', style: TextStyle(fontSize: 11)),
                          ),
                      ],
                    ),
                    Row(
                      children: [
                        const Icon(Icons.wb_sunny_outlined, size: 18, color: Colors.grey),
                        Expanded(
                          child: Slider(
                            value: _screenDimLevel,
                            min: 0.0,
                            max: 0.75,
                            activeColor: Colors.deepPurpleAccent,
                            onChanged: (val) {
                              setState(() => _screenDimLevel = val);
                              setSheetState(() {});
                            },
                          ),
                        ),
                        const Icon(Icons.nightlight_round, size: 18, color: Colors.indigo),
                      ],
                    ),
                    const Divider(height: 16),

                    // Keep Screen Awake Switch
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text(
                        'পড়ার সময় স্ক্রিন সর্বদা সচল রাখুন',
                        style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                      ),
                      subtitle: const Text(
                        'বই পড়ার মাঝে ফোনের স্ক্রিন বন্ধ হওয়া ঠেকাবে',
                        style: TextStyle(fontSize: 11, color: Colors.grey),
                      ),
                      value: _keepScreenOn,
                      activeThumbColor: const Color(0xFF10B981),
                      onChanged: (val) {
                        setState(() => _keepScreenOn = val);
                        setSheetState(() {});
                        DisplayService.setKeepScreenOn(val);
                        _showToast(val ? 'স্ক্রিন অন রাখা সচল হয়েছে' : 'স্ক্রিন অন রাখা বন্ধ হয়েছে');
                      },
                    ),
                    // Volume Key Paging Switch
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text(
                        'ভলিউম বাটন দিয়ে অধ্যায় পরিবর্তন',
                        style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                      ),
                      subtitle: const Text(
                        'ভলিউম আপ/ডাউন বাটনে পূর্ববর্তী বা পরবর্তী অধ্যায়',
                        style: TextStyle(fontSize: 11, color: Colors.grey),
                      ),
                      value: _volumeKeyPaging,
                      activeThumbColor: const Color(0xFF10B981),
                      onChanged: (val) {
                        setState(() => _volumeKeyPaging = val);
                        setSheetState(() {});
                        BookPreferencesService.setVolumeKeyPagingEnabled(val);
                        DisplayService.setVolumeKeyPagingEnabled(val);
                        _showToast(val ? 'ভলিউম বাটন নেভিগেশন চালু' : 'ভলিউম বাটন নেভিগেশন বন্ধ');
                      },
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  PopupMenuItem<AppReadingTheme> _buildThemeMenuItem(
    AppReadingTheme theme,
    String title,
    IconData icon,
  ) {
    final isSelected = _currentTheme == theme;
    return PopupMenuItem(
      value: theme,
      child: Row(
        children: [
          Icon(icon, size: 20, color: isSelected ? const Color(0xFF10B981) : null),
          const SizedBox(width: 10),
          Text(
            title,
            style: TextStyle(
              fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
              color: isSelected ? const Color(0xFF10B981) : null,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBottomBar(int totalChapters) {
    return Container(
      decoration: BoxDecoration(
        color: _getToolbarBgColor(),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.08),
            blurRadius: 8,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          IconButton(
            icon: const Icon(Icons.chevron_left_rounded),
            color: _getToolbarTextColor(),
            onPressed: _currentChapterIndex > 0 ? () => _goToChapter(_currentChapterIndex - 1) : null,
          ),
          Text(
            'অধ্যায় ${_currentChapterIndex + 1} / $totalChapters',
            style: TextStyle(
              fontWeight: FontWeight.bold,
              fontSize: 13,
              color: _getToolbarTextColor(),
            ),
          ),
          IconButton(
            icon: const Icon(Icons.chevron_right_rounded),
            color: _getToolbarTextColor(),
            onPressed:
                _currentChapterIndex < totalChapters - 1 ? () => _goToChapter(_currentChapterIndex + 1) : null,
          ),
        ],
      ),
    );
  }

  Widget _buildSearchOverlay() {
    return Material(
      color: _getToolbarBgColor(),
      elevation: 6,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            child: Row(
              children: [
                IconButton(
                  icon: const Icon(Icons.close_rounded),
                  color: _getToolbarTextColor(),
                  onPressed: () {
                    _searchController.clear();
                    setState(() {
                      _isSearchActive = false;
                      _searchHits = [];
                      _lastSearchQuery = '';
                    });
                  },
                ),
                Expanded(
                  child: TextField(
                    controller: _searchController,
                    autofocus: true,
                    style: TextStyle(color: _getToolbarTextColor()),
                    decoration: InputDecoration(
                      hintText: 'পুরো বইয়ে যেকোনো শব্দ খুঁজুন...',
                      hintStyle: TextStyle(color: _getToolbarTextColor().withValues(alpha: 0.5)),
                      border: InputBorder.none,
                    ),
                    onChanged: _runEpubSearch,
                    onSubmitted: _runEpubSearch,
                  ),
                ),
                if (_lastSearchQuery.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: Text(
                      '${_searchHits.length} অধ্যায়',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.bold,
                        color: const Color(0xFF10B981),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          if (_lastSearchQuery.isNotEmpty)
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 240),
              child: _searchHits.isEmpty
                  ? Padding(
                      padding: const EdgeInsets.all(14),
                      child: Text(
                        'কোনো অধ্যায়ে "$_lastSearchQuery" পাওয়া যায়নি',
                        style: TextStyle(color: _getToolbarTextColor().withValues(alpha: 0.7), fontSize: 12),
                      ),
                    )
                  : ListView.separated(
                      shrinkWrap: true,
                      itemCount: _searchHits.length,
                      separatorBuilder: (_, _) => const Divider(height: 1),
                      itemBuilder: (ctx, idx) {
                        final hit = _searchHits[idx];
                        return ListTile(
                          dense: true,
                          title: Text(
                            '${hit.chapterTitle} (${hit.matchCount} বার)',
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 13,
                              color: _getToolbarTextColor(),
                            ),
                          ),
                          subtitle: Text(
                            hit.snippet,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 11,
                              color: _getToolbarTextColor().withValues(alpha: 0.7),
                            ),
                          ),
                          onTap: () {
                            setState(() => _isSearchActive = false);
                            _goToChapter(hit.chapterIndex);
                          },
                        );
                      },
                    ),
            ),
        ],
      ),
    );
  }

  Widget _buildChapterDrawer() {
    return Drawer(
      backgroundColor: _getToolbarBgColor(),
      child: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  const Icon(Icons.menu_book_rounded, color: Color(0xFF10B981)),
                  const SizedBox(width: 10),
                  Text(
                    'সূচিপত্র',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.bold,
                      color: _getToolbarTextColor(),
                    ),
                  ),
                ],
              ),
            ),
            const Divider(height: 1),
            Expanded(
              child: ListView.separated(
                itemCount: _epubData?.chapters.length ?? 0,
                separatorBuilder: (context, index) => const Divider(height: 1),
                itemBuilder: (context, index) {
                  final chapter = _epubData!.chapters[index];
                  final isSelected = index == _currentChapterIndex;
                  return ListTile(
                    selected: isSelected,
                    selectedTileColor: const Color(0xFF10B981).withValues(alpha: 0.12),
                    title: Text(
                      chapter.title,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
                        color: isSelected ? const Color(0xFF10B981) : _getToolbarTextColor(),
                      ),
                    ),
                    onTap: () {
                      Navigator.pop(context);
                      _goToChapter(index);
                    },
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showTypographySheet() {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (context, setSheetState) {
            return SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'পঠন সেটিংস (Typography)',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                    ),
                    const SizedBox(height: 16),
                    // Font Size
                    Row(
                      children: [
                        const Text('ফন্ট সাইজ:', style: TextStyle(fontWeight: FontWeight.w600)),
                        const Spacer(),
                        IconButton(
                          icon: const Icon(Icons.remove_circle_outline),
                          onPressed: _fontSize > 12.0
                              ? () {
                                  setState(() => _fontSize -= 1.0);
                                  setSheetState(() {});
                                  BookPreferencesService.setEpubFontSize(_fontSize);
                                }
                              : null,
                        ),
                        Text('${_fontSize.toInt()} pt', style: const TextStyle(fontWeight: FontWeight.bold)),
                        IconButton(
                          icon: const Icon(Icons.add_circle_outline),
                          onPressed: _fontSize < 32.0
                              ? () {
                                  setState(() => _fontSize += 1.0);
                                  setSheetState(() {});
                                  BookPreferencesService.setEpubFontSize(_fontSize);
                                }
                              : null,
                        ),
                      ],
                    ),
                    // Line Height
                    Row(
                      children: [
                        const Text('লাইন স্পেসিং:', style: TextStyle(fontWeight: FontWeight.w600)),
                        const Spacer(),
                        IconButton(
                          icon: const Icon(Icons.format_line_spacing),
                          onPressed: () {
                            setState(() {
                              _lineHeight = _lineHeight >= 2.2 ? 1.4 : _lineHeight + 0.3;
                            });
                            setSheetState(() {});
                            BookPreferencesService.setEpubLineHeight(_lineHeight);
                          },
                        ),
                        Text('${_lineHeight.toStringAsFixed(1)}x',
                            style: const TextStyle(fontWeight: FontWeight.bold)),
                      ],
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  Color _getBackgroundColor() {
    switch (_currentTheme) {
      case AppReadingTheme.oled:
        return Colors.black;
      case AppReadingTheme.dark:
        return const Color(0xFF121212);
      case AppReadingTheme.sepia:
        return const Color(0xFFFBF0D9);
      case AppReadingTheme.light:
        return const Color(0xFFF8FAFC);
    }
  }

  Color _getTextColor() {
    switch (_currentTheme) {
      case AppReadingTheme.oled:
        return const Color(0xFFE2E8F0);
      case AppReadingTheme.dark:
        return const Color(0xFFCBD5E1);
      case AppReadingTheme.sepia:
        return const Color(0xFF33200E);
      case AppReadingTheme.light:
        return const Color(0xFF0F172A);
    }
  }

  Color _getToolbarBgColor() {
    switch (_currentTheme) {
      case AppReadingTheme.oled:
        return const Color(0xFF0A0A0A);
      case AppReadingTheme.dark:
        return const Color(0xFF1E293B);
      case AppReadingTheme.sepia:
        return const Color(0xFFEFE2C6);
      case AppReadingTheme.light:
        return Colors.white;
    }
  }

  Color _getToolbarTextColor() {
    switch (_currentTheme) {
      case AppReadingTheme.oled:
      case AppReadingTheme.dark:
        return Colors.white;
      case AppReadingTheme.sepia:
        return const Color(0xFF452B14);
      case AppReadingTheme.light:
        return const Color(0xFF0F172A);
    }
  }
}
