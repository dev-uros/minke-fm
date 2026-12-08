import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("rust")
}

/*
 * Release signing.
 *
 * Both the keystore and this file live in ~/.minke-fm, outside the repository:
 * they cannot be committed by accident and they survive a `git clean`. When the
 * file is absent the release build is simply left unsigned, so a checkout on
 * another machine still builds rather than failing on a missing secret.
 */
val keyProperties = Properties().apply {
    val path = System.getenv("MINKE_KEY_PROPERTIES")
        ?: "${System.getProperty("user.home")}/.minke-fm/key.properties"
    val file = File(path)
    if (file.exists()) {
        file.inputStream().use { load(it) }
    }
}

val tauriProperties = Properties().apply {
    val propFile = file("tauri.properties")
    if (propFile.exists()) {
        propFile.inputStream().use { load(it) }
    }
}

android {
    compileSdk = 36
    namespace = "com.fifthguild.minkefm"
    defaultConfig {
        // Plain http, in every build: a large share of radio stations still stream over
        // http (68 of Slovenia's 111), and with Tauri's default of "false" the release
        // player refused every one of them, so they were skipped as dead. iOS allows the
        // same through NSAllowsArbitraryLoads in Info.plist.
        manifestPlaceholders["usesCleartextTraffic"] = "true"
        applicationId = "com.fifthguild.minkefm"
        minSdk = 24
        targetSdk = 36
        versionCode = tauriProperties.getProperty("tauri.android.versionCode", "1").toInt()
        versionName = tauriProperties.getProperty("tauri.android.versionName", "1.0")
    }
    signingConfigs {
        if (keyProperties.getProperty("storeFile") != null) {
            create("release") {
                storeFile = file(keyProperties.getProperty("storeFile"))
                storePassword = keyProperties.getProperty("storePassword")
                keyAlias = keyProperties.getProperty("keyAlias")
                keyPassword = keyProperties.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        getByName("debug") {
            manifestPlaceholders["usesCleartextTraffic"] = "true"
            isDebuggable = true
            isJniDebuggable = true
            isMinifyEnabled = false
            packaging {                jniLibs.keepDebugSymbols.add("*/arm64-v8a/*.so")
                jniLibs.keepDebugSymbols.add("*/armeabi-v7a/*.so")
                jniLibs.keepDebugSymbols.add("*/x86/*.so")
                jniLibs.keepDebugSymbols.add("*/x86_64/*.so")
            }
        }
        getByName("release") {
            signingConfig = signingConfigs.findByName("release")
            isMinifyEnabled = true
            proguardFiles(
                *fileTree(".") { include("**/*.pro") }
                    .plus(getDefaultProguardFile("proguard-android-optimize.txt"))
                    .toList().toTypedArray()
            )
        }
    }
    kotlinOptions {
        jvmTarget = "1.8"
    }
    buildFeatures {
        buildConfig = true
    }
}

rust {
    rootDirRel = "../../../"
}

dependencies {
    implementation("androidx.webkit:webkit:1.14.0")
    // Playback that survives backgrounding, plus the lock screen controls.
    implementation("androidx.media3:media3-exoplayer:1.11.0")
    // HLS (.m3u8): plenty of stations stream this way, SBC Radyo Sesel among them. Without the
    // module the player could not even set the station up, and the last one played on.
    implementation("androidx.media3:media3-exoplayer-hls:1.11.0")
    implementation("androidx.media3:media3-session:1.11.0")
    // The Play Store's own rating window, shown over the app (PlayerPlugin.requestReview).
    implementation("com.google.android.play:review:2.0.2")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("androidx.activity:activity-ktx:1.10.1")
    // The launch screen. Mandatory on Android 12+ anyway, so it is configured
    // rather than fought.
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("com.google.android.material:material:1.12.0")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.1.4")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.5.0")
}

apply(from = "tauri.build.gradle.kts")