package com.kiaraen.app.core

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.kiaraen.app.BuildConfig
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONArray
import org.json.JSONObject

/**
 * In-app update from GitHub Releases (Mohammad, 2026-12-26: «یک اپشن
 * اپدیت درون برنامه ای بزار ک من هی از اول دانلود نکنم»).
 *
 * Release convention (parent publishes; docs/12-release-checklist.md):
 *  - tag `v<versionName>`            e.g. `v0.10.1`
 *  - APK asset `kiaraen-v<versionName>-vc<versionCode>.apk`
 *    e.g. `kiaraen-v0.10.4-vc18.apk`. ONLY this canonical asset is ever
 *    offered: it is the release-signed build (stable signing identity).
 *    A stray `app-release.apk`/`app-debug.apk` is never picked — debug
 *    builds carry a per-machine key, so Android refuses to install them
 *    over an existing install (the v0.10.2 "stopped / still old" bug:
 *    that release carried only `app-release.apk`, signed with the
 *    release key, over a debug-signed install).
 *  - release body carries a line `versionCode: 15` (asset name wins)
 * Prereleases count (test builds ship as prereleases); drafts never do.
 * The first (newest) release that actually has an APK asset is used.
 */
object AppUpdater {

    const val RELEASES_API =
        "https://api.github.com/repos/pvwvuow/kiaraen/releases?per_page=10"

    data class ReleaseInfo(
        val versionName: String,
        val versionCode: Int?,
        val tag: String,
        val notes: String,
        val apkUrl: String,
        val apkName: String,
        val apkSize: Long,
        val prerelease: Boolean,
    ) {
        val isNewer: Boolean
            get() = isNewerThan(
                versionName, versionCode,
                BuildConfig.VERSION_NAME, BuildConfig.VERSION_CODE,
            )

        fun toJson(): JSONObject = JSONObject()
            .put("versionName", versionName)
            .put("versionCode", versionCode ?: JSONObject.NULL)
            .put("tag", tag)
            .put("notes", notes)
            .put("apkUrl", apkUrl)
            .put("apkName", apkName)
            .put("apkSize", apkSize)
            .put("prerelease", prerelease)
            .put("isNewer", isNewer)
            .put("currentVersion", BuildConfig.VERSION_NAME)
            .put("currentCode", BuildConfig.VERSION_CODE)
    }

    sealed class CheckResult {
        data class Found(val release: ReleaseInfo) : CheckResult()
        /** No published release carries an APK yet. */
        object NoRelease : CheckResult()
        data class Failed(val messageFa: String) : CheckResult()
    }

    /** Pure version comparison: versionCode decides when both sides know it. */
    fun isNewerThan(
        remoteName: String, remoteCode: Int?,
        localName: String, localCode: Int,
    ): Boolean {
        if (remoteCode != null && remoteCode > 0) return remoteCode > localCode
        return compareVersionNames(remoteName, localName) > 0
    }

    fun compareVersionNames(a: String, b: String): Int {
        fun parts(v: String) = v.trim().removePrefix("v").removePrefix("V")
            .split('.', '-', '_')
            .map { it.takeWhile { c -> c.isDigit() }.toIntOrNull() ?: 0 }
        val pa = parts(a)
        val pb = parts(b)
        for (i in 0 until maxOf(pa.size, pb.size)) {
            val d = (pa.getOrElse(i) { 0 }).compareTo(pb.getOrElse(i) { 0 })
            if (d != 0) return d
        }
        return 0
    }

    private val VC_IN_NAME = Regex("""[-_]vc(\d+)\.apk$""", RegexOption.IGNORE_CASE)
    private val CANONICAL_APK =
        Regex("""kiaraen-v.+-vc\d+\.apk""", RegexOption.IGNORE_CASE)
    private val VC_IN_BODY = Regex("""versionCode\s*[:=]\s*(\d+)""")

