import 'package:flutter/material.dart';

enum AnnotationTool {
  pen, // Solid drawing & signature
  highlighter, // Wide semi-transparent text highlight
  eraser, // Touch & drag to erase strokes
}

class AnnotationStroke {
  final List<Offset> points;
  final Color color;
  final double strokeWidth;
  final bool isHighlighter;

  AnnotationStroke({
    required this.points,
    required this.color,
    required this.strokeWidth,
    this.isHighlighter = false,
  });

  /// Check if a touch point hits this stroke (for eraser)
  bool hits(Offset testPoint, {double tolerance = 18.0}) {
    final effectiveDist = tolerance + (strokeWidth / 2);
    for (final pt in points) {
      if ((pt - testPoint).distance <= effectiveDist) {
        return true;
      }
    }
    return false;
  }

  Map<String, dynamic> toJson() {
    return {
      'points': points.map((p) => {'x': p.dx, 'y': p.dy}).toList(),
      'color': color.toARGB32(),
      'strokeWidth': strokeWidth,
      'isHighlighter': isHighlighter,
    };
  }

  factory AnnotationStroke.fromJson(Map<String, dynamic> json) {
    final rawPoints = json['points'] as List<dynamic>? ?? [];
    final points = rawPoints.map((p) {
      final map = p as Map<String, dynamic>;
      return Offset(
        (map['x'] as num).toDouble(),
        (map['y'] as num).toDouble(),
      );
    }).toList();

    return AnnotationStroke(
      points: points,
      color: Color(json['color'] as int),
      strokeWidth: (json['strokeWidth'] as num).toDouble(),
      isHighlighter: json['isHighlighter'] as bool? ?? false,
    );
  }
}
