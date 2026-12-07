plugins {
    id("com.android.application") version "8.11.1"
    id("org.jetbrains.kotlin.android") version "2.1.0"
}

android {
    namespace = "org.xbvr.quest"
    compileSdk = 35

    defaultConfig {
        applicationId = "org.xbvr.quest"
        minSdk = 34
        targetSdk = 34
        versionCode = 1
        versionName = "0.1.0"
        ndk { abiFilters += "arm64-v8a" }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    packaging.resources.excludes += setOf("META-INF/LICENSE", "LICENSE", "LICENSE.MIT")
}

kotlin { jvmToolchain(17) }

dependencies {
    val spatialVersion = "0.15.0"
    implementation("com.meta.spatial:meta-spatial-sdk:$spatialVersion")
    implementation("com.meta.spatial:meta-spatial-sdk-toolkit:$spatialVersion")
    implementation("com.meta.spatial:meta-spatial-sdk-vr:$spatialVersion")
    debugImplementation("com.meta.spatial:meta-spatial-sdk-castinputforward:$spatialVersion")
    implementation("androidx.media3:media3-exoplayer:1.4.1")
    implementation("androidx.media3:media3-exoplayer-hls:1.4.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    testImplementation("com.squareup.okhttp3:mockwebserver:4.12.0")
}
