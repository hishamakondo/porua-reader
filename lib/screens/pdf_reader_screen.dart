import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:syncfusion_flutter_pdfviewer/pdfviewer.dart';
import '../models/annotation_model.dart';
import '../models/book_model.dart';
import '../services/annotation_storage_service.dart';
import '../services/book_preferences_service.dart';
import '../services/display_service.dart';
import '../services/polyglot_engine_service.dart';
import '../widgets/drawing_canvas.dart';

enum ScreenOrientationMode {
  autoRotate,
  portrait,
  landscape,
}

class PdfReaderScreen extends StatefulWidget {
  final BookModel book;

  const PdfReaderScreen({super.key, required this.book});

  @override
  State<PdfReaderScreen> createState() => _PdfReaderScreenState();
}

class _PdfReaderScreenState extends State<PdfReaderScreen> {
  late PdfViewerController _pdfController;
  final GlobalKey<SfPdfViewerState> _pdfViewerKey = GlobalKey();

  AppReadingTheme _currentTheme = AppReadingTheme.light;
  bool _showControls = true;
  int _currentPage = 1;
  int _totalPages = 1;

  // Screen Rotation
  ScreenOrientationMode _orientationMode = ScreenOrientationMode.autoRotate;

  // Hardware Brightness (0.0 to 1.0, or -1 for system auto)
  double _hardwareBrightness = -1.0;
  // Night Dimmer (0.0 to 0.75 for extra dark mode)
  double _screenDimLevel = 0.0;
  // Keep Screen Awake & Volume Key Paging
  bool _keepScreenOn = true;
  bool _volumeKeyPaging = false;
  StreamSubscription<String>? _volumeSub;

  // Text Search
  bool _isSearchActive = false;
  final TextEditingController _searchWordController = TextEditingController();
  PdfTextSearchResult _searchResult = PdfTextSearchResult();

  // Annotation & Drawing state (Mapped PER PAGE)
  bool _isAnnotationActive = false;
  AnnotationTool _currentTool = AnnotationTool.highlighter;
  Color _selectedPenColor = const Color(0xFFEF4444); // Red default
  Color _selectedHighlighterColor = const Color(0xFFFBBF24); // Yellow highlighter
  double _penWidth = 3.0;
  double _highlighterWidth = 22.0;
  bool _showSaveIndicator = false;

  // Page -> List of strokes
  Map<int, List<AnnotationStroke>> _pageAnnotations = {};

  // Bookmarks
  List<Map<String, dynamic>> _bookmarks = [];

  // Classic true Sepia color matrix
  static const ColorFilter _sepiaFilter = ColorFilter.matrix([
    0.393, 0.769, 0.189, 0, 0,
    0.349, 0.686, 0.168, 0, 0,
    0.272, 0.534, 0.131, 0, 0,
    0, 0, 0, 1, 0,
  ]);

  // High-contrast inverted Night/Dark mode matrix
  static const ColorFilter _darkInvertFilter = ColorFilter.matrix([
    -1, 0, 0, 0, 255,
    0, -1, 0, 0, 255,
    0, 0, -1, 0, 255,
    0, 0, 0, 1, 0,
  ]);

  @override
  void initState() {
    super.initState();
    _pdfController = PdfViewerController();
    _loadAllData();
    // Keep screen on while reading
    DisplayService.setKeepScreenOn(true);
    _volumeSub = DisplayService.volumeKeyEvents.listen((event) {
      if (!mounted || !_volumeKeyPaging) return;
      if (event == 'volume_up') {
        _pdfController.previousPage();
      } else if (event == 'volume_down') {
        _pdfController.nextPage();
      }
    });
  }

  @override
  void dispose() {
    _volumeSub?.cancel();
    DisplayService.setVolumeKeyPagingEnabled(false);
    _searchWordController.dispose();
    _searchResult.dispose();

    // Reset hardware brightness and wake lock on exit
    DisplayService.setHardwareBrightness(-1.0);
    DisplayService.setKeepScreenOn(false);

    // Reset orientation to system auto-rotate on exit
    SystemChrome.setPreferredOrientations([
      DeviceOrientation.portraitUp,
      DeviceOrientation.portraitDown,
      DeviceOrientation.landscapeLeft,
      DeviceOrientation.landscapeRight,
    ]);
    super.dispose();
  }

