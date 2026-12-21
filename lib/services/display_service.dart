import 'dart:io';
import 'package:flutter/services.dart';

class DisplayService {
  static const MethodChannel _channel = MethodChannel('com.porua.porua/native_pdf');
  static const EventChannel _hardwareEventChannel = EventChannel('com.porua.porua/hardware_events');

  /// Set device hardware brightness from 0.0 (1%) to 1.0 (100%), or -1.0 for system default.
  static Future<void> setHardwareBrightness(double brightness) async {
    if (!Platform.isAndroid && !Platform.isIOS) return;
    try {
      await _channel.invokeMethod('setScreenBrightness', {
        'brightness': brightness,
      });
    } catch (_) {}
  }

  /// Keep the screen awake (prevent sleep/timeout while studying).
  static Future<void> setKeepScreenOn(bool keepOn) async {
    if (!Platform.isAndroid && !Platform.isIOS) return;
    try {
      await _channel.invokeMethod('setKeepScreenOn', {
        'keepOn': keepOn,
      });
    } catch (_) {}
  }

  /// Fetch device reading environment & native engine diagnostics from Kotlin/Swift.
  static Future<Map<String, dynamic>?> getReadingEnvironment() async {
    if (!Platform.isAndroid && !Platform.isIOS) return null;
    try {
      final res = await _channel.invokeMethod<Map<dynamic, dynamic>>('getReadingEnvironment');
      if (res != null) {
        return Map<String, dynamic>.from(res);
      }
    } catch (_) {}
    return null;
  }

  /// Enable or disable hardware volume-key paging while inside a book reader.
  static Future<void> setVolumeKeyPagingEnabled(bool enabled) async {
    if (!Platform.isAndroid) return;
    try {
      await _channel.invokeMethod('setVolumeKeyPagingEnabled', {
        'enabled': enabled,
      });
    } catch (_) {}
  }

  /// Stream of hardware key events (`volume_up`, `volume_down`) emitted by Kotlin.
  static Stream<String> get volumeKeyEvents {
    if (!Platform.isAndroid) {
      return const Stream<String>.empty();
    }
    return _hardwareEventChannel
        .receiveBroadcastStream()
        .where((event) => event is String)
        .cast<String>();
  }

  /// Share formatted Markdown study notes via Android/iOS native share sheet.
  static Future<bool> shareStudyNotes({
    required String title,
    required String content,
  }) async {
    if (!Platform.isAndroid && !Platform.isIOS) return false;
    try {
      final ok = await _channel.invokeMethod<bool>('shareStudyNotes', {
        'title': title,
        'content': content,
      });
      return ok ?? false;
    } catch (_) {
      return false;
    }
  }
}
