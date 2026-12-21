#include "porua_cpp_engine.hpp"

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <stack>
#include <utility>

namespace porua::native {
namespace {

double perpendicularDistanceSq(const Point2D& p, const Point2D& a, const Point2D& b) {
    const double dx = b.x - a.x;
    const double dy = b.y - a.y;
    const double lenSq = dx * dx + dy * dy;
    if (lenSq <= 1e-12) {
        const double px = p.x - a.x;
        const double py = p.y - a.y;
        return px * px + py * py;
    }
    const double t = std::clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0.0, 1.0);
    const double projX = a.x + t * dx;
    const double projY = a.y + t * dy;
    const double ex = p.x - projX;
    const double ey = p.y - projY;
    return ex * ex + ey * ey;
}

std::vector<Point2D> unpackPoints(const double* xyPairs, int pointCount) {
    std::vector<Point2D> pts;
    if (xyPairs == nullptr || pointCount <= 0) {
        return pts;
    }
    pts.reserve(static_cast<size_t>(pointCount));
    for (int i = 0; i < pointCount; ++i) {
        pts.push_back({xyPairs[i * 2], xyPairs[i * 2 + 1]});
    }
    return pts;
}

}  // namespace

std::vector<Point2D> simplifyStroke(const std::vector<Point2D>& points, double epsilon) {
    if (points.size() <= 2 || epsilon <= 0.0) {
        return points;
    }

    const double epsSq = epsilon * epsilon;
    std::vector<bool> keep(points.size(), false);
    keep.front() = true;
    keep.back() = true;

    std::stack<std::pair<size_t, size_t>> ranges;
    ranges.push({0, points.size() - 1});

    while (!ranges.empty()) {
        const auto [start, end] = ranges.top();
        ranges.pop();
        if (end <= start + 1) {
            continue;
        }

        double maxDistSq = 0.0;
        size_t maxIndex = start;
        for (size_t i = start + 1; i < end; ++i) {
            const double distSq = perpendicularDistanceSq(points[i], points[start], points[end]);
            if (distSq > maxDistSq) {
                maxDistSq = distSq;
                maxIndex = i;
            }
        }

        if (maxDistSq > epsSq) {
            keep[maxIndex] = true;
            ranges.push({start, maxIndex});
            ranges.push({maxIndex, end});
        }
    }

    std::vector<Point2D> simplified;
    simplified.reserve(points.size());
    for (size_t i = 0; i < points.size(); ++i) {
        if (keep[i]) {
            simplified.push_back(points[i]);
        }
    }
    return simplified;
}

bool hitTestStroke(
    const std::vector<Point2D>& points,
    double testX,
    double testY,
    double maxDistance) {
    if (points.empty() || maxDistance < 0.0) {
        return false;
    }
    const Point2D test{testX, testY};
    const double maxDistSq = maxDistance * maxDistance;

    if (points.size() == 1) {
        const double dx = test.x - points[0].x;
        const double dy = test.y - points[0].y;
        return (dx * dx + dy * dy) <= maxDistSq;
    }

    for (size_t i = 0; i + 1 < points.size(); ++i) {
        if (perpendicularDistanceSq(test, points[i], points[i + 1]) <= maxDistSq) {
            return true;
        }
    }
    return false;
}

std::pair<int, int> computePrefetchWindow(int currentPage, int totalPages, bool lowMemory) {
    if (totalPages <= 0) {
        return {1, 1};
    }
    const int safePage = std::clamp(currentPage, 1, totalPages);
    const int ahead = lowMemory ? 1 : 3;
    const int behind = lowMemory ? 1 : 2;
    return {
        std::max(1, safePage - behind),
        std::min(totalPages, safePage + ahead),
    };
}

}  // namespace porua::native

extern "C" {

const char* porua_cpp_version() {
    return "porua_native_cpp/0.1.0 (c++17)";
}

int porua_cpp_simplify_stroke(
    const double* xyPairs,
    int pointCount,
    double epsilon,
    double** outXyPairs,
    int* outPointCount) {
    if (outXyPairs == nullptr || outPointCount == nullptr || xyPairs == nullptr || pointCount <= 0) {
        return 0;
    }
    const auto pts = porua::native::unpackPoints(xyPairs, pointCount);
    const auto simplified = porua::native::simplifyStroke(pts, epsilon);
    const int count = static_cast<int>(simplified.size());
    auto* buf = static_cast<double*>(std::malloc(sizeof(double) * static_cast<size_t>(count) * 2));
    if (buf == nullptr) {
        return 0;
    }
    for (int i = 0; i < count; ++i) {
        buf[i * 2] = simplified[static_cast<size_t>(i)].x;
        buf[i * 2 + 1] = simplified[static_cast<size_t>(i)].y;
    }
    *outXyPairs = buf;
    *outPointCount = count;
    return 1;
}

void porua_cpp_free_buffer(double* buffer) {
    std::free(buffer);
}

int porua_cpp_hit_test_stroke(
    const double* xyPairs,
    int pointCount,
    double testX,
    double testY,
    double maxDistance) {
    const auto pts = porua::native::unpackPoints(xyPairs, pointCount);
    return porua::native::hitTestStroke(pts, testX, testY, maxDistance) ? 1 : 0;
}

void porua_cpp_prefetch_window(
    int currentPage,
    int totalPages,
    int lowMemory,
    int* outStart,
    int* outEnd) {
    const auto win = porua::native::computePrefetchWindow(currentPage, totalPages, lowMemory != 0);
    if (outStart != nullptr) {
        *outStart = win.first;
    }
    if (outEnd != nullptr) {
        *outEnd = win.second;
    }
}

}  // extern "C"
