import java.security.MessageDigest
import java.util.Base64
import java.util.Properties
import org.gradle.api.provider.Property

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
}

// CI diagnostics: register a problem matcher so compiler/KSP/test failures
// show up as annotations on the (public) run page — no workflow change needed.
if (System.getenv("GITHUB_ACTIONS") == "true") {
    println("::add-matcher::" + rootProject.file("scripts/ci/kotlin-problem-matcher.json").absolutePath)
}

// Gradle does NOT expose local.properties as project properties (AGP only reads
// sdk.dir from it) — load it explicitly so the documented workflow
// (local.properties.example) actually takes effect. Command-line -P and
// CI-provided properties still take precedence.
val localProps = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
fun projectProp(name: String): String? =
    (project.findProperty(name) as String?)?.trim()?.takeIf { it.isNotBlank() }
        ?: localProps.getProperty(name)?.trim()?.takeIf { it.isNotBlank() }

android {
    namespace = "com.kiaraen.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.kiaraen.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 58
        versionName = "0.10.44"

        val market = projectProp("kiara.market") ?: "myket"
        require(market == "myket" || market == "bazaar") { "kiara.market must be myket or bazaar" }
        buildConfigField("String", "MARKET", "\"$market\"")
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"466806192409-fnoijm86ptfsvhe2h2dop5ebgim13qpk.apps.googleusercontent.com\"")

        // Publishable Supabase values only (anon key is public-safe behind RLS).
        buildConfigField("String", "SUPABASE_URL", "\"${projectProp("kiara.supabase.url") ?: ""}\"")
        buildConfigField("String", "SUPABASE_ANON_KEY", "\"${projectProp("kiara.supabase.anonKey") ?: ""}\"")
    }

    signingConfigs {
        create("release") {
            // CI injects these as -P properties from GitHub Secrets; local builds may use local.properties.
            val storeFilePath = projectProp("kiara.signing.storeFile")
            if (storeFilePath != null) {
                storeFile = file(storeFilePath)
                storePassword = projectProp("kiara.signing.storePassword")!!
                keyAlias = projectProp("kiara.signing.keyAlias")!!
                keyPassword = projectProp("kiara.signing.keyPassword")!!
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (projectProp("kiara.signing.storeFile") != null) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }

    testOptions {
        // Robolectric UI tests render real resources (khead.png, strings, themes)
        unitTests.isIncludeAndroidResources = true
    }
}

// ── kiara web UI ────────────────────────────────────────────────────────────
// The approved design, exported as ONE self-contained file (web/kiara-app.html),
// IS the app UI. At build time it is unpacked into assets/web/: every inline
// base64 image/font becomes a real file (deduplicated, decoded lazily by the
// WebView instead of parsing a 16 MB page), the hooks in web/patches.json are
// applied and the shell files (kiara-shell.css, kiara-fit.js, kiara-live.js)
// are added. No web/kiara-app.html → nothing is packed and the native Compose
// UI runs as before. Preview the same output: python3 scripts/web/build_web.py
abstract class PrepareKiaraWeb : DefaultTask() {
    @get:InputDirectory
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val webDir: DirectoryProperty

    @get:Input
    abstract val supabaseUrl: Property<String>

    @get:Input
    abstract val supabaseAnon: Property<String>

    @get:Input
    abstract val botUrl: Property<String>

    @get:Input
    abstract val duelUrl: Property<String>

    @get:OutputDirectory
    abstract val outputDir: DirectoryProperty

    @TaskAction
    fun pack() {
        val out = outputDir.get().asFile
        out.deleteRecursively()
        out.mkdirs()
        val src = webDir.get().asFile
        val page = src.resolve("kiara-app.html")
        if (!page.isFile) {
            logger.lifecycle("kiara web: web/kiara-app.html not found, the native UI is used")
            return
        }
        val dest = out.resolve("web")
        dest.resolve("m").mkdirs()
        var html = page.readText(Charsets.UTF_8).replace("\r\n", "\n")
        // displayed version always follows versionName (the 16 MB page
        // cannot be re-pushed for a one-line version bump)
        html = html.replace(Regex("""(<span class="val" dir="ltr">)[0-9.]+(</span>)"""), "$1" + "0.10.44" + "$2")

        val patchFile = src.resolve("patches.json")
        if (patchFile.isFile) {
            @Suppress("UNCHECKED_CAST")
            val patches = groovy.json.JsonSlurper().parse(patchFile) as List<Map<String, Any?>>
            for (p in patches) {
                val name = p["name"]?.toString() ?: "?"
                val find = p["find"]?.toString() ?: continue
                val replace = p["replace"]?.toString() ?: ""
                val at = html.indexOf(find)
                if (at < 0) {
                    // Fail closed: a skipped hook ships the raw prototype
                    // (demo numbers, fake actions) in a green build.
                    throw GradleException(
                        "kiara web: hook '$name' not found in kiara-app.html — " +
                            "update web/patches.json with the renamed markup",
                    )
                }
                html = if (p["all"] == true) html.replace(find, replace)
                       else html.substring(0, at) + replace + html.substring(at + find.length)
            }
        }

        val types = mapOf(
            "image/png" to "png", "image/jpeg" to "jpg", "image/jpg" to "jpg", "image/webp" to "webp",
            "image/gif" to "gif", "image/svg+xml" to "svg", "font/woff2" to "woff2", "font/woff" to "woff",
            "font/ttf" to "ttf", "font/otf" to "otf", "application/font-woff2" to "woff2",
            "application/x-font-ttf" to "ttf",
        )
        val names = HashMap<String, String>()
        val sha1 = MessageDigest.getInstance("SHA-1")
        val dataUri = Regex("data:([a-zA-Z0-9.+/-]+);base64,([A-Za-z0-9+/=]+)")
        html = dataUri.replace(html) { m ->
            val ext = types[m.groupValues[1].lowercase()]
            if (ext == null) {
                m.value
            } else {
                val b64 = m.groupValues[2]
                names.getOrPut(b64) {
                    val bytes = Base64.getMimeDecoder().decode(b64)
                    val id = sha1.digest(bytes).joinToString("") { b -> "%02x".format(b) }.take(16)
                    val file = "m/$id.$ext"
                    dest.resolve(file).writeBytes(bytes)
                    file
                }
            }
        }

        val head = buildString {
            append("<script>")
            if (supabaseUrl.get().isNotBlank() && supabaseAnon.get().isNotBlank()) {
                val esc: (String) -> String = { it.replace("\\\\", "\\\\\\\\").replace("\"", "\\\\\"") }
                append("window.KIARA_CFG={url:\"").append(esc(supabaseUrl.get()))
                append("\",anon:\"").append(esc(supabaseAnon.get()))
                append("\",bot:\"").append(esc(botUrl.get())).append("\",duel:\"").append(esc(duelUrl.get())).append("\"};")
            }
            append("</script>\n")
            // dark theme class before first paint (no flash)
            append("<script>try{var d=localStorage.getItem('kiara.dark');")
            append("if(d!=='0'&&d!=='1')d=matchMedia('(prefers-color-scheme: dark)').matches?'1':'0';")
            append("if(d==='1')document.documentElement.classList.add('kdark')}catch(e){}</script>\n")
            append("<meta name=\"color-scheme\" content=\"light dark\">\n")
            append("<link rel=\"stylesheet\" href=\"kiara-shell.css\">\n")
            append("<link rel=\"stylesheet\" href=\"kiara-dark.css\">\n")
            append("<link rel=\"stylesheet\" href=\"kiara-home.css\">\n")
            append("<link rel=\"stylesheet\" href=\"kiara-pages.css\">\n")
            append("<link rel=\"stylesheet\" href=\"kiara-duel.css\">\n")
            append("<script src=\"kiara-fit.js\"></script>\n")
        }
        html = html.replaceFirst("</head>", head + "</head>")
        val tail = "<script src=\"kiara-auth.js\"></script>\n<script src=\"kiara-curriculum.js\"></script>\n<script src=\"kiara-live.js\"></script>\n<script src=\"kiara-home.js\"></script>\n<script src=\"kiara-pages.js\"></script>\n<script src=\"kiara-duel.js\"></script>\n<script src=\"kiara-ads.js\"></script>\n"
        val end = html.lastIndexOf("</body>")
        html = if (end >= 0) html.substring(0, end) + tail + html.substring(end) else html + tail
        dest.resolve("index.html").writeText(html, Charsets.UTF_8)
        for (n in listOf("kiara-shell.css", "kiara-dark.css", "kiara-home.css", "kiara-pages.css", "kiara-duel.css", "kiara-mascot.webp", "kiara-head.png", "kiara-avatar-default.png", "kiara-fit.js", "kiara-auth.js", "kiara-curriculum.js", "kiara-live.js", "kiara-home.js", "kiara-pages.js", "kiara-duel.js", "kiara-ads.js", "privacy.html")) {
            val f = src.resolve(n)
            if (!f.isFile) throw GradleException("kiara web: shell file '$n' missing from web/")
            f.copyTo(dest.resolve(n), overwrite = true)
        }
        // soft 3D clay icons (kiara-home.js -> icons/clay-*.webp)
        src.resolve("icons").listFiles()?.filter { it.isFile }?.forEach { f ->
            val d = dest.resolve("icons"); d.mkdirs()
            f.copyTo(d.resolve(f.name), overwrite = true)
        }
        logger.lifecycle("kiara web: ${html.length / 1024} KB page, ${names.size} media files")
    }
}

androidComponents {
    onVariants { variant ->
        val prep = tasks.register<PrepareKiaraWeb>(
            "prepareKiaraWeb" + variant.name.replaceFirstChar { it.uppercase() },
        ) {
            webDir.set(rootProject.layout.projectDirectory.dir("web"))
            supabaseUrl.set(projectProp("kiara.supabase.url") ?: "")
            supabaseAnon.set(projectProp("kiara.supabase.anonKey") ?: "")
            // @kiaraENbot Worker (Telegram login/link + bot progress sync).
            // Public URL, no secret: the Worker holds every credential.
            botUrl.set(
                projectProp("kiara.bot.url")
                    ?: "https://kiara-vocab-bot.stagmusic4.workers.dev",
            )
            // Duel WebSocket endpoint (protocol v1, docs/duel-protocol-v1.md).
            // Empty = derived client-side from botUrl (wss://…workers.dev/duel).
            duelUrl.set(projectProp("kiara.duel.url") ?: "")
        }
        variant.sources.assets?.addGeneratedSourceDirectory(prep, PrepareKiaraWeb::outputDir)
    }
}

tasks.withType<Test>().configureEach {
    testLogging {
        events("failed")
        exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
        showStandardStreams = false
    }
}

ksp {
    // Room schema history is exported for future migration tests (see docs/07-testing.md).
    arg("room.schemaLocation", "$projectDir/schemas")
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.webkit)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services)
    implementation(libs.googleid)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.navigation.compose)
    debugImplementation(libs.androidx.compose.ui.tooling)

    implementation(libs.androidx.room.runtime)
    implementation(libs.androidx.room.ktx)
    ksp(libs.androidx.room.compiler)

    implementation(libs.androidx.work.runtime.ktx)
    implementation(libs.androidx.datastore.preferences)

    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)

    implementation(platform(libs.supabase.bom))
    implementation(libs.supabase.gotrue)
    implementation(libs.supabase.postgrest)
    implementation(libs.supabase.storage)
    implementation(libs.ktor.client.android)
    implementation(libs.adivery.sdk)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.androidx.test.junit)
    // Compose UI tests on Robolectric (NavigationSmokeTest)
    testImplementation(platform(libs.androidx.compose.bom))
    testImplementation(libs.androidx.compose.ui.test.junit4)
    debugImplementation(libs.androidx.compose.ui.test.manifest)
}

