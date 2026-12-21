import 'dart:convert';

class BookModel {
  final String id;
  final String title;
  final String path;
  final String folderName;
  final int sizeBytes;
  final DateTime modifiedAt;
  final String format; // 'pdf' or 'epub'
  String? coverPath;
  int lastReadPage;
  int totalPages;
  DateTime? lastReadAt;
  bool isFavorite;

  BookModel({
    required this.id,
    required this.title,
    required this.path,
    required this.folderName,
    required this.sizeBytes,
    required this.modifiedAt,
    required this.format,
    this.coverPath,
    this.lastReadPage = 0,
    this.totalPages = 0,
    this.lastReadAt,
    this.isFavorite = false,
  });

  double get progress {
    if (totalPages <= 0) return 0.0;
    return (lastReadPage / totalPages).clamp(0.0, 1.0);
  }

  String get formattedSize {
    if (sizeBytes < 1024) return '$sizeBytes B';
    if (sizeBytes < 1024 * 1024) {
      return '${(sizeBytes / 1024).toStringAsFixed(1)} KB';
    }
    return '${(sizeBytes / (1024 * 1024)).toStringAsFixed(1)} MB';
  }

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'title': title,
      'path': path,
      'folderName': folderName,
      'sizeBytes': sizeBytes,
      'modifiedAt': modifiedAt.millisecondsSinceEpoch,
      'format': format,
      'coverPath': coverPath,
      'lastReadPage': lastReadPage,
      'totalPages': totalPages,
      'lastReadAt': lastReadAt?.millisecondsSinceEpoch,
      'isFavorite': isFavorite,
    };
  }

  factory BookModel.fromMap(Map<String, dynamic> map) {
    return BookModel(
      id: map['id'] as String,
      title: map['title'] as String,
      path: map['path'] as String,
      folderName: map['folderName'] as String,
      sizeBytes: map['sizeBytes'] as int,
      modifiedAt: DateTime.fromMillisecondsSinceEpoch(map['modifiedAt'] as int),
      format: map['format'] as String,
      coverPath: map['coverPath'] as String?,
      lastReadPage: map['lastReadPage'] as int? ?? 0,
      totalPages: map['totalPages'] as int? ?? 0,
      lastReadAt: map['lastReadAt'] != null
          ? DateTime.fromMillisecondsSinceEpoch(map['lastReadAt'] as int)
          : null,
      isFavorite: map['isFavorite'] as bool? ?? false,
    );
  }

  String toJson() => json.encode(toMap());

  factory BookModel.fromJson(String source) =>
      BookModel.fromMap(json.decode(source) as Map<String, dynamic>);
}

enum AppReadingTheme {
  light,
  dark,
  sepia,
  oled,
}
