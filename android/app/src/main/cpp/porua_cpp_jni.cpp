#include <jni.h>
#include <vector>

#include "porua_cpp_engine.hpp"

extern "C" {

JNIEXPORT jstring JNICALL
Java_com_porua_porua_PoruaCppBridge_nativeEngineVersion(
    JNIEnv* env,
    jobject /*thiz*/) {
    return env->NewStringUTF(porua_cpp_version());
}

JNIEXPORT jdoubleArray JNICALL
Java_com_porua_porua_PoruaCppBridge_nativeSimplifyStroke(
    JNIEnv* env,
    jobject /*thiz*/,
    jdoubleArray xyPairs,
    jdouble epsilon) {
    if (xyPairs == nullptr) {
        return nullptr;
    }
    const jsize len = env->GetArrayLength(xyPairs);
    if (len < 2 || (len % 2) != 0) {
        return xyPairs;
    }
    std::vector<jdouble> input(static_cast<size_t>(len));
    env->GetDoubleArrayRegion(xyPairs, 0, len, input.data());

    std::vector<porua::native::Point2D> pts;
    pts.reserve(static_cast<size_t>(len / 2));
    for (jsize i = 0; i < len; i += 2) {
        pts.push_back({input[static_cast<size_t>(i)], input[static_cast<size_t>(i + 1)]});
    }

    const auto simplified = porua::native::simplifyStroke(pts, epsilon);
    const jsize outLen = static_cast<jsize>(simplified.size() * 2);
    std::vector<jdouble> outData(static_cast<size_t>(outLen));
    for (size_t i = 0; i < simplified.size(); ++i) {
        outData[i * 2] = simplified[i].x;
        outData[i * 2 + 1] = simplified[i].y;
    }

    jdoubleArray outArray = env->NewDoubleArray(outLen);
    if (outArray == nullptr) {
        return nullptr;
    }
    env->SetDoubleArrayRegion(outArray, 0, outLen, outData.data());
    return outArray;
}

JNIEXPORT jboolean JNICALL
Java_com_porua_porua_PoruaCppBridge_nativeHitTestStroke(
    JNIEnv* env,
    jobject /*thiz*/,
    jdoubleArray xyPairs,
    jdouble testX,
    jdouble testY,
    jdouble maxDistance) {
    if (xyPairs == nullptr) {
        return JNI_FALSE;
    }
    const jsize len = env->GetArrayLength(xyPairs);
    if (len < 2 || (len % 2) != 0) {
        return JNI_FALSE;
    }
    std::vector<jdouble> input(static_cast<size_t>(len));
    env->GetDoubleArrayRegion(xyPairs, 0, len, input.data());

    std::vector<porua::native::Point2D> pts;
    pts.reserve(static_cast<size_t>(len / 2));
    for (jsize i = 0; i < len; i += 2) {
        pts.push_back({input[static_cast<size_t>(i)], input[static_cast<size_t>(i + 1)]});
    }

    return porua::native::hitTestStroke(pts, testX, testY, maxDistance) ? JNI_TRUE : JNI_FALSE;
}

}  // extern "C"