  Future<void> _loadAllData() async {
    final theme = await BookPreferencesService.getReadingTheme();
    final bookmarks = await BookPreferencesService.getBookmarks(widget.book.path);
    final progress = await BookPreferencesService.getBookProgress(widget.book.path);
    final savedAnnotations = await AnnotationStorageService.loadAnnotations(widget.book.path);
    final volumePaging = await BookPreferencesService.isVolumeKeyPagingEnabled();
    await DisplayService.setVolumeKeyPagingEnabled(volumePaging);

    if (mounted) {
      setState(() {
        _currentTheme = theme;
        _bookmarks = bookmarks;
        _pageAnnotations = savedAnnotations;
        _volumeKeyPaging = volumePaging;
        if (progress != null && progress['page'] != null) {
          _currentPage = progress['page'] as int;
        }
      });
    }
  }

  void _onDocumentLoaded(PdfDocumentLoadedDetails details) {
    setState(() {
      _totalPages = details.document.pages.count;
    });

    if (widget.book.lastReadPage > 1 && widget.book.lastReadPage <= _totalPages) {
      _pdfController.jumpToPage(widget.book.lastReadPage);
    }
  }

  void _onPageChanged(PdfPageChangedDetails details) {
    setState(() {
      _currentPage = details.newPageNumber;
    });

    BookPreferencesService.saveBookProgress(
      path: widget.book.path,
      page: details.newPageNumber,
      totalPages: _totalPages,
    );
  }

  void _toggleControls() {
    if (!_isAnnotationActive && !_isSearchActive) {
      setState(() {
        _showControls = !_showControls;
      });
    }
  }

  void _setTheme(AppReadingTheme theme) {
    setState(() {
      _currentTheme = theme;
    });
    BookPreferencesService.setReadingTheme(theme);
  }