    /** Parse the /releases list; newest non-draft release with an APK wins. */
    fun parseReleases(json: String): ReleaseInfo? {
        val arr = runCatching { JSONArray(json) }.getOrNull() ?: return null
        for (i in 0 until arr.length()) {
            val rel = arr.optJSONObject(i) ?: continue
            if (rel.optBoolean("draft")) continue
            val assets = rel.optJSONArray("assets") ?: continue
            var apk: JSONObject? = null
            for (j in 0 until assets.length()) {
                val a = assets.optJSONObject(j) ?: continue
                val name = a.optString("name")
                // Canonical release-signed asset only — never a stray
                // app-release/app-debug apk (signature mismatch on
                // install-over; see class doc).
                if (CANONICAL_APK.matches(name)) { apk = a; break }
            }
            val asset = apk ?: continue
            val tag = rel.optString("tag_name")
            val body = rel.optString("body")
            val apkName = asset.optString("name")
            val versionName = tag.trim().removePrefix("v").removePrefix("V")
                .ifBlank { apkName.removeSuffix(".apk") }
            val versionCode = VC_IN_NAME.find(apkName)?.groupValues?.get(1)?.toIntOrNull()
                ?: VC_IN_BODY.find(body)?.groupValues?.get(1)?.toIntOrNull()
            return ReleaseInfo(
                versionName = versionName,
                versionCode = versionCode,
                tag = tag,
                notes = body.trim(),
                apkUrl = asset.optString("browser_download_url"),
                apkName = apkName,
                apkSize = asset.optLong("size"),
                prerelease = rel.optBoolean("prerelease"),
            )
        }
        return null
    }

    /** Blocking network call — run on IO. */
    fun check(): CheckResult {
        val conn = try {
            (URL(RELEASES_API).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 20_000
                setRequestProperty("Accept", "application/vnd.github+json")
                setRequestProperty("User-Agent", "kiaraen-android/${BuildConfig.VERSION_NAME}")
            }
        } catch (t: Throwable) {
            return CheckResult.Failed("بررسی آپدیت نشد؛ اینترنت را چک کن")
        }
        return try {
            when (val code = conn.responseCode) {
                200 -> {
                    val body = conn.inputStream.bufferedReader().readText()
                    parseReleases(body)?.let { CheckResult.Found(it) }
                        ?: CheckResult.NoRelease
                }
                403, 429 -> CheckResult.Failed(
                    "گیت‌هاب موقتاً درخواست را محدود کرده؛ چند دقیقه دیگر دوباره تلاش کن",
                )
                404 -> CheckResult.NoRelease
                else -> CheckResult.Failed("بررسی آپدیت نشد (خطای $code)؛ دوباره تلاش کن")
            }
        } catch (t: Throwable) {
            CheckResult.Failed("بررسی آپدیت نشد؛ اینترنت را چک کن و دوباره تلاش کن")
        } finally {
            conn.disconnect()
        }
    }

    /** Only our own release assets may be downloaded/installed. */
    fun isAllowedApkUrl(url: String?): Boolean {
        val uri = runCatching { Uri.parse(url) }.getOrNull() ?: return false
        if (uri.scheme != "https") return false
        return uri.host == "github.com" &&
            uri.path.orEmpty().startsWith("/pvwvuow/kiaraen/releases/download/") &&
            uri.path.orEmpty().endsWith(".apk", ignoreCase = true)
    }

    sealed class InstallResult {
        object InstallerOpened : InstallResult()
        /** APK is downloaded; user must allow installs, then tap again. */
        object NeedsInstallPermission : InstallResult()
        data class Failed(val messageFa: String) : InstallResult()
    }

    // filesDir, not cacheDir: Samsung's cleaner / the system can purge
    // cache between download and install, and some OEM installers fail
    // to read a cache-dir APK through FileProvider ("app not
    // installed" with Kiara already killed for the replace).
    private fun updateDir(context: Context): File =
        File(context.filesDir, "updates").apply { mkdirs() }

