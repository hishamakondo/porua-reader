"use client";

import React, { useCallback, useEffect, useRef } from "react";
import { hitTestStroke, simplifyStroke } from "@/lib/polyglot-engine";
import {
  AnnotationTool,
  type AnnotationStroke,
  type Point2D,
} from "@/lib/types";

interface DrawingCanvasProps {
  isDrawingActive: boolean;
  currentTool: AnnotationTool;
  selectedColor: string;
  strokeWidth: number;
  width: number;
  height: number;
  strokes: AnnotationStroke[];
  onStrokeAdded: (stroke: AnnotationStroke) => void;
  onStrokeErased: (stroke: AnnotationStroke) => void;
}

function hexToRgba(color: string, alpha: number): string {
  if (!color.startsWith("#")) return color;
  let hex = color.slice(1);
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  }
  const num = parseInt(hex, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function DrawingCanvas({
  isDrawingActive,
  currentTool,
  selectedColor,
  strokeWidth,
  width,
  height,
  strokes,
  onStrokeAdded,
  onStrokeErased,
}: DrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isPointerDownRef = useRef(false);
  const activePointsRef = useRef<Point2D[]>([]);
  const eraserCursorRef = useRef<Point2D | null>(null);

  const drawStroke = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      pts: Point2D[],
      color: string,
      w: number,
      isHighlight: boolean
    ) => {
      if (pts.length === 0) return;
      ctx.save();
      ctx.lineCap = isHighlight ? "square" : "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = w;
      const strokeColor = isHighlight ? hexToRgba(color, 0.38) : color;
      ctx.strokeStyle = strokeColor;
      ctx.fillStyle = strokeColor;

      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, w / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();
      }
      ctx.restore();
    },
    []
  );

  const renderAll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;

    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const targetW = Math.floor(width * dpr);
    const targetH = Math.floor(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Saved strokes stored in normalized [0..1] coords so zoom changes keep highlights aligned!
    for (const s of strokes) {
      if (!s.points || s.points.length === 0) continue;
      const scaledPts = s.points.map((p) => ({
        x: p.x * width,
        y: p.y * height,
      }));
      // Normalize strokeWidth relative to a 600px reference width when rendering
      const scaledWidth = s.strokeWidth * (width / 600);
      drawStroke(ctx, scaledPts, s.color, Math.max(1, scaledWidth), s.isHighlighter);
    }

    // Active stroke in screen coordinates
    if (activePointsRef.current.length > 0) {
      drawStroke(
        ctx,
        activePointsRef.current,
        selectedColor,
        strokeWidth * (width / 600),
        currentTool === AnnotationTool.highlighter
      );
    }

    // Eraser cursor indicator
    if (eraserCursorRef.current) {
      const c = eraserCursorRef.current;
      ctx.save();
      ctx.beginPath();
      ctx.arc(c.x, c.y, 20, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(239, 68, 68, 0.25)";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#EF4444";
      ctx.stroke();
      ctx.restore();
    }
  }, [currentTool, drawStroke, height, selectedColor, strokeWidth, strokes, width]);

  useEffect(() => {
    renderAll();
  }, [renderAll]);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point2D => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handleEraserAt = (pos: Point2D) => {
    eraserCursorRef.current = pos;
    // Check topmost stroke first using segment-accurate hit-test
    for (let i = strokes.length - 1; i >= 0; i--) {
      const s = strokes[i];
      const scaledPts = s.points.map((p) => ({
        x: p.x * width,
        y: p.y * height,
      }));
      const scaledWidth = s.strokeWidth * (width / 600);
      if (hitTestStroke(scaledPts, pos, 20 + scaledWidth / 2)) {
        onStrokeErased(s);
        break;
      }
    }
    renderAll();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingActive) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    isPointerDownRef.current = true;
    const pos = getLocalPoint(e);

    if (currentTool === AnnotationTool.eraser) {
      handleEraserAt(pos);
    } else {
      eraserCursorRef.current = null;
      activePointsRef.current = [pos];
      renderAll();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingActive || !isPointerDownRef.current) return;
    e.stopPropagation();
    const pos = getLocalPoint(e);

    if (currentTool === AnnotationTool.eraser) {
      handleEraserAt(pos);
    } else {
      activePointsRef.current.push(pos);
      renderAll();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingActive || !isPointerDownRef.current) return;
    e.stopPropagation();
    isPointerDownRef.current = false;

    if (currentTool === AnnotationTool.eraser) {
      eraserCursorRef.current = null;
      renderAll();
      return;
    }

    const raw = activePointsRef.current;
    activePointsRef.current = [];
    if (raw.length > 0 && width > 0 && height > 0) {
      const simplified = simplifyStroke(raw, 1.5);
      const normalized = simplified.map((p) => ({
        x: p.x / width,
        y: p.y / height,
      }));
      onStrokeAdded({
        points: normalized,
        color: selectedColor,
        strokeWidth,
        isHighlighter: currentTool === AnnotationTool.highlighter,
      });
    }
    renderAll();
  };

  if (width <= 0 || height <= 0) return null;

  return (
    <canvas
      ref={canvasRef}
      data-testid="drawing-canvas"
      data-stroke-count={strokes.length}
      data-active={isDrawingActive ? "true" : "false"}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        touchAction: isDrawingActive ? "none" : "auto",
      }}
      className={`absolute left-0 top-0 z-10 ${
        isDrawingActive
          ? currentTool === AnnotationTool.eraser
            ? "pointer-events-auto cursor-none"
            : "pointer-events-auto cursor-crosshair"
          : "pointer-events-none"
      }`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    />
  );
}
