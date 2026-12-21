import 'package:flutter/material.dart';
import '../models/annotation_model.dart';
import '../services/polyglot_engine_service.dart';

class DrawingCanvas extends StatefulWidget {
  final bool isDrawingActive;
  final AnnotationTool currentTool;
  final Color selectedColor;
  final double strokeWidth;
  final List<AnnotationStroke> strokes;
  final Function(AnnotationStroke stroke) onStrokeAdded;
  final Function(AnnotationStroke stroke) onStrokeErased;

  const DrawingCanvas({
    super.key,
    required this.isDrawingActive,
    required this.currentTool,
    required this.selectedColor,
    required this.strokeWidth,
    required this.strokes,
    required this.onStrokeAdded,
    required this.onStrokeErased,
  });

  @override
  State<DrawingCanvas> createState() => _DrawingCanvasState();
}

class _DrawingCanvasState extends State<DrawingCanvas> {
  List<Offset> _activePoints = [];
  Offset? _eraserCursor;

  @override
  Widget build(BuildContext context) {
    // If not drawing and no strokes on this page, ignore completely
    if (!widget.isDrawingActive && widget.strokes.isEmpty) {
      return const SizedBox.shrink();
    }

    return IgnorePointer(
      ignoring: !widget.isDrawingActive,
      child: GestureDetector(
        behavior: HitTestBehavior.translucent,
        onPanStart: (details) {
          if (!widget.isDrawingActive) return;
          final pos = details.localPosition;

          if (widget.currentTool == AnnotationTool.eraser) {
            _handleEraser(pos);
          } else {
            setState(() {
              _activePoints = [pos];
              _eraserCursor = null;
            });
          }
        },
        onPanUpdate: (details) {
          if (!widget.isDrawingActive) return;
          final pos = details.localPosition;

          if (widget.currentTool == AnnotationTool.eraser) {
            _handleEraser(pos);
          } else {
            setState(() {
              _activePoints.add(pos);
            });
          }
        },
        onPanEnd: (details) {
          if (!widget.isDrawingActive) return;

          if (widget.currentTool == AnnotationTool.eraser) {
            setState(() {
              _eraserCursor = null;
            });
          } else if (_activePoints.isNotEmpty) {
            final isHighlighter = widget.currentTool == AnnotationTool.highlighter;
            final simplifiedPoints = PolyglotEngineService.simplifyStroke(
              List<Offset>.from(_activePoints),
              epsilon: 1.5,
            );
            widget.onStrokeAdded(AnnotationStroke(
              points: simplifiedPoints,
              color: widget.selectedColor,
              strokeWidth: widget.strokeWidth,
              isHighlighter: isHighlighter,
            ));
            setState(() {
              _activePoints = [];
            });
          }
        },
        child: CustomPaint(
          size: Size.infinite,
          painter: _AnnotationPainter(
            strokes: widget.strokes,
            activePoints: _activePoints,
            activeColor: widget.selectedColor,
            activeStrokeWidth: widget.strokeWidth,
            isHighlighter: widget.currentTool == AnnotationTool.highlighter,
            eraserCursor: _eraserCursor,
          ),
        ),
      ),
    );
  }

  void _handleEraser(Offset pos) {
    setState(() {
      _eraserCursor = pos;
    });

    // Check hit strokes in reverse (topmost first) using segment-accurate hit-testing
    for (int i = widget.strokes.length - 1; i >= 0; i--) {
      final s = widget.strokes[i];
      if (PolyglotEngineService.hitTestStroke(
        s.points,
        pos,
        maxDistance: 22.0 + (s.strokeWidth / 2),
      )) {
        widget.onStrokeErased(s);
        break; // Erase one stroke per event for precision
      }
    }
  }
}

class _AnnotationPainter extends CustomPainter {
  final List<AnnotationStroke> strokes;
  final List<Offset> activePoints;
  final Color activeColor;
  final double activeStrokeWidth;
  final bool isHighlighter;
  final Offset? eraserCursor;

  _AnnotationPainter({
    required this.strokes,
    required this.activePoints,
    required this.activeColor,
    required this.activeStrokeWidth,
    required this.isHighlighter,
    this.eraserCursor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    // 1. Draw all saved strokes
    for (final s in strokes) {
      if (s.points.isEmpty) continue;
      _renderStroke(canvas, s.points, s.color, s.strokeWidth, s.isHighlighter);
    }

    // 2. Draw currently drawing stroke
    if (activePoints.isNotEmpty) {
      _renderStroke(canvas, activePoints, activeColor, activeStrokeWidth, isHighlighter);
    }

    // 3. Draw eraser indicator cursor
    if (eraserCursor != null) {
      final eraserPaint = Paint()
        ..color = const Color(0xFFEF4444).withValues(alpha: 0.3)
        ..style = PaintingStyle.fill;
      canvas.drawCircle(eraserCursor!, 20, eraserPaint);

      final eraserOutline = Paint()
        ..color = const Color(0xFFEF4444)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.0;
      canvas.drawCircle(eraserCursor!, 20, eraserOutline);
    }
  }

  void _renderStroke(
    Canvas canvas,
    List<Offset> pts,
    Color color,
    double width,
    bool isHighlight,
  ) {
    final paint = Paint()
      ..strokeCap = isHighlight ? StrokeCap.square : StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..strokeWidth = width
      ..style = PaintingStyle.stroke;

    if (isHighlight) {
      // Semi-transparent true paper highlighter feel
      paint.color = color.withValues(alpha: 0.38);
      paint.blendMode = BlendMode.srcOver;
    } else {
      // Crisp opaque pen/signature stroke
      paint.color = color;
      paint.blendMode = BlendMode.srcOver;
    }

    if (pts.length == 1) {
      canvas.drawCircle(pts.first, width / 2, paint..style = PaintingStyle.fill);
    } else {
      final path = Path()..moveTo(pts.first.dx, pts.first.dy);
      for (int i = 1; i < pts.length; i++) {
        path.lineTo(pts[i].dx, pts[i].dy);
      }
      canvas.drawPath(path, paint);
    }
  }

  @override
  bool shouldRepaint(covariant _AnnotationPainter oldDelegate) => true;
}
