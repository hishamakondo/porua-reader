package com.porua.porua

/**
 * Shared Kotlin Multiplatform-style channel contract for Porua Reader native capabilities.
 * Android (Kotlin) and iOS (Swift) implement identical method names and payload schemas.
 */
object PoruaChannelContract {
    const val METHOD_CHANNEL = "com.porua.porua/native_pdf"
    const val HARDWARE_EVENTS_CHANNEL = "com.porua.porua/hardware_events"

    const val METHOD_GET_THUMBNAIL = "getThumbnail"
    const val METHOD_SET_SCREEN_BRIGHTNESS = "setScreenBrightness"
    const val METHOD_SET_KEEP_SCREEN_ON = "setKeepScreenOn"
    const val METHOD_QUERY_ALL_DOCUMENTS = "queryAllDeviceDocuments"
    const val METHOD_GET_READING_ENVIRONMENT = "getReadingEnvironment"
    const val METHOD_SIMPLIFY_STROKE = "simplifyStroke"
    const val METHOD_HIT_TEST_STROKE = "hitTestStroke"
    const val METHOD_SET_VOLUME_KEY_PAGING = "setVolumeKeyPagingEnabled"
    const val METHOD_SHARE_STUDY_NOTES = "shareStudyNotes"
}

data class ReadingEnvironmentSnapshot(
    val platform: String,
    val batteryPercent: Int,
    val isCharging: Boolean,
    val isLowPowerMode: Boolean,
    val availableMemoryMb: Long,
    val cppEngineLoaded: Boolean,
    val cppEngineVersion: String,
    val rustLibraryAvailable: Boolean,
) {
    fun toMap(): Map<String, Any> = mapOf(
        "platform" to platform,
        "batteryPercent" to batteryPercent,
        "isCharging" to isCharging,
        "isLowPowerMode" to isLowPowerMode,
        "availableMemoryMb" to availableMemoryMb,
        "cppEngineLoaded" to cppEngineLoaded,
        "cppEngineVersion" to cppEngineVersion,
        "rustLibraryAvailable" to rustLibraryAvailable,
    )
}
