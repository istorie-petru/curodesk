import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.roborazzi)
}
android {
    namespace = "org.curodav.feeds"
    compileSdk = 35
    defaultConfig {
        applicationId = "org.curo.feeds"
        minSdk = 26
        targetSdk = 35
    }
    buildFeatures { compose = true; buildConfig = true }
    // Release signing comes from keystore.properties (never committed): storeFile, storePassword, keyAlias, keyPassword.
    val keystore = rootProject.file("keystore.properties").takeIf { it.exists() }?.let { f -> Properties().apply { f.inputStream().use { load(it) } } }
    if (keystore != null) signingConfigs.create("release") {
        storeFile = file(keystore.getProperty("storeFile")); storePassword = keystore.getProperty("storePassword")
        keyAlias = keystore.getProperty("keyAlias"); keyPassword = keystore.getProperty("keyPassword")
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release")
        }
    }
    // The apps' words for unit tests (TestWords.kt), one copy for every module.
    sourceSets["test"].java.srcDir(rootProject.file("design-system/src/testShared/kotlin"))
    // The smoke test's helper; the UI tests run on the JVM (Robolectric), kept small while other work runs.
    sourceSets["test"].java.srcDir(rootProject.file("design-system/src/testSmoke/kotlin"))
    testOptions.unitTests {
        isIncludeAndroidResources = true
        all { it.maxHeapSize = "1g"; it.maxParallelForks = 1; it.systemProperty("roborazzi.test.record", "true") }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlin { jvmToolchain(17) }
}
dependencies {
    testImplementation(libs.robolectric)
    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.ui.test.junit4)
    testImplementation(libs.roborazzi)
    testImplementation(libs.roborazzi.compose)
    testImplementation(libs.roborazzi.junit.rule)
    // Only in debug builds, for the test activity Compose's rule starts; never in a release APK.
    debugImplementation(libs.compose.ui.test.manifest)
    implementation(project(":core:sdk"))
    implementation(project(":design-system"))
    implementation(libs.activity.compose)
    implementation(libs.lifecycle.viewmodel.compose)
    implementation(libs.work.runtime)
    // A podcast's episodes play in the background (ListenService), as Music's songs do.
    implementation(libs.media3.exoplayer)
    implementation(libs.media3.session)
    testImplementation(libs.junit)
    testImplementation(libs.coroutines.test)
}