    /**
     * Update-step journal (files/update-journal.log): one line per step,
     * written BEFORE the risky step, so a crash/kill mid-update still
     * leaves evidence. The page consumes it on next launch and forwards
     * it to /diag (KiaraWebHost Bridge.consumeUpdateJournal) — before
     * this, an update crash left no server-side trace at all.
     */
    fun journal(context: Context, step: String) {
        runCatching {
            File(context.filesDir, "update-journal.log")
                .appendText("${System.currentTimeMillis()} $step\n")
        }
    }

    fun consumeJournal(context: Context): String = runCatching {
        val f = File(context.filesDir, "update-journal.log")
        if (!f.isFile) "" else f.readText().also { f.delete() }
    }.getOrDefault("")

    fun downloadedApk(context: Context, apkName: String): File =
        File(updateDir(context), apkName.substringAfterLast('/'))

    /**
     * Blocking download with progress (0..100, -1 = unknown size).
     * Returns the file, or null on any failure (partial file removed).
     */
    fun download(
        context: Context,
        release: ReleaseInfo,
        onProgress: (Int) -> Unit,
    ): File? {
        if (!isAllowedApkUrl(release.apkUrl)) return null
        val dest = downloadedApk(context, release.apkName)
        // A complete earlier download of the same release is reused.
        if (dest.isFile && release.apkSize > 0 && dest.length() == release.apkSize) {
            onProgress(100)
            return dest
        }
        val tmp = File(dest.parentFile, dest.name + ".part")
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(release.apkUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 20_000
                readTimeout = 60_000
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", "kiaraen-android/${BuildConfig.VERSION_NAME}")
            }
            if (conn.responseCode !in 200..299) return null
            val total = conn.contentLengthLong.takeIf { it > 0 } ?: release.apkSize
            var done = 0L
            var lastPct = -2
            conn.inputStream.use { input ->
                tmp.outputStream().use { out ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        done += n
                        val pct = if (total > 0) ((done * 100) / total).toInt() else -1
                        if (pct != lastPct) {
                            lastPct = pct
                            onProgress(pct.coerceIn(-1, 100))
                        }
                    }
                }
            }
            if (done <= 0 || (release.apkSize > 0 && done != release.apkSize)) {
                tmp.delete()
                return null
            }
            // APK is a zip: refuse anything that is not (error page etc.).
            val magic = tmp.inputStream().use { it.readNBytesCompat(2) }
            if (magic.size < 2 || magic[0] != 'P'.code.toByte() || magic[1] != 'K'.code.toByte()) {
                tmp.delete()
                return null
            }
            if (dest.exists()) dest.delete()
            if (!tmp.renameTo(dest)) {
                tmp.copyTo(dest, overwrite = true)
                tmp.delete()
            }
            onProgress(100)
            dest
        } catch (t: Throwable) {
            runCatching { tmp.delete() }
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun java.io.InputStream.readNBytesCompat(n: Int): ByteArray {
        val buf = ByteArray(n)
        var off = 0
        while (off < n) {
            val r = read(buf, off, n - off)
            if (r < 0) break
            off += r
        }
        return buf.copyOf(off)
    }

    fun canInstall(context: Context): Boolean =
        Build.VERSION.SDK_INT < 26 || context.packageManager.canRequestPackageInstalls()

    /** Opens the system "allow installs from kiara" screen. */
    fun openInstallPermissionSettings(context: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        runCatching {
            context.startActivity(
                Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${context.packageName}"),
                ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
        }
    }

    /**
     * Preflight the downloaded APK against the installed app: same
     * package, newer versionCode, SAME signing certificate. Without
     * this, a signature mismatch reaches the system installer, which
     * kills Kiara, shows "stopped / app not installed" and leaves the
     * old version in place with no explanation.
     * Returns a Persian failure message, or null when installable.
     */
    fun preflight(context: Context, apk: File): String? {
        // NEVER throw: this runs right before handing to the installer,
        // and an uncaught Error here crashed the app on tap (v0.10.5:
        // longVersionCode/signingInfo are API 28+, minSdk is 26, and
        // the calls sat outside any try — NoSuchMethodError on
        // Android 8.x phones like an un-updated Galaxy S9+).
        return runCatching { preflightInner(context, apk) }.getOrNull()
    }

    private fun preflightInner(context: Context, apk: File): String? {
        val pm = context.packageManager
        val certFlag = if (Build.VERSION.SDK_INT >= 28) {
            PackageManager.GET_SIGNING_CERTIFICATES
        } else {
            @Suppress("DEPRECATION") PackageManager.GET_SIGNATURES
        }
        val archive = runCatching {
            pm.getPackageArchiveInfo(apk.absolutePath, certFlag)
        }.getOrNull() ?: return "فایل آپدیت خوانا نیست؛ دوباره دانلود کن"
        if (archive.packageName != context.packageName) {
            return "فایل آپدیت برای این برنامه نیست؛ نصب نشد"
        }
        @Suppress("DEPRECATION")
        val archiveCode = if (Build.VERSION.SDK_INT >= 28) {
            archive.longVersionCode
        } else {
            archive.versionCode.toLong()
        }
        if (archiveCode <= BuildConfig.VERSION_CODE) {
            return "این فایل از نسخهٔ فعلی جدیدتر نیست؛ نصب نشد"
        }
        val installed = runCatching {
            pm.getPackageInfo(context.packageName, certFlag)
        }.getOrNull() ?: return null // cannot verify; let installer decide
        fun certs(info: android.content.pm.PackageInfo): Set<String> {
            val signers = if (Build.VERSION.SDK_INT >= 28) {
                info.signingInfo?.apkContentsSigners?.toList()
            } else {
                @Suppress("DEPRECATION") info.signatures?.toList()
            }
            return signers
                ?.map { it.toByteArray().joinToString("") { b -> "%02x".format(b) } }
                ?.toSet() ?: emptySet()
        }
        val a = certs(archive); val b = certs(installed)
        if (a.isNotEmpty() && b.isNotEmpty() && a.intersect(b).isEmpty()) {
            return "امضای نسخهٔ جدید با نسخهٔ نصب‌شده یکی نیست و اندروید " +
                "نصب روی آن را قبول نمی‌کند. یک بار برنامه را حذف و " +
                "نسخهٔ جدید را دستی نصب کن؛ پیشرفتت در ربات/حساب " +
                "می‌ماند و بعد از ورود دوباره همگام می‌شود. " +
                "آپدیت‌های بعدی از داخل برنامه نصب می‌شوند."
        }
        return null
    }

    /** Hands the downloaded APK to the Android package installer. */
    fun install(context: Context, apk: File): InstallResult {
        journal(context, "install.start")
        if (!apk.isFile || apk.length() <= 0) {
            journal(context, "install.no-file")
            return InstallResult.Failed("فایل آپدیت پیدا نشد؛ دوباره دانلود کن")
        }
        preflight(context, apk)?.let {
            journal(context, "install.preflight-fail")
            return InstallResult.Failed(it)
        }
        journal(context, "install.preflight-ok")
        if (!canInstall(context)) {
            journal(context, "install.permission")
            openInstallPermissionSettings(context)
            return InstallResult.NeedsInstallPermission
        }
        return try {
            val uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                apk,
            )
            journal(context, "install.open")
            context.startActivity(
                Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    // ClipData carries the grant to OEM installers that
                    // ignore the data-URI grant (Samsung): without it
                    // they cannot read the APK and the install dies
                    // after Kiara is already killed for the replace.
                    clipData = ClipData.newUri(context.contentResolver, "kiara-update", uri)
                    addFlags(
                        Intent.FLAG_GRANT_READ_URI_PERMISSION or
                            Intent.FLAG_ACTIVITY_NEW_TASK,
                    )
                },
            )
            journal(context, "install.opened")
            InstallResult.InstallerOpened
        } catch (t: Throwable) {
            journal(context, "install.fail:${t.javaClass.simpleName}")
            InstallResult.Failed("نصب‌کنندهٔ اندروید باز نشد؛ دوباره تلاش کن")
        }
    }
}
