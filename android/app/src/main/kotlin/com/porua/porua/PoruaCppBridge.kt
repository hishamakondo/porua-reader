package com.porua.porua

/**
 * Kotlin JNI bridge to `libporua_native_cpp.so` (C++17 ink simplification & spatial hit-testing).
 */
object PoruaCppBridge {
    private val loaded: Boolean = try {
        System.loadLibrary("porua_native_cpp")
        true
    } catch (_: Throwable) {
        false
    }

    fun isLoaded(): Boolean = loaded

    fun engineVersion(): String {
        return if (loaded) {
            try {
                nativeEngineVersion()
            } catch (_: Throwable) {
                "porua_native_cpp/fallback"
            }
        } else {
            "porua_native_cpp/unavailable"
        }
    }

    fun simplifyStroke(xyPairs: DoubleArray, epsilon: Double): DoubleArray {
        if (!loaded || xyPairs.size < 4) return xyPairs
        return try {
            nativeSimplifyStroke(xyPairs, epsilon)
        } catch (_: Throwable) {
            xyPairs
        }
    }

    fun hitTestStroke(
        xyPairs: DoubleArray,
        testX: Double,
        testY: Double,
        maxDistance: Double,
    ): Boolean {
        if (!loaded || xyPairs.size < 2) return false
        return try {
            nativeHitTestStroke(xyPairs, testX, testY, maxDistance)
        } catch (_: Throwable) {
            false
        }
    }

    private external fun nativeEngineVersion(): String
    private external fun nativeSimplifyStroke(xyPairs: DoubleArray, epsilon: Double): DoubleArray
    private external fun nativeHitTestStroke(
        xyPairs: DoubleArray,
        testX: Double,
        testY: Double,
        maxDistance: Double,
    ): Boolean
}