  // Toggle Screen Orientation (Auto -> Portrait -> Landscape)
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
        _showToast('স্বয়ংক্রিয় রোটেশন (Auto-Rotate) চালু হয়েছে');
      }
    });
  }

  // Zoom adjustments
  void _zoomIn() {
    final next = (_pdfController.zoomLevel + 0.25).clamp(1.0, 3.5);
    _pdfController.zoomLevel = next;
    _showToast('জুম: ${(next * 100).toInt()}%');
  }

  void _zoomOut() {
    final next = (_pdfController.zoomLevel - 0.25).clamp(1.0, 3.5);
    _pdfController.zoomLevel = next;
    _showToast('জুম: ${(next * 100).toInt()}%');
  }

  void _zoomReset() {
    _pdfController.zoomLevel = 1.0;
    _showToast('জুম স্বাভাবিক (১০০%)');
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

  // Annotation management
  void _onStrokeAdded(AnnotationStroke stroke) {
    setState(() {
      final list = _pageAnnotations[_currentPage] ?? [];
      list.add(stroke);
      _pageAnnotations[_currentPage] = list;
      _showSaveIndicator = true;
    });

    _persistAnnotations();
    Future.delayed(const Duration(seconds: 1), () {
      if (mounted) setState(() => _showSaveIndicator = false);
    });
  }

  void _onStrokeErased(AnnotationStroke stroke) {
    setState(() {
      final list = _pageAnnotations[_currentPage] ?? [];
      list.remove(stroke);
      _pageAnnotations[_currentPage] = list;
      _showSaveIndicator = true;
    });

    _persistAnnotations();
    Future.delayed(const Duration(seconds: 1), () {
      if (mounted) setState(() => _showSaveIndicator = false);
    });
  }

  void _undoStroke() {
    final list = _pageAnnotations[_currentPage];
    if (list != null && list.isNotEmpty) {
      setState(() {
        list.removeLast();
      });
      _persistAnnotations();
    }
  }

  void _clearCurrentPageAnnotations() {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('পৃষ্ঠা পরিষ্কার করুন'),
        content: Text('পৃষ্ঠা $_currentPage এর সমস্ত দাগ ও হাইলাইট মুছে ফেলতে চান?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('বাতিল'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.redAccent, foregroundColor: Colors.white),
            onPressed: () {
              Navigator.pop(ctx);
              setState(() {
                _pageAnnotations[_currentPage]?.clear();
              });
              _persistAnnotations();
              _showToast('পৃষ্ঠা $_currentPage এর সমস্ত দাগ মুছে ফেলা হয়েছে');
            },
            child: const Text('মুছে ফেলুন'),
          ),
        ],
      ),
    );
  }

  void _persistAnnotations() {
    AnnotationStorageService.saveAnnotations(widget.book.path, _pageAnnotations);
  }

  // Search in Document
  void _startSearch(String query) {
    if (query.trim().isEmpty) return;
    _searchResult = _pdfController.searchText(query);
    _searchResult.addListener(() {
      if (mounted) setState(() {});
    });
  }

  Future<void> _toggleBookmark() async {
    final isBookmarked = _bookmarks.any((b) => b['page'] == _currentPage);
    if (isBookmarked) {
      await BookPreferencesService.removeBookmark(
        path: widget.book.path,
        page: _currentPage,
      );
      _showToast('পৃষ্ঠা $_currentPage বুকমার্ক সরানো হয়েছে');
    } else {
      await BookPreferencesService.addBookmark(
        path: widget.book.path,
        page: _currentPage,
        label: 'পৃষ্ঠা $_currentPage',
      );
      _showToast('পৃষ্ঠা $_currentPage বুকমার্কে যুক্ত হয়েছে');
    }
    final updated = await BookPreferencesService.getBookmarks(widget.book.path);
    if (mounted) setState(() => _bookmarks = updated);
  }

  @override
  Widget build(BuildContext context) {
    final isBookmarked = _bookmarks.any((b) => b['page'] == _currentPage);
    final currentPageStrokes = _pageAnnotations[_currentPage] ?? [];

    return Scaffold(
      backgroundColor: _getBackgroundColor(),
      body: AnnotatedRegion<SystemUiOverlayStyle>(
        value: _currentTheme == AppReadingTheme.dark || _currentTheme == AppReadingTheme.oled
            ? SystemUiOverlayStyle.light
            : SystemUiOverlayStyle.dark,
        child: SafeArea(
          child: Stack(
            children: [
              // PDF Viewer with Filter
              GestureDetector(
                onTap: _toggleControls,
                child: _buildFilteredPdfViewer(),
              ),

              // Drawing, Highlighting & Signature Overlay (Specific to Current Page)
              Positioned.fill(
                child: DrawingCanvas(
                  isDrawingActive: _isAnnotationActive,
                  currentTool: _currentTool,
                  selectedColor: _currentTool == AnnotationTool.highlighter
                      ? _selectedHighlighterColor
                      : _selectedPenColor,
                  strokeWidth: _currentTool == AnnotationTool.highlighter
                      ? _highlighterWidth
                      : _penWidth,
                  strokes: currentPageStrokes,
                  onStrokeAdded: _onStrokeAdded,
                  onStrokeErased: _onStrokeErased,
                ),
              ),

              // Night Dimmer Overlay
              if (_screenDimLevel > 0.0)
                Positioned.fill(
                  child: IgnorePointer(
                    child: Container(
                      color: Colors.black.withValues(alpha: _screenDimLevel),
                    ),
                  ),
                ),

              // Auto-save Indicator Badge
              if (_showSaveIndicator)
                Positioned(
                  top: 60,
                  right: 16,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: const Color(0xFF10B981),
                      borderRadius: BorderRadius.circular(12),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(alpha: 0.15),
                          blurRadius: 6,
                        ),
                      ],
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.check, size: 14, color: Colors.white),
                        SizedBox(width: 4),
                        Text(
                          'সংরক্ষিত',
                          style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold),
                        ),
                      ],
                    ),
                  ),
                ),

              // Top App Bar
              if (_showControls && !_isAnnotationActive && !_isSearchActive)
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  child: _buildTopBar(isBookmarked),
                ),

              // Top Search Bar
              if (_isSearchActive)
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  child: _buildSearchBar(),
                ),

              // Bottom Control Bar
              if (_showControls && !_isAnnotationActive && !_isSearchActive)
                Positioned(
                  bottom: 0,
                  left: 0,
                  right: 0,
                  child: _buildBottomControls(),
                ),

              // Dedicated Annotation Toolbar (Highlight, Pen, Eraser, Clear)
              if (_isAnnotationActive)
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  child: _buildAnnotationToolbar(),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildFilteredPdfViewer() {
    Widget viewer = SfPdfViewer.file(
      File(widget.book.path),
      key: _pdfViewerKey,
      controller: _pdfController,
      canShowScrollHead: false,
      canShowScrollStatus: false,
      canShowPaginationDialog: false,
      enableTextSelection: true,
      onDocumentLoaded: _onDocumentLoaded,
      onPageChanged: _onPageChanged,
    );

    if (_currentTheme == AppReadingTheme.dark || _currentTheme == AppReadingTheme.oled) {
      return ColorFiltered(
        colorFilter: _darkInvertFilter,
        child: viewer,
      );
    } else if (_currentTheme == AppReadingTheme.sepia) {
      return ColorFiltered(
        colorFilter: _sepiaFilter,
        child: viewer,
      );
    }
    return viewer;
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

  Widget _buildTopBar(bool isBookmarked) {
    return Container(
      decoration: BoxDecoration(
        color: _getToolbarBgColor(),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.12),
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
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  widget.book.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.bold,
                    color: _getToolbarTextColor(),
                  ),
                ),
                Text(
                  'ফোল্ডার: ${widget.book.folderName}',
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

          // In-Document Search Button
          IconButton(
            icon: Icon(Icons.search_rounded, color: _getToolbarTextColor()),
            tooltip: 'শব্দ খুঁজুন',
            onPressed: () {
              setState(() {
                _isSearchActive = true;
              });
            },
          ),

          // Screen Orientation Toggle Button
          IconButton(
            icon: Icon(
              _orientationMode == ScreenOrientationMode.autoRotate
                  ? Icons.screen_rotation_rounded
                  : (_orientationMode == ScreenOrientationMode.landscape
                      ? Icons.stay_current_landscape_rounded
                      : Icons.stay_current_portrait_rounded),
              color: _orientationMode != ScreenOrientationMode.autoRotate
                  ? const Color(0xFF0284C7)
                  : _getToolbarTextColor(),
            ),
            tooltip: 'স্ক্রিন ঘোরান (Rotation)',
            onPressed: _toggleOrientation,
          ),

          // Hardware Screen Brightness & Keep Awake Sheet Button
          IconButton(
            icon: Icon(
              _hardwareBrightness >= 0.0 || _screenDimLevel > 0.0
                  ? Icons.brightness_medium_rounded
                  : Icons.brightness_6_outlined,
              color: _hardwareBrightness >= 0.0 || _screenDimLevel > 0.0
                  ? const Color(0xFFF59E0B)
                  : _getToolbarTextColor(),
            ),
            tooltip: 'ব্রাইটনেস ও স্ক্রিন সেটিংস',
            onPressed: _showBrightnessAndDisplaySheet,
          ),

          // Bookmark Toggle
          IconButton(
            icon: Icon(
              isBookmarked ? Icons.bookmark_rounded : Icons.bookmark_border_rounded,
              color: isBookmarked ? const Color(0xFFF59E0B) : _getToolbarTextColor(),
            ),
            tooltip: 'বুকমার্ক করুন',
            onPressed: _toggleBookmark,
          ),

          // Drawing & Highlighting Tool Mode
          IconButton(
            icon: const Icon(Icons.edit_note_rounded, color: Color(0xFF0284C7)),
            tooltip: 'দাগানো / সাইন / হাইলাইট',
            onPressed: () {
              setState(() {
                _isAnnotationActive = true;
              });
            },
          ),

          // Theme Switcher Menu
          PopupMenuButton<AppReadingTheme>(
            icon: Icon(Icons.palette_outlined, color: _getToolbarTextColor()),
            tooltip: 'থিম পরিবর্তন',
            onSelected: _setTheme,
            itemBuilder: (context) => [
              _buildThemeMenuItem(AppReadingTheme.light, 'লাইট থিম (স্বাভাবিক)', Icons.light_mode_outlined),
              _buildThemeMenuItem(AppReadingTheme.sepia, 'সেপিয়া থিম (চোখের আরাম)', Icons.chrome_reader_mode_outlined),
              _buildThemeMenuItem(AppReadingTheme.dark, 'ডার্ক থিম (রাত)', Icons.dark_mode_outlined),
              _buildThemeMenuItem(AppReadingTheme.oled, 'অ্যামোলেড ব্ল্যাক', Icons.brightness_2_rounded),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildSearchBar() {
    return Container(
      decoration: BoxDecoration(
        color: _getToolbarBgColor(),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.15),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      child: Row(
        children: [
          IconButton(
            icon: const Icon(Icons.close_rounded),
            color: _getToolbarTextColor(),
            onPressed: () {
              _searchResult.clear();
              _searchWordController.clear();
              setState(() {
                _isSearchActive = false;
              });
            },
          ),
          Expanded(
            child: TextField(
              controller: _searchWordController,
              autofocus: true,
              style: TextStyle(color: _getToolbarTextColor()),
              decoration: InputDecoration(
                hintText: 'ডকুমেন্টে যেকোনো শব্দ খুঁজুন...',
                hintStyle: TextStyle(color: _getToolbarTextColor().withValues(alpha: 0.5)),
                border: InputBorder.none,
              ),
              onSubmitted: _startSearch,
            ),
          ),
          if (_searchResult.hasResult)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6),
              child: Text(
                '${_searchResult.currentInstanceIndex}/${_searchResult.totalInstanceCount}',
                style: TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 12,
                  color: _getToolbarTextColor(),
                ),
              ),
            ),
          IconButton(
            icon: const Icon(Icons.navigate_before_rounded),
            color: _getToolbarTextColor(),
            onPressed: _searchResult.hasResult ? _searchResult.previousInstance : null,
          ),
          IconButton(
            icon: const Icon(Icons.navigate_next_rounded),
            color: _getToolbarTextColor(),
            onPressed: _searchResult.hasResult ? _searchResult.nextInstance : null,
          ),
        ],
      ),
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
          Icon(icon, size: 20, color: isSelected ? const Color(0xFF0284C7) : null),
          const SizedBox(width: 10),
          Text(
            title,
            style: TextStyle(
              fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
              color: isSelected ? const Color(0xFF0284C7) : null,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBottomControls() {
    return Container(
      decoration: BoxDecoration(
        color: _getToolbarBgColor(),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.12),
            blurRadius: 8,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // Page Info & Jumper Slider
          Row(
            children: [
              Text(
                '$_currentPage',
                style: TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 13,
                  color: _getToolbarTextColor(),
                ),
              ),
              Expanded(
                child: SliderTheme(
                  data: SliderTheme.of(context).copyWith(
                    activeTrackColor: const Color(0xFF0284C7),
                    inactiveTrackColor: _getToolbarTextColor().withValues(alpha: 0.2),
                    thumbColor: const Color(0xFF0284C7),
                    overlayColor: const Color(0xFF0284C7).withValues(alpha: 0.2),
                    trackHeight: 3.5,
                  ),
                  child: Slider(
                    value: _currentPage.toDouble().clamp(1.0, _totalPages.toDouble()),
                    min: 1.0,
                    max: _totalPages > 0 ? _totalPages.toDouble() : 1.0,
                    divisions: _totalPages > 1 ? _totalPages - 1 : 1,
                    onChanged: (val) {
                      final targetPage = val.toInt();
                      _pdfController.jumpToPage(targetPage);
                    },
                  ),
                ),
              ),
              Text(
                '$_totalPages',
                style: TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 13,
                  color: _getToolbarTextColor(),
                ),
              ),
            ],
          ),

          // Zoom & Quick Actions Row
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              // Zoom Controls
              Row(
                children: [
                  IconButton(
                    icon: const Icon(Icons.zoom_out_rounded, size: 20),
                    tooltip: 'স্ক্রিন ছোট করুন',
                    color: _getToolbarTextColor(),
                    onPressed: _zoomOut,
                  ),
                  TextButton(
                    onPressed: _zoomReset,
                    child: Text(
                      '১০০%',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.bold,
                        color: _getToolbarTextColor(),
                      ),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.zoom_in_rounded, size: 20),
                    tooltip: 'স্ক্রিন বড় করুন',
                    color: _getToolbarTextColor(),
                    onPressed: _zoomIn,
                  ),
                ],
              ),

              // Highlights & Notes Drawer
              TextButton.icon(
                icon: const Icon(Icons.format_paint_outlined, size: 17),
                label: Text('নোট ও দাগ (${_getTotalAnnotationCount()})'),
                style: TextButton.styleFrom(foregroundColor: _getToolbarTextColor()),
                onPressed: _showStudyNotesSheet,
              ),

              // Enter Annotate Button
              ElevatedButton.icon(
                icon: const Icon(Icons.border_color_rounded, size: 16),
                label: const Text('দাগান / সাইন'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0284C7),
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                ),
                onPressed: () {
                  setState(() {
                    _isAnnotationActive = true;
                  });
                },
              ),
            ],
          ),
        ],
      ),
    );
  }

  int _getTotalAnnotationCount() {
    int total = 0;
    _pageAnnotations.forEach((_, strokes) {
      total += strokes.length;
    });
    return total;
  }

  // Enhanced Annotation Toolbar (Highlighter, Pen, Eraser, Clear, Undo)
  Widget _buildAnnotationToolbar() {
    final highlighterColors = [
      const Color(0xFFFBBF24), // Yellow
      const Color(0xFF34D399), // Emerald
      const Color(0xFFF472B6), // Pink
      const Color(0xFF38BDF8), // Cyan
      const Color(0xFFFB923C), // Orange
    ];

    final penColors = [
      const Color(0xFFEF4444), // Red
      const Color(0xFF1D4ED8), // Blue
      Colors.black,
      const Color(0xFF15803D), // Forest Green
      Colors.white,
    ];

    final currentPageStrokes = _pageAnnotations[_currentPage] ?? [];

    return Container(
      decoration: BoxDecoration(
        color: const Color(0xFF0F172A),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.35),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      padding: const EdgeInsets.fromLTRB(10, 8, 10, 10),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              // Tool: Highlighter
              _buildToolButton(
                tool: AnnotationTool.highlighter,
                icon: Icons.border_color_rounded,
                label: 'হাইলাইটার',
              ),
              const SizedBox(width: 6),

              // Tool: Pen / Sign
              _buildToolButton(
                tool: AnnotationTool.pen,
                icon: Icons.edit_rounded,
                label: 'পেন / সাইন',
              ),
              const SizedBox(width: 6),

              // Tool: Eraser
              _buildToolButton(
                tool: AnnotationTool.eraser,
                icon: Icons.auto_fix_normal_rounded,
                label: 'ইরেজার',
              ),
              const Spacer(),

              // Undo
              IconButton(
                icon: const Icon(Icons.undo_rounded, color: Colors.white70, size: 20),
                tooltip: 'পেছনে যান (Undo)',
                onPressed: currentPageStrokes.isNotEmpty ? _undoStroke : null,
              ),

              // Clear Page
              IconButton(
                icon: const Icon(Icons.delete_sweep_rounded, color: Colors.redAccent, size: 22),
                tooltip: 'পৃষ্ঠার দাগ মুছুন',
                onPressed: currentPageStrokes.isNotEmpty ? _clearCurrentPageAnnotations : null,
              ),

              // Done Button
              IconButton(
                icon: const Icon(Icons.check_circle_rounded, color: Color(0xFF10B981), size: 26),
                tooltip: 'সম্পন্ন',
                onPressed: () {
                  setState(() {
                    _isAnnotationActive = false;
                  });
                },
              ),
            ],
          ),
          const SizedBox(height: 8),

          // Row 2: Color Palette & Width based on active tool
          if (_currentTool == AnnotationTool.highlighter)
            Row(
              children: [
                const Text('রং:', style: TextStyle(color: Colors.white70, fontSize: 11)),
                const SizedBox(width: 8),
                ...highlighterColors.map((c) {
                  final isSelected = _selectedHighlighterColor == c;
                  return GestureDetector(
                    onTap: () => setState(() => _selectedHighlighterColor = c),
                    child: Container(
                      margin: const EdgeInsets.symmetric(horizontal: 4),
                      width: isSelected ? 26 : 20,
                      height: isSelected ? 26 : 20,
                      decoration: BoxDecoration(
                        color: c,
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: isSelected ? Colors.white : Colors.white24,
                          width: isSelected ? 2.5 : 1,
                        ),
                      ),
                    ),
                  );
                }),
                const Spacer(),
                const Text('সাইজ:', style: TextStyle(color: Colors.white70, fontSize: 11)),
                SizedBox(
                  width: 100,
                  child: SliderTheme(
                    data: SliderTheme.of(context).copyWith(
                      activeTrackColor: _selectedHighlighterColor,
                      thumbColor: Colors.white,
                      trackHeight: 2.5,
                    ),
                    child: Slider(
                      value: _highlighterWidth,
                      min: 10.0,
                      max: 36.0,
                      onChanged: (w) => setState(() => _highlighterWidth = w),
                    ),
                  ),
                ),
              ],
            )
          else if (_currentTool == AnnotationTool.pen)
            Row(
              children: [
                const Text('রং:', style: TextStyle(color: Colors.white70, fontSize: 11)),
                const SizedBox(width: 8),
                ...penColors.map((c) {
                  final isSelected = _selectedPenColor == c;
                  return GestureDetector(
                    onTap: () => setState(() => _selectedPenColor = c),
                    child: Container(
                      margin: const EdgeInsets.symmetric(horizontal: 4),
                      width: isSelected ? 26 : 20,
                      height: isSelected ? 26 : 20,
                      decoration: BoxDecoration(
                        color: c,
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: isSelected ? const Color(0xFF0284C7) : Colors.white24,
                          width: isSelected ? 2.5 : 1,
                        ),
                      ),
                    ),
                  );
                }),
                const Spacer(),
                const Text('সাইজ:', style: TextStyle(color: Colors.white70, fontSize: 11)),
                SizedBox(
                  width: 100,
                  child: SliderTheme(
                    data: SliderTheme.of(context).copyWith(
                      activeTrackColor: _selectedPenColor,
                      thumbColor: Colors.white,
                      trackHeight: 2.5,
                    ),
                    child: Slider(
                      value: _penWidth,
                      min: 1.5,
                      max: 8.0,
                      onChanged: (w) => setState(() => _penWidth = w),
                    ),
                  ),
                ),
              ],
            )
          else
            Container(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: const Row(
                children: [
                  Icon(Icons.info_outline, size: 14, color: Colors.white60),
                  SizedBox(width: 6),
                  Text(
                    'ইরেজার চালু আছে: যেকোনো দাগের ওপর আঙুল ঘষলেই তা মুছে যাবে।',
                    style: TextStyle(color: Colors.white70, fontSize: 11),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildToolButton({
    required AnnotationTool tool,
    required IconData icon,
    required String label,
  }) {
    final isSelected = _currentTool == tool;
    return InkWell(
      borderRadius: BorderRadius.circular(8),
      onTap: () => setState(() => _currentTool = tool),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
        decoration: BoxDecoration(
          color: isSelected ? const Color(0xFF0284C7) : Colors.white.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 15, color: isSelected ? Colors.white : Colors.white70),
            const SizedBox(width: 4),
            Text(
              label,
              style: TextStyle(
                fontSize: 11,
                fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
                color: isSelected ? Colors.white : Colors.white70,
              ),
            ),
          ],
        ),
      ),
    );
  }

  // Combined Hardware Brightness, Night Dimmer & Keep Screen Awake Sheet
  void _showBrightnessAndDisplaySheet() {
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
                        Icon(Icons.tune_rounded, color: Color(0xFF0284C7)),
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
                          style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0284C7)),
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
                            activeColor: const Color(0xFF0284C7),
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
                        'ভলিউম বাটন দিয়ে পাতা উল্টানো',
                        style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                      ),
                      subtitle: const Text(
                        'ভলিউম আপ/ডাউন বাটনে আগের বা পরের পাতায় যান',
                        style: TextStyle(fontSize: 11, color: Colors.grey),
                      ),
                      value: _volumeKeyPaging,
                      activeThumbColor: const Color(0xFF0284C7),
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

  // Highlights & Notes Summary Drawer
  void _showStudyNotesSheet() {
    final pagesWithAnnotations = _pageAnnotations.keys.toList()..sort();

    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        if (pagesWithAnnotations.isEmpty) {
          return const Padding(
            padding: EdgeInsets.all(32),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.edit_note_rounded, size: 48, color: Colors.grey),
                SizedBox(height: 12),
                Text(
                  'কোনো দাগ বা নোট নেই',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                ),
                SizedBox(height: 6),
                Text(
                  'পড়ার সময় হাইলাইটার বা পেন দিয়ে দাগালে সমস্ত নোটের তালিকা এখানে জমা হবে।',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Colors.grey, fontSize: 13),
                ),
              ],
            ),
          );
        }

        return SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Padding(
                padding: const EdgeInsets.all(16),
                child: Row(
                  children: [
                    const Icon(Icons.format_paint_outlined, color: Color(0xFF0284C7)),
                    const SizedBox(width: 8),
                    const Expanded(
                      child: Text(
                        'বইয়ের হাইলাইট ও স্টাডি নোট',
                        style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                      ),
                    ),
                    Text(
                      '${pagesWithAnnotations.length} পাতা',
                      style: const TextStyle(fontSize: 12, color: Colors.grey),
                    ),
                    const SizedBox(width: 8),
                    IconButton(
                      icon: const Icon(Icons.ios_share_rounded, size: 20, color: Color(0xFF0284C7)),
                      tooltip: 'নোট এক্সপোর্ট / শেয়ার',
                      onPressed: () async {
                        final bookmarkLines = _bookmarks
                            .map((b) => '${b['label'] ?? 'পৃষ্ঠা ${b['page']}'} (পৃষ্ঠা ${b['page']})')
                            .toList();
                        final annotationLines = pagesWithAnnotations.map((pageNum) {
                          final strokes = _pageAnnotations[pageNum] ?? [];
                          final highCount = strokes.where((s) => s.isHighlighter).length;
                          final penCount = strokes.where((s) => !s.isHighlighter).length;
                          return 'পৃষ্ঠা $pageNum: $highCount টি হাইলাইট, $penCount টি সাইন/নোট';
                        }).toList();
                        final markdown = PolyglotEngineService.formatStudyNotesMarkdown(
                          title: widget.book.title,
                          author: widget.book.folderName,
                          bookmarks: bookmarkLines,
                          annotations: annotationLines,
                        );
                        await Clipboard.setData(ClipboardData(text: markdown));
                        final shared = await DisplayService.shareStudyNotes(
                          title: '${widget.book.title} - স্টাডি নোট',
                          content: markdown,
                        );
                        if (mounted) {
                          _showToast(
                            shared
                                ? 'Markdown নোট শেয়ার ও কপি করা হয়েছে'
                                : 'Markdown নোট ক্লিপবোর্ডে কপি করা হয়েছে',
                          );
                        }
                      },
                    ),
                  ],
                ),
              ),
              const Divider(height: 1),
              Expanded(
                child: ListView.separated(
                  itemCount: pagesWithAnnotations.length,
                  separatorBuilder: (context, index) => const Divider(height: 1),
                  itemBuilder: (context, index) {
                    final pageNum = pagesWithAnnotations[index];
                    final strokes = _pageAnnotations[pageNum] ?? [];
                    final highCount = strokes.where((s) => s.isHighlighter).length;
                    final penCount = strokes.where((s) => !s.isHighlighter).length;

                    return ListTile(
                      leading: CircleAvatar(
                        radius: 16,
                        backgroundColor: const Color(0xFF0284C7).withValues(alpha: 0.15),
                        child: Text(
                          '$pageNum',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                            color: Color(0xFF0284C7),
                          ),
                        ),
                      ),
                      title: Text('পৃষ্ঠা $pageNum'),
                      subtitle: Text(
                        '${highCount > 0 ? '$highCount টি হাইলাইট ' : ''}${penCount > 0 ? '$penCount টি সাইন/নোট' : ''}',
                        style: const TextStyle(fontSize: 12),
                      ),
                      trailing: const Icon(Icons.arrow_forward_ios_rounded, size: 14),
                      onTap: () {
                        Navigator.pop(ctx);
                        _pdfController.jumpToPage(pageNum);
                      },
                    );
                  },
                ),
              ),
            ],
          ),
        );
      },
    );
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
