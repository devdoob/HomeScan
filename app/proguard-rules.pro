# kotlinx.serialization
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers @kotlinx.serialization.Serializable class com.homescan.capture.** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}

# ARCore
-keep class com.google.ar.** { *; }
-dontwarn com.google.ar.**
