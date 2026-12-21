# পড়ুয়া (Porua Reader)

অফলাইন PDF ও EPUB বুক রিডার — **Dart/Flutter**, **Rust**, **C++17**, **Kotlin**, **Swift**, এবং **Ruby** সমন্বয়ে নির্মিত পলিগ্লট আর্কিটেকচার।

## আর্কিটেকচার ও ল্যাঙ্গুয়েজ স্তরসমূহ
- **Flutter / Dart (`lib/`):** ক্রস-প্ল্যাটফর্ম UI, EPUB/PDF রিডার, স্টাডি নোট ও থিম।
- **Rust Core Engine (`rust_core/`):** `dart:ffi` C-ABI এর মাধ্যমে বাংলা ও ইংরেজি শব্দ/পঠন-সময় বিশ্লেষণ, পুরো EPUB বইয়ে দ্রুত অনুসন্ধান (`search_chapters`), FNV-1a ফিঙ্গারপ্রিন্ট এবং Markdown স্টাডি নোট এক্সপোর্ট।
- **C++17 Native Ink Engine (`native_cpp/` + `android/app/src/main/cpp/`):** Douglas-Peucker স্ট্রোক সিম্প্লিফিকেশন, সেগমেন্ট-নির্ভুল ইরেজার হিট-টেস্ট এবং অ্যাডাপ্টিভ প্রিফেচ উইন্ডো (Android NDK JNI ও `dart:ffi`)।
- **Kotlin Native Channel (`android/app/src/main/kotlin/`):** Android `MethodChannel` + `EventChannel` (পিডিএফ থাম্বনেইল, ব্রাইটনেস, ওয়েক-লক, ভলিউম বাটন পেজ টার্নিং, ব্যাটারি/RAM টেলিমেট্রি, এবং C++ JNI ব্রিজ)।
- **Swift iOS Channel (`ios/Runner/AppDelegate.swift`):** iOS-এ `PDFKit` থাম্বনেইল, ব্রাইটনেস, ওয়েক-লক ও টেলিমেট্রি প্যারিটি।
- **Ruby Tooling & Fastlane (`scripts/porua_tooling.rb`, `fastlane/Fastfile`, `Gemfile`):** পলিগ্লট স্ট্যাক অডিট, চুক্তি যাচাই ও রিলিজ অটোমেশন।

## যাচাই ও বিল্ড কমান্ড
- `cargo test --manifest-path rust_core/Cargo.toml`
- `ruby scripts/porua_tooling.rb --test`
- `ruby scripts/porua_tooling.rb --audit`
- `flutter analyze`
- `flutter test`
- `pwsh -File rust_core/build_android.ps1` (Android `.so` বিল্ড)
