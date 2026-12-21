import CryptoKit
import Flutter
import PDFKit
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  private let channelName = "com.porua.porua/native_pdf"
  private var previousBrightness: CGFloat?

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)

    let channel = FlutterMethodChannel(
      name: channelName,
      binaryMessenger: engineBridge.applicationRegistrar.messenger()
    )

    channel.setMethodCallHandler { [weak self] call, result in
      guard let self = self else { return }
      switch call.method {
      case "getThumbnail":
        guard let args = call.arguments as? [String: Any],
              let filePath = args["filePath"] as? String else {
          result(FlutterError(code: "INVALID_PATH", message: "File path is null", details: nil))
          return
        }
        let width = args["width"] as? Int ?? 260
        let height = args["height"] as? Int ?? 380
        self.renderPdfThumbnail(filePath: filePath, width: width, height: height, result: result)

      case "setScreenBrightness":
        let args = call.arguments as? [String: Any]
        let brightness = args?["brightness"] as? Double ?? -1.0
        DispatchQueue.main.async {
          if brightness < 0 {
            if let prev = self.previousBrightness {
              UIScreen.main.brightness = prev
              self.previousBrightness = nil
            }
          } else {
            if self.previousBrightness == nil {
              self.previousBrightness = UIScreen.main.brightness
            }
            UIScreen.main.brightness = CGFloat(min(max(brightness, 0.01), 1.0))
          }
          result(true)
        }

      case "setKeepScreenOn":
        let args = call.arguments as? [String: Any]
        let keepOn = args?["keepOn"] as? Bool ?? true
        DispatchQueue.main.async {
          UIApplication.shared.isIdleTimerDisabled = keepOn
          result(true)
        }

      case "getReadingEnvironment":
        UIDevice.current.isBatteryMonitoringEnabled = true
        let level = UIDevice.current.batteryLevel
        let batteryPct = level >= 0 ? Int(level * 100.0) : -1
        let state = UIDevice.current.batteryState
        let isCharging = state == .charging || state == .full
        let lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled
        let memMb = Int64(ProcessInfo.processInfo.physicalMemory / (1024 * 1024))
        result([
          "platform": "ios",
          "batteryPercent": batteryPct,
          "isCharging": isCharging,
          "isLowPowerMode": lowPower,
          "availableMemoryMb": memMb,
          "cppEngineLoaded": false,
          "cppEngineVersion": "ios-swift-fallback",
          "rustLibraryAvailable": false
        ])

      case "shareStudyNotes":
        let args = call.arguments as? [String: Any]
        let content = args?["content"] as? String ?? ""
        DispatchQueue.main.async {
          if let rootVC = UIApplication.shared.connectedScenes
            .compactMap({ $0 as? UIWindowScene })
            .flatMap({ $0.windows })
            .first(where: { $0.isKeyWindow })?.rootViewController {
            let activityVC = UIActivityViewController(activityItems: [content], applicationActivities: nil)
            rootVC.present(activityVC, animated: true)
            result(true)
          } else {
            result(false)
          }
        }

      default:
        result(FlutterMethodNotImplemented)
      }
    }
  }

  private func renderPdfThumbnail(
    filePath: String,
    width: Int,
    height: Int,
    result: @escaping FlutterResult
  ) {
    DispatchQueue.global(qos: .userInitiated).async {
      let url = URL(fileURLWithPath: filePath)
      guard let doc = PDFDocument(url: url), let page = doc.page(at: 0) else {
        DispatchQueue.main.async { result(nil) }
        return
      }
      let cacheDir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first!
        .appendingPathComponent("pdf_thumbnails", isDirectory: true)
      try? FileManager.default.createDirectory(at: cacheDir, withIntermediateDirectories: true)

      let digest = Insecure.MD5.hash(data: Data(filePath.utf8))
      let hex = digest.map { String(format: "%02x", $0) }.joined()
      let targetUrl = cacheDir.appendingPathComponent("\(hex).jpg")

      if FileManager.default.fileExists(atPath: targetUrl.path) {
        DispatchQueue.main.async { result(targetUrl.path) }
        return
      }

      let thumbSize = CGSize(width: width, height: height)
      let image = page.thumbnail(of: thumbSize, for: .mediaBox)
      if let data = image.jpegData(compressionQuality: 0.85) {
        try? data.write(to: targetUrl)
        DispatchQueue.main.async { result(targetUrl.path) }
      } else {
        DispatchQueue.main.async { result(nil) }
      }
    }
  }
}
