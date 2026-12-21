#pragma once

#include <cstdint>
#include <utility>
#include <vector>

namespace porua::native {

struct Point2D {
    double x;
    double y;
};

/// Simplifies a polyline using the iterative Douglas-Peucker algorithm.
/// Preserves start/end points and sharp handwriting details while pruning jitter.
std::vector<Point2D> simplifyStroke(const std::vector<Point2D>& points, double epsilon);

/// Returns true if `(testX, testY)` lies within `maxDistance` of any segment of `points`.
bool hitTestStroke(
    const std::vector<Point2D>& points,
    double testX,
    double testY,
    double maxDistance);

/// Computes an adaptive prefetch [startPage, endPage] (1-indexed inclusive).
std::pair<int, int> computePrefetchWindow(int currentPage, int totalPages, bool lowMemory);

}  // namespace porua::native

#ifdef _WIN32
#define PORUA_CPP_EXPORT __declspec(dllexport)
#else
#define PORUA_CPP_EXPORT __attribute__((visibility("default")))
#endif

extern "C" {

PORUA_CPP_EXPORT const char* porua_cpp_version();

PORUA_CPP_EXPORT int porua_cpp_simplify_stroke(
    const double* xyPairs,
    int pointCount,
    double epsilon,
    double** outXyPairs,
    int* outPointCount);

PORUA_CPP_EXPORT void porua_cpp_free_buffer(double* buffer);

PORUA_CPP_EXPORT int porua_cpp_hit_test_stroke(
    const double* xyPairs,
    int pointCount,
    double testX,
    double testY,
    double maxDistance);

PORUA_CPP_EXPORT void porua_cpp_prefetch_window(
    int currentPage,
    int totalPages,
    int lowMemory,
    int* outStart,
    int* outEnd);

}  // extern "C"
