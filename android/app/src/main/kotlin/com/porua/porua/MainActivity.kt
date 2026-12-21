package com.porua.porua

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.os.PowerManager
import android.provider.MediaStore
import android.view.KeyEvent
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import kotlin.concurrent.thread

class MainActivity : FlutterActivity() {
    @Volatile
    private var volumeKeyPagingEnabled: Boolean = false

    @Volatile
    private var hardwareEventSink: EventChannel.EventSink? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        EventChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            PoruaChannelContract.HARDWARE_EVENTS_CHANNEL,
        ).setStreamHandler(object : EventChannel.StreamHandler {
            override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                hardwareEventSink = events
            }

            override fun onCancel(arguments: Any?) {
                hardwareEventSink = null
                volumeKeyPagingEnabled = false
            }
        })

        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            PoruaChannelContract.METHOD_CHANNEL,
        ).setMethodCallHandler { call, result ->
            when (call.method) {
                PoruaChannelContract.METHOD_GET_THUMBNAIL -> {
                    val filePath = call.argument<String>("filePath")
                    val width = call.argument<Int>("width") ?: 260
                    val height = call.argument<Int>("height") ?: 380
                    if (filePath == null) {
                        result.error("INVALID_PATH", "File path is null", null)
                        return@setMethodCallHandler
                    }
                    renderPdfThumbnailAsync(filePath, width, height, result)
                }

                PoruaChannelContract.METHOD_SET_SCREEN_BRIGHTNESS -> {
                    val brightness = call.argument<Double>("brightness")?.toFloat() ?: -1f
                    runOnUiThread {
                        val lp = window.attributes
                        lp.screenBrightness = if (brightness < 0) -1f else brightness.coerceIn(0.01f, 1.0f)
                        window.attributes = lp
                        result.success(true)
                    }
                }

                PoruaChannelContract.METHOD_SET_KEEP_SCREEN_ON -> {
                    val keepOn = call.argument<Boolean>("keepOn") ?: true
                    runOnUiThread {
                        if (keepOn) {
                            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                        } else {
                            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                        }
                        result.success(true)
                    }
                }

                PoruaChannelContract.METHOD_QUERY_ALL_DOCUMENTS -> {
                    queryAllDeviceDocumentsAsync(result)
                }

                PoruaChannelContract.METHOD_GET_READING_ENVIRONMENT -> {
                    result.success(collectReadingEnvironment().toMap())
                }

                PoruaChannelContract.METHOD_SIMPLIFY_STROKE -> {
                    val rawPoints = call.argument<List<Double>>("points")
                    val epsilon = call.argument<Double>("epsilon") ?: 1.8
                    if (rawPoints == null) {
                        result.error("INVALID_ARGS", "points list is required", null)
                        return@setMethodCallHandler
                    }
                    val simplified = PoruaCppBridge.simplifyStroke(rawPoints.toDoubleArray(), epsilon)
                    result.success(simplified.toList())
                }

                PoruaChannelContract.METHOD_HIT_TEST_STROKE -> {
                    val rawPoints = call.argument<List<Double>>("points")
                    val testX = call.argument<Double>("testX") ?: 0.0
                    val testY = call.argument<Double>("testY") ?: 0.0
                    val maxDist = call.argument<Double>("maxDistance") ?: 18.0
                    if (rawPoints == null) {
                        result.success(false)
                        return@setMethodCallHandler
                    }
                    val hit = PoruaCppBridge.hitTestStroke(rawPoints.toDoubleArray(), testX, testY, maxDist)
                    result.success(hit)
                }

                PoruaChannelContract.METHOD_SET_VOLUME_KEY_PAGING -> {
                    volumeKeyPagingEnabled = call.argument<Boolean>("enabled") ?: false
                    result.success(volumeKeyPagingEnabled)
                }

                PoruaChannelContract.METHOD_SHARE_STUDY_NOTES -> {
                    val title = call.argument<String>("title") ?: "পড়ুয়া স্টাডি নোট"
                    val content = call.argument<String>("content") ?: ""
                    runOnUiThread {
                        try {
                            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_SUBJECT, title)
                                putExtra(Intent.EXTRA_TEXT, content)
                            }
                            startActivity(Intent.createChooser(sendIntent, "নোট শেয়ার করুন"))
                            result.success(true)
                        } catch (e: Exception) {
                            result.error("SHARE_ERROR", e.message, null)
                        }
                    }
                }

                else -> result.notImplemented()
            }
        }
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        val sink = hardwareEventSink
        if (volumeKeyPagingEnabled && sink != null) {
            when (keyCode) {
                KeyEvent.KEYCODE_VOLUME_UP -> {
                    runOnUiThread { sink.success("volume_up") }
                    return true
                }
                KeyEvent.KEYCODE_VOLUME_DOWN -> {
                    runOnUiThread { sink.success("volume_down") }
                    return true
                }
            }
        }
        return super.onKeyDown(keyCode, event)
    }

    private fun collectReadingEnvironment(): ReadingEnvironmentSnapshot {
        val batteryIntent = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val batteryPct = if (level >= 0 && scale > 0) ((level * 100f) / scale).toInt() else -1
        val status = batteryIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
            status == BatteryManager.BATTERY_STATUS_FULL

        val powerManager = getSystemService(Context.POWER_SERVICE) as? PowerManager
        val isLowPower = powerManager?.isPowerSaveMode ?: false

        val activityManager = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        activityManager?.getMemoryInfo(memInfo)
        val availMb = memInfo.availMem / (1024L * 1024L)

        val rustSo = File(applicationInfo.nativeLibraryDir, "libporua_core.so")
        return ReadingEnvironmentSnapshot(
            platform = "android",
            batteryPercent = batteryPct,
            isCharging = isCharging,
            isLowPowerMode = isLowPower,
            availableMemoryMb = availMb,
            cppEngineLoaded = PoruaCppBridge.isLoaded(),
            cppEngineVersion = PoruaCppBridge.engineVersion(),
            rustLibraryAvailable = rustSo.exists(),
        )
    }

    private fun renderPdfThumbnailAsync(
        filePath: String,
        width: Int,
        height: Int,
        result: MethodChannel.Result,
    ) {
        thread {
            try {
                val cacheDir = File(context.cacheDir, "pdf_thumbnails")
                if (!cacheDir.exists()) cacheDir.mkdirs()

                val md5 = MessageDigest.getInstance("MD5").digest(filePath.toByteArray())
                    .joinToString("") { "%02x".format(it) }
                val cachedFile = File(cacheDir, "$md5.jpg")

                if (cachedFile.exists() && cachedFile.length() > 0) {
                    runOnUiThread { result.success(cachedFile.absolutePath) }
                    return@thread
                }

                val file = File(filePath)
                if (!file.exists()) {
                    runOnUiThread { result.error("FILE_NOT_FOUND", "File does not exist: $filePath", null) }
                    return@thread
                }

                val fileDescriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
                val pdfRenderer = PdfRenderer(fileDescriptor)
                if (pdfRenderer.pageCount == 0) {
                    pdfRenderer.close()
                    fileDescriptor.close()
                    runOnUiThread { result.success(null) }
                    return@thread
                }

                val page = pdfRenderer.openPage(0)
                val pageWidth = page.width
                val pageHeight = page.height
                val scale = Math.min(width.toFloat() / pageWidth, height.toFloat() / pageHeight)
                val targetW = Math.max(1, (pageWidth * scale).toInt())
                val targetH = Math.max(1, (pageHeight * scale).toInt())

                val bitmap = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
                bitmap.eraseColor(Color.WHITE)
                page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)

                FileOutputStream(cachedFile).use { fos ->
                    bitmap.compress(Bitmap.CompressFormat.JPEG, 85, fos)
                    fos.flush()
                }

                page.close()
                pdfRenderer.close()
                fileDescriptor.close()

                runOnUiThread { result.success(cachedFile.absolutePath) }
            } catch (e: Exception) {
                runOnUiThread { result.error("RENDER_ERROR", e.message, null) }
            }
        }
    }

    private fun queryAllDeviceDocumentsAsync(result: MethodChannel.Result) {
        thread {
            val filePaths = LinkedHashSet<String>()
            val volumeRoots = LinkedHashSet<String>()
            try {
                val projection = arrayOf(MediaStore.Files.FileColumns.DATA)
                val selection = "(${MediaStore.Files.FileColumns.DATA} LIKE '%.pdf' OR ${MediaStore.Files.FileColumns.DATA} LIKE '%.epub' OR ${MediaStore.Files.FileColumns.MIME_TYPE} = 'application/pdf')"
                val cursor = context.contentResolver.query(
                    MediaStore.Files.getContentUri("external"),
                    projection,
                    selection,
                    null,
                    null,
                )
                cursor?.use {
                    val dataCol = it.getColumnIndex(MediaStore.Files.FileColumns.DATA)
                    if (dataCol != -1) {
                        while (it.moveToNext()) {
                            val path = it.getString(dataCol)
                            if (path != null) {
                                val f = File(path)
                                if (f.exists() && f.length() > 0) {
                                    filePaths.add(path)
                                }
                            }
                        }
                    }
                }
            } catch (_: Exception) {
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    val volumeNames = MediaStore.getExternalVolumeNames(context)
                    for (volName in volumeNames) {
                        if (volName != "external") {
                            val cursorVol = context.contentResolver.query(
                                MediaStore.Files.getContentUri(volName),
                                arrayOf(MediaStore.Files.FileColumns.DATA),
                                "(${MediaStore.Files.FileColumns.DATA} LIKE '%.pdf' OR ${MediaStore.Files.FileColumns.DATA} LIKE '%.epub')",
                                null,
                                null,
                            )
                            cursorVol?.use {
                                val dataCol = it.getColumnIndex(MediaStore.Files.FileColumns.DATA)
                                if (dataCol != -1) {
                                    while (it.moveToNext()) {
                                        val path = it.getString(dataCol)
                                        if (path != null) {
                                            val f = File(path)
                                            if (f.exists() && f.length() > 0) {
                                                filePaths.add(path)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                } catch (_: Exception) {
                }
            }

            try {
                volumeRoots.add(Environment.getExternalStorageDirectory().absolutePath)
                val extDirs = context.getExternalFilesDirs(null)
                for (dir in extDirs) {
                    if (dir != null) {
                        val p = dir.absolutePath
                        val androidIdx = p.indexOf("/Android")
                        if (androidIdx > 0) {
                            val root = p.substring(0, androidIdx)
                            if (File(root).exists()) {
                                volumeRoots.add(root)
                            }
                        }
                    }
                }

                val storageDir = File("/storage")
                if (storageDir.exists() && storageDir.isDirectory) {
                    val entries = storageDir.listFiles()
                    if (entries != null) {
                        for (e in entries) {
                            val name = e.name
                            if (!name.equals("self") && !name.equals("emulated") && !name.equals("knox-emulated") && e.canRead()) {
                                volumeRoots.add(e.absolutePath)
                            }
                        }
                    }
                }
            } catch (_: Exception) {
            }

            runOnUiThread {
                result.success(
                    mapOf(
                        "mediaStoreFiles" to ArrayList(filePaths),
                        "volumeRoots" to ArrayList(volumeRoots),
                    ),
                )
            }
        }
    }
}