// ── launcher icon (v0.10.44) ────────────────────────────────────────────────
// Approved icon master lives as base64 JPEG text (app/icon-src/icon.jpg.b64)
// so it can travel through text-only pushes; PNG densities are generated
// into res/ at build time. Yellow field, Kiara head, subtle wide white glow.
abstract class PrepareKiaraIcon : DefaultTask() {
    @get:InputFile abstract val srcFile: RegularFileProperty
    @get:OutputDirectory abstract val resDir: DirectoryProperty
    @TaskAction fun gen() {
        val bytes = java.util.Base64.getMimeDecoder().decode(srcFile.get().asFile.readText().trim())
        val master = javax.imageio.ImageIO.read(java.io.ByteArrayInputStream(bytes))
        fun scaled(img: java.awt.image.BufferedImage, size: Int): java.awt.image.BufferedImage {
            val out = java.awt.image.BufferedImage(size, size, java.awt.image.BufferedImage.TYPE_INT_ARGB)
            val g = out.createGraphics()
            g.setRenderingHint(java.awt.RenderingHints.KEY_INTERPOLATION, java.awt.RenderingHints.VALUE_INTERPOLATION_BILINEAR)
            g.drawImage(img, 0, 0, size, size, null); g.dispose(); return out
        }
        fun write(img: java.awt.image.BufferedImage, rel: String) {
            val f = resDir.get().asFile.resolve(rel); f.parentFile.mkdirs()
            javax.imageio.ImageIO.write(img, "png", f)
        }
        // adaptive background: vertical gradient sampled from master left edge
        val bg = java.awt.image.BufferedImage(432, 432, java.awt.image.BufferedImage.TYPE_INT_ARGB)
        val bgG = bg.createGraphics()
        for (y in 0 until 432) {
            val srcY = (y.toDouble() / 432 * master.height).toInt().coerceIn(0, master.height - 1)
            bgG.color = java.awt.Color(master.getRGB(4, srcY)); bgG.fillRect(0, y, 432, 1)
        }
        bgG.dispose(); write(bg, "drawable-nodpi/ic_launcher_background.png")
        // adaptive foreground: master inset to 300/432 so the head stays in
        // the launcher safe zone, edges feathered into the background
        val fg = java.awt.image.BufferedImage(432, 432, java.awt.image.BufferedImage.TYPE_INT_ARGB)
        val inner = scaled(master, 300)
        val g2 = fg.createGraphics(); g2.drawImage(inner, 66, 66, null); g2.dispose()
        for (y in 0 until 432) for (x in 0 until 432) {
            val d = minOf(x - 66, 365 - x, y - 66, 365 - y)
            if (d in 0..11) {
                val argb = fg.getRGB(x, y)
                val a = ((argb ushr 24) and 0xFF) * (d + 1) / 12
                fg.setRGB(x, y, (a shl 24) or (argb and 0xFFFFFF))
            }
        }
        write(fg, "drawable-nodpi/ic_launcher_foreground.png")
        // legacy densities
        val sizes = mapOf("mdpi" to 48, "hdpi" to 72, "xhdpi" to 96, "xxhdpi" to 144, "xxxhdpi" to 192)
        for ((dpi, size) in sizes) {
            write(scaled(master, size), "mipmap-$dpi/ic_launcher.png")
            val round = java.awt.image.BufferedImage(size, size, java.awt.image.BufferedImage.TYPE_INT_ARGB)
            val rg = round.createGraphics()
            rg.clip = java.awt.geom.Ellipse2D.Float(0f, 0f, size.toFloat(), size.toFloat())
            rg.drawImage(scaled(master, size), 0, 0, null); rg.dispose()
            write(round, "mipmap-$dpi/ic_launcher_round.png")
        }
    }
}
val prepareKiaraIcon = tasks.register<PrepareKiaraIcon>("prepareKiaraIcon") {
    srcFile.set(layout.projectDirectory.file("icon-src/icon.jpg.b64"))
    resDir.set(layout.projectDirectory.dir("src/main/res"))
}
tasks.named("preBuild") { dependsOn(prepareKiaraIcon) }
