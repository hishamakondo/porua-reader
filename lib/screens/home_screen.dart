import 'package:flutter/material.dart';
import 'package:permission_handler/permission_handler.dart';
import '../models/book_model.dart';
import '../services/book_preferences_service.dart';
import '../services/display_service.dart';
import '../services/polyglot_engine_service.dart';
import '../services/storage_scanner_service.dart';
import '../services/thumbnail_service.dart';
import '../widgets/book_card.dart';
import 'epub_reader_screen.dart';
import 'pdf_reader_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<BookModel> _allBooks = [];
  List<BookModel> _filteredBooks = [];
  Set<String> _favorites = {};

  bool _isLoading = true;
  bool _isScanning = false;
  String _scanningFolder = '';
  String _searchQuery = '';
  String _activeFilter = 'সব'; // 'সব', 'পিডিএফ', 'ইপাব', 'প্রিয়', 'সাম্প্রতিক'
  String? _selectedFolderFilter;
  bool _isGridView = true;
  bool _showPermissionBanner = false;
  String _sortMode = 'recent_file';

  final TextEditingController _searchController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _initApp();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _initApp() async {
    _isGridView = await BookPreferencesService.isGridView();
    _sortMode = await BookPreferencesService.getLibrarySortMode();
    _favorites = await BookPreferencesService.getFavorites();

    // Instant display from cache (0.01s on startup)
    final cached = await StorageScannerService.loadCachedLibrary();
    if (cached.isNotEmpty && mounted) {
      setState(() {
        _allBooks = cached;
        _isLoading = false;
      });
      _applyFilter();
    }

    await _startDeviceScan();
  }

  Future<void> _startDeviceScan() async {
    setState(() {
      _isScanning = true;
      _isLoading = _allBooks.isEmpty;
    });

    final hasPermission = await StorageScannerService.requestStoragePermission();
    if (mounted) {
      setState(() {
        _showPermissionBanner = !hasPermission;
      });
    }

    final books = await StorageScannerService.scanDeviceStorage(
      onProgress: (folder) {
        if (mounted) {
          setState(() {
            _scanningFolder = folder;
          });
        }
      },
    );

    // Sync progress and favorites for each book
    for (final b in books) {
      b.isFavorite = _favorites.contains(b.path);
      final prog = await BookPreferencesService.getBookProgress(b.path);
      if (prog != null) {
        b.lastReadPage = prog['page'] as int? ?? 0;
        b.totalPages = prog['totalPages'] as int? ?? 0;
        if (prog['lastReadAt'] != null) {
          b.lastReadAt = DateTime.fromMillisecondsSinceEpoch(prog['lastReadAt'] as int);
        }
      }
    }

    if (mounted) {
      setState(() {
        _allBooks = books;
        _isScanning = false;
        _isLoading = false;
        _scanningFolder = '';
      });
      _applyFilter();
      _generateThumbnailsInBackground();
    }
  }

  Future<void> _generateThumbnailsInBackground() async {
    for (int i = 0; i < _allBooks.length; i++) {
      final book = _allBooks[i];
      if (book.coverPath == null) {
        final thumb = await ThumbnailService.getCoverThumbnail(book.path, book.format);
        if (thumb != null && mounted) {
          setState(() {
            book.coverPath = thumb;
          });
        }
      }
    }
  }

  void _applyFilter() {
    List<BookModel> results = List.from(_allBooks);

    // Folder Filter
    if (_selectedFolderFilter != null) {
      results = results.where((b) => b.folderName == _selectedFolderFilter).toList();
    }

    // Category Filter
    if (_activeFilter == 'পিডিএফ') {
      results = results.where((b) => b.format == 'pdf').toList();
    } else if (_activeFilter == 'ইপাব') {
      results = results.where((b) => b.format == 'epub').toList();
    } else if (_activeFilter == 'প্রিয়') {
      results = results.where((b) => b.isFavorite).toList();
    } else if (_activeFilter == 'সাম্প্রতিক') {
      results = results.where((b) => b.lastReadPage > 0).toList();
      results.sort((a, b) => (b.lastReadAt ?? DateTime(2000)).compareTo(a.lastReadAt ?? DateTime(2000)));
    }

    // Search Query
    if (_searchQuery.trim().isNotEmpty) {
      final q = _searchQuery.trim().toLowerCase();
      results = results.where((b) {
        return b.title.toLowerCase().contains(q) || b.folderName.toLowerCase().contains(q);
      }).toList();
    }

    // Apply library sorting
    switch (_sortMode) {
      case 'recent_read':
        results.sort((a, b) => (b.lastReadAt ?? DateTime(2000)).compareTo(a.lastReadAt ?? DateTime(2000)));
        break;
      case 'title_asc':
        results.sort((a, b) => a.title.toLowerCase().compareTo(b.title.toLowerCase()));
        break;
      case 'size_desc':
        results.sort((a, b) => b.sizeBytes.compareTo(a.sizeBytes));
        break;
      case 'recent_file':
      default:
        results.sort((a, b) => b.modifiedAt.compareTo(a.modifiedAt));
        break;
    }

    setState(() {
      _filteredBooks = results;
    });
  }

  Future<void> _toggleFavorite(BookModel book) async {
    await BookPreferencesService.toggleFavorite(book.path);
    final favs = await BookPreferencesService.getFavorites();
    setState(() {
      _favorites = favs;
      book.isFavorite = favs.contains(book.path);
    });
    _applyFilter();
  }

  Future<void> _pickCustomFolder() async {
    final folderPath = await StorageScannerService.pickFolderDirectly();
    if (folderPath != null) {
      setState(() => _isScanning = true);
      final newBooks = await StorageScannerService.scanCustomFolder(folderPath);

      final existingPaths = _allBooks.map((b) => b.path).toSet();
      final addedBooks = <BookModel>[];

      for (final b in newBooks) {
        if (!existingPaths.contains(b.path)) {
          b.isFavorite = _favorites.contains(b.path);
          final prog = await BookPreferencesService.getBookProgress(b.path);
          if (prog != null) {
            b.lastReadPage = prog['page'] as int? ?? 0;
            b.totalPages = prog['totalPages'] as int? ?? 0;
          }
          addedBooks.add(b);
        }
      }

      setState(() {
        _allBooks.insertAll(0, addedBooks);
        _isScanning = false;
      });
      _applyFilter();
      _generateThumbnailsInBackground();

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('${addedBooks.length} টি নতুন বই যুক্ত হয়েছে'),
            backgroundColor: const Color(0xFF10B981),
          ),
        );
      }
    }
  }

  Future<void> _pickSingleFiles() async {
    final picked = await StorageScannerService.pickFilesDirectly();
    if (picked.isNotEmpty) {
      final existingPaths = _allBooks.map((b) => b.path).toSet();
      final added = picked.where((b) => !existingPaths.contains(b.path)).toList();

      for (final b in added) {
        b.isFavorite = _favorites.contains(b.path);
      }

      setState(() {
        _allBooks.insertAll(0, added);
      });
      _applyFilter();
      _generateThumbnailsInBackground();

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('${added.length} টি বই যুক্ত হয়েছে'),
            backgroundColor: const Color(0xFF10B981),
          ),
        );
      }
    }
  }

  void _openBook(BookModel book) {
    if (book.format == 'epub') {
      Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => EpubReaderScreen(book: book)),
      ).then((_) => _refreshBookState(book));
    } else {
      Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => PdfReaderScreen(book: book)),
      ).then((_) => _refreshBookState(book));
    }
  }

  Future<void> _refreshBookState(BookModel book) async {
    final prog = await BookPreferencesService.getBookProgress(book.path);
    if (prog != null && mounted) {
      setState(() {
        book.lastReadPage = prog['page'] as int? ?? book.lastReadPage;
        book.totalPages = prog['totalPages'] as int? ?? book.totalPages;
        if (prog['lastReadAt'] != null) {
          book.lastReadAt = DateTime.fromMillisecondsSinceEpoch(prog['lastReadAt'] as int);
        }
      });
      _applyFilter();
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    // Extract unique folder list for folder filtering
    final Set<String> folderSet = _allBooks.map((b) => b.folderName).toSet();

    return Scaffold(
      backgroundColor: isDark ? const Color(0xFF0F172A) : const Color(0xFFF8FAFC),
      body: SafeArea(
        child: RefreshIndicator(
          color: const Color(0xFF0284C7),
          onRefresh: _startDeviceScan,
          child: CustomScrollView(
            slivers: [
              // Modern App Header
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(18, 16, 18, 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Header Row
                      Row(
                        children: [
                          Container(
                            width: 42,
                            height: 42,
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(12),
                              boxShadow: [
                                BoxShadow(
                                  color: Colors.black.withValues(alpha: 0.12),
                                  blurRadius: 8,
                                  offset: const Offset(0, 3),
                                ),
                              ],
                            ),
                            clipBehavior: Clip.antiAlias,
                            child: Image.asset(
                              'assets/images/logo.png',
                              fit: BoxFit.cover,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text(
                                  'পড়ুয়া',
                                  style: TextStyle(
                                    fontSize: 22,
                                    fontWeight: FontWeight.bold,
                                    letterSpacing: 0.3,
                                  ),
                                ),
                                Text(
                                  'আপনার ডিভাইসের বইয়ের লাইব্রেরি',
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: isDark ? Colors.white60 : Colors.black54,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          // Reading Insights & Polyglot Engine Status
                          IconButton(
                            icon: const Icon(Icons.analytics_outlined, color: Color(0xFF0284C7)),
                            tooltip: 'পঠন পরিসংখ্যান ও ইঞ্জিন',
                            onPressed: _showReadingInsightsSheet,
                          ),
                          // Sort Menu
                          PopupMenuButton<String>(
                            icon: const Icon(Icons.sort_rounded, color: Color(0xFF0284C7)),
                            tooltip: 'বই সাজান (Sort)',
                            onSelected: (mode) {
                              setState(() => _sortMode = mode);
                              BookPreferencesService.setLibrarySortMode(mode);
                              _applyFilter();
                            },
                            itemBuilder: (context) => [
                              _buildSortItem('recent_file', 'নতুন ফাইল আগে'),
                              _buildSortItem('recent_read', 'সাম্প্রতিক পঠিত আগে'),
                              _buildSortItem('title_asc', 'নাম অনুযায়ী (A-Z)'),
                              _buildSortItem('size_desc', 'বড় ফাইল আগে'),
                            ],
                          ),
                          // View Toggle (Grid / List)
                          IconButton(
                            icon: Icon(
                              _isGridView ? Icons.view_list_rounded : Icons.grid_view_rounded,
                              color: const Color(0xFF0284C7),
                            ),
                            tooltip: _isGridView ? 'লিস্ট ভিউ' : 'গ্রিড ভিউ',
                            onPressed: () {
                              setState(() => _isGridView = !_isGridView);
                              BookPreferencesService.setGridView(_isGridView);
                            },
                          ),
                          // Add Folder or File Menu
                          PopupMenuButton<String>(
                            icon: const Icon(Icons.add_circle_outline_rounded, color: Color(0xFF0284C7)),
                            tooltip: 'বই যুক্ত করুন',
                            onSelected: (val) {
                              if (val == 'folder') _pickCustomFolder();
                              if (val == 'files') _pickSingleFiles();
                              if (val == 'rescan') _startDeviceScan();
                            },
                            itemBuilder: (context) => [
                              const PopupMenuItem(
                                value: 'folder',
                                child: Row(
                                  children: [
                                    Icon(Icons.create_new_folder_outlined, color: Color(0xFF0284C7), size: 20),
                                    SizedBox(width: 10),
                                    Text('ফোল্ডার স্ক্যান করুন'),
                                  ],
                                ),
                              ),
                              const PopupMenuItem(
                                value: 'files',
                                child: Row(
                                  children: [
                                    Icon(Icons.file_open_outlined, color: Color(0xFF10B981), size: 20),
                                    SizedBox(width: 10),
                                    Text('নির্দিষ্ট ফাইল যোগ করুন'),
                                  ],
                                ),
                              ),
                              const PopupMenuItem(
                                value: 'rescan',
                                child: Row(
                                  children: [
                                    Icon(Icons.sync_rounded, color: Color(0xFFF59E0B), size: 20),
                                    SizedBox(width: 10),
                                    Text('ডিভাইস পুনরায় স্ক্যান'),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),

                      // Permission Banner
                      if (_showPermissionBanner)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                          margin: const EdgeInsets.only(bottom: 12),
                          decoration: BoxDecoration(
                            color: const Color(0xFFFEF3C7),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0xFFF59E0B).withValues(alpha: 0.5)),
                          ),
                          child: Row(
                            children: [
                              const Icon(Icons.folder_special_rounded, color: Color(0xFFB45309), size: 22),
                              const SizedBox(width: 10),
                              const Expanded(
                                child: Text(
                                  'WhatsApp, SD Card ও সব ফোল্ডারের ফাইল স্ক্যান করতে অল ফাইল পারমিশন প্রয়োজন।',
                                  style: TextStyle(
                                    color: Color(0xFF92400E),
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                              TextButton(
                                onPressed: () async {
                                  await openAppSettings();
                                },
                                style: TextButton.styleFrom(
                                  backgroundColor: const Color(0xFFF59E0B),
                                  foregroundColor: Colors.white,
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                  minimumSize: Size.zero,
                                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                ),
                                child: const Text('অনুমতি দিন', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                              ),
                            ],
                          ),
                        ),

                      // Search Input
                      Container(
                        decoration: BoxDecoration(
                          color: isDark ? const Color(0xFF1E293B) : Colors.white,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: isDark ? Colors.white12 : const Color(0xFFE2E8F0),
                          ),
                          boxShadow: [
                            BoxShadow(
                              color: Colors.black.withValues(alpha: 0.03),
                              blurRadius: 6,
                              offset: const Offset(0, 2),
                            ),
                          ],
                        ),
                        child: TextField(
                          controller: _searchController,
                          onChanged: (val) {
                            setState(() => _searchQuery = val);
                            _applyFilter();
                          },
                          decoration: InputDecoration(
                            hintText: 'বইয়ের নাম বা ফোল্ডার দিয়ে খুঁজুন...',
                            hintStyle: TextStyle(
                              fontSize: 13,
                              color: isDark ? Colors.white38 : Colors.black38,
                            ),
                            prefixIcon: const Icon(Icons.search_rounded, size: 20, color: Color(0xFF0284C7)),
                            suffixIcon: _searchQuery.isNotEmpty
                                ? IconButton(
                                    icon: const Icon(Icons.clear_rounded, size: 18),
                                    onPressed: () {
                                      _searchController.clear();
                                      setState(() => _searchQuery = '');
                                      _applyFilter();
                                    },
                                  )
                                : null,
                            border: InputBorder.none,
                            contentPadding: const EdgeInsets.symmetric(vertical: 12),
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),

                      // Scanning Banner
                      if (_isScanning)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                          margin: const EdgeInsets.only(bottom: 8),
                          decoration: BoxDecoration(
                            color: const Color(0xFF0284C7).withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Row(
                            children: [
                              const SizedBox(
                                width: 14,
                                height: 14,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Color(0xFF0284C7),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  _scanningFolder.isNotEmpty
                                      ? 'স্ক্যান করা হচ্ছে: $_scanningFolder'
                                      : 'ডিভাইসের স্টোরেজ স্ক্যান করা হচ্ছে...',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    color: Color(0xFF0284C7),
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),

                      // Filter Chips Row
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: [
                            _buildFilterChip('সব', count: _allBooks.length),
                            _buildFilterChip('পিডিএফ', count: _allBooks.where((b) => b.format == 'pdf').length),
                            _buildFilterChip('ইপাব', count: _allBooks.where((b) => b.format == 'epub').length),
                            _buildFilterChip('সাম্প্রতিক',
                                count: _allBooks.where((b) => b.lastReadPage > 0).length),
                            _buildFilterChip('প্রিয়', count: _allBooks.where((b) => b.isFavorite).length),
                            if (folderSet.isNotEmpty)
                              Padding(
                                padding: const EdgeInsets.only(left: 6),
                                child: PopupMenuButton<String>(
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                    decoration: BoxDecoration(
                                      color: _selectedFolderFilter != null
                                          ? const Color(0xFF0284C7)
                                          : (isDark ? const Color(0xFF1E293B) : Colors.white),
                                      borderRadius: BorderRadius.circular(20),
                                      border: Border.all(
                                        color: const Color(0xFF0284C7).withValues(alpha: 0.4),
                                      ),
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(
                                          Icons.folder_outlined,
                                          size: 14,
                                          color: _selectedFolderFilter != null
                                              ? Colors.white
                                              : const Color(0xFF0284C7),
                                        ),
                                        const SizedBox(width: 5),
                                        Text(
                                          _selectedFolderFilter ?? 'ফোল্ডার ফিল্টার',
                                          style: TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w600,
                                            color: _selectedFolderFilter != null
                                                ? Colors.white
                                                : const Color(0xFF0284C7),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  onSelected: (val) {
                                    setState(() {
                                      _selectedFolderFilter = val == 'ALL' ? null : val;
                                    });
                                    _applyFilter();
                                  },
                                  itemBuilder: (context) => [
                                    const PopupMenuItem(
                                      value: 'ALL',
                                      child: Text('সব ফোল্ডার'),
                                    ),
                                    ...folderSet.map(
                                      (f) => PopupMenuItem(
                                        value: f,
                                        child: Text('📁 $f'),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),

              // Books Grid or List
              if (_isLoading)
                const SliverFillRemaining(
                  child: Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        CircularProgressIndicator(color: Color(0xFF0284C7)),
                        SizedBox(height: 16),
                        Text(
                          'ডিভাইস থেকে বইয়ের তালিকা লোড হচ্ছে...',
                          style: TextStyle(fontWeight: FontWeight.w600),
                        ),
                      ],
                    ),
                  ),
                )
              else if (_filteredBooks.isEmpty)
                SliverFillRemaining(
                  child: Center(
                    child: Padding(
                      padding: const EdgeInsets.all(32),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.auto_stories_outlined,
                            size: 64,
                            color: isDark ? Colors.white38 : Colors.black26,
                          ),
                          const SizedBox(height: 16),
                          const Text(
                            'কোনো বই খুঁজে পাওয়া যায়নি',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            _searchQuery.isNotEmpty
                              ? 'আপনার সার্চের সাথে মিলে এমন কোনো ফাইল নেই।'
                              : 'আপনার ফোনের ডাউনলোড বা ডকুমেন্টস ফোল্ডারে PDF/EPUB ফাইল রাখুন অথবা নিচের বাটনে চাপ দিয়ে যেকোনো ফোল্ডার নির্বাচন করুন।',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 13,
                              color: isDark ? Colors.white54 : Colors.black54,
                            ),
                          ),
                          const SizedBox(height: 20),
                          ElevatedButton.icon(
                            icon: const Icon(Icons.folder_open_rounded, size: 18),
                            label: const Text('ফোল্ডার নির্বাচন করুন'),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: const Color(0xFF0284C7),
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                            ),
                            onPressed: _pickCustomFolder,
                          ),
                        ],
                      ),
                    ),
                  ),
                )
              else if (_isGridView)
                SliverPadding(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                  sliver: SliverGrid(
                    gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 2,
                      childAspectRatio: 0.62,
                      crossAxisSpacing: 12,
                      mainAxisSpacing: 12,
                    ),
                    delegate: SliverChildBuilderDelegate(
                      (context, index) {
                        final book = _filteredBooks[index];
                        return BookCard(
                          book: book,
                          isGrid: true,
                          onTap: () => _openBook(book),
                          onToggleFavorite: () => _toggleFavorite(book),
                        );
                      },
                      childCount: _filteredBooks.length,
                    ),
                  ),
                )
              else
                SliverPadding(
                  padding: const EdgeInsets.fromLTRB(0, 4, 0, 24),
                  sliver: SliverList(
                    delegate: SliverChildBuilderDelegate(
                      (context, index) {
                        final book = _filteredBooks[index];
                        return BookCard(
                          book: book,
                          isGrid: false,
                          onTap: () => _openBook(book),
                          onToggleFavorite: () => _toggleFavorite(book),
                        );
                      },
                      childCount: _filteredBooks.length,
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  PopupMenuItem<String> _buildSortItem(String value, String label) {
    final active = _sortMode == value;
    return PopupMenuItem<String>(
      value: value,
      child: Row(
        children: [
          Icon(
            active ? Icons.check_circle_rounded : Icons.radio_button_unchecked,
            size: 18,
            color: active ? const Color(0xFF0284C7) : Colors.grey,
          ),
          const SizedBox(width: 8),
          Text(
            label,
            style: TextStyle(
              fontWeight: active ? FontWeight.bold : FontWeight.normal,
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _showReadingInsightsSheet() async {
    final env = await DisplayService.getReadingEnvironment();
    if (!mounted) return;

    final pdfCount = _allBooks.where((b) => b.format == 'pdf').length;
    final epubCount = _allBooks.where((b) => b.format == 'epub').length;
    final startedCount = _allBooks.where((b) => b.lastReadPage > 0).length;
    final favCount = _allBooks.where((b) => b.isFavorite).length;

    final rustLabel = PolyglotEngineService.rustEngineLabel;
    final cppLabel = PolyglotEngineService.cppEngineLabel;
    final battery = env?['batteryPercent'];
    final availMb = env?['availableMemoryMb'];

    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Row(
                  children: [
                    Icon(Icons.analytics_rounded, color: Color(0xFF0284C7)),
                    SizedBox(width: 8),
                    Text(
                      'লাইব্রেরি পরিসংখ্যান ও পলিগ্লট ইঞ্জিন',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: [
                    _buildStatPill('মোট বই', '${_allBooks.length}', const Color(0xFF0284C7)),
                    _buildStatPill('PDF', '$pdfCount', const Color(0xFFEF4444)),
                    _buildStatPill('EPUB', '$epubCount', const Color(0xFF10B981)),
                    _buildStatPill('পড়া শুরু', '$startedCount', const Color(0xFFF59E0B)),
                    _buildStatPill('প্রিয়', '$favCount', Colors.pinkAccent),
                  ],
                ),
                const Divider(height: 24),
                Text('Rust Core Engine: $rustLabel', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                const SizedBox(height: 4),
                Text('C++ Ink Engine: $cppLabel', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                if (env != null) ...[
                  const SizedBox(height: 4),
                  Text(
                    'Kotlin/Swift Bridge: ${env['platform']} • ব্যাটারি: ${battery ?? '-'}% • ফ্রি RAM: ${availMb ?? '-'} MB',
                    style: const TextStyle(fontSize: 12, color: Colors.grey),
                  ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildStatPill(String label, String value, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            value,
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: color),
          ),
          Text(
            label,
            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
          ),
        ],
      ),
    );
  }

  Widget _buildFilterChip(String label, {required int count}) {
    final isSelected = _activeFilter == label;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: FilterChip(
        selected: isSelected,
        label: Text('$label ($count)'),
        labelStyle: TextStyle(
          fontSize: 12,
          fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
          color: isSelected
              ? Colors.white
              : (isDark ? Colors.white70 : const Color(0xFF334155)),
        ),
        backgroundColor: isDark ? const Color(0xFF1E293B) : Colors.white,
        selectedColor: const Color(0xFF0284C7),
        checkmarkColor: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: BorderSide(
            color: isSelected
                ? const Color(0xFF0284C7)
                : (isDark ? Colors.white12 : const Color(0xFFE2E8F0)),
          ),
        ),
        onSelected: (val) {
          setState(() {
            _activeFilter = label;
          });
          _applyFilter();
        },
      ),
    );
  }
}
