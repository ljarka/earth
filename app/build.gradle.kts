plugins {
    alias(libs.plugins.android.application)
}

/** Copies the web page from the repository root into the app, so there is one source for both. */
abstract class CopyWebPage : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val page: ConfigurableFileCollection

    @get:Internal
    abstract val root: DirectoryProperty

    @get:OutputDirectory
    abstract val output: DirectoryProperty

    @TaskAction
    fun copy() {
        val target = output.get().asFile
        target.deleteRecursively()
        page.files.forEach { it.copyTo(target.resolve(it.relativeTo(root.get().asFile))) }
    }
}

android {
    namespace = "com.github.ljarka.earth"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.github.ljarka.earth"
        minSdk = 26
        targetSdk = 35
        // Set by the release workflow from the VERSION file; local builds are 1 / "dev".
        versionCode = System.getenv("EARTH_VERSION_CODE")?.toInt() ?: 1
        versionName = System.getenv("EARTH_VERSION_NAME") ?: "dev"
    }

    // Release signing comes from GitHub secrets in the release workflow. Without it, release
    // builds use the debug key so they still build locally.
    val releaseKeystore = System.getenv("EARTH_KEYSTORE_PATH")?.let(::file)?.takeIf { it.exists() }
    signingConfigs {
        if (releaseKeystore != null) {
            create("release") {
                storeFile = releaseKeystore
                storePassword = System.getenv("EARTH_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("EARTH_KEY_ALIAS")
                keyPassword = System.getenv("EARTH_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        debug {
            // Installs next to the version from Obtainium instead of colliding with it.
            applicationIdSuffix = ".debug"
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.getByName(if (releaseKeystore != null) "release" else "debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
}

val copyWebPage = tasks.register<CopyWebPage>("copyWebPage") {
    val web = rootProject.layout.projectDirectory
    root.set(web)
    page.from(web.file("index.html"), web.dir("css").asFileTree, web.dir("js").asFileTree, web.dir("textures").asFileTree)
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(copyWebPage, CopyWebPage::output)
    }
}

dependencies {
    implementation(libs.androidx.core)
    implementation(libs.androidx.webkit)
}
