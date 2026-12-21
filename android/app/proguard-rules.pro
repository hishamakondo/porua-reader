# Flutter Rules
-keep class io.flutter.app.** { *; }
-keep class io.flutter.plugin.**  { *; }
-keep class io.flutter.util.**  { *; }
-keep class io.flutter.view.**  { *; }
-keep class io.flutter.**  { *; }
-keep class io.flutter.plugins.**  { *; }
-dontwarn io.flutter.**

# Syncfusion
-keep class com.syncfusion.** { *; }
-dontwarn com.syncfusion.**

# AndroidX
-keep class androidx.** { *; }
-dontwarn androidx.**

# Porua Native & JNI Bridges
-keep class com.porua.porua.** { *; }
-keepclassmembers class com.porua.porua.** { *; }
-keepclasseswithmembernames class * {
    native <methods>;
}
