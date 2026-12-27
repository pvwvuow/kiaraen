package com.kiaraen.app

import androidx.test.ext.junit.runners.AndroidJUnit4
import com.kiaraen.app.core.AppUpdater
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File

/** In-app update: release parsing + version comparison (no network). */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [34], application = KiaraApplication::class)
class AppUpdaterTest {

    private fun release(
        tag: String,
        draft: Boolean = false,
        prerelease: Boolean = true,
        body: String = "یادداشت نسخه",
        assets: String = """[{"name":"kiaraen-$tag-vc15.apk","size":31843620,
            "browser_download_url":"https://github.com/pvwvuow/kiaraen/releases/download/$tag/kiaraen-$tag-vc15.apk"}]""",
    ) = """{"tag_name":"$tag","draft":$draft,"prerelease":$prerelease,
        "body":"$body","assets":$assets}"""

    @Test
    fun `newest prerelease with apk wins, drafts and apk-less skipped`() {
        val json = "[" +
            release("v9.9.9", draft = true) + "," +
            release("v9.9.8", assets = "[]") + "," +
            release("v0.10.1") + "," +
            release("v0.10.0") + "]"
        val info = AppUpdater.parseReleases(json)!!
        assertEquals("0.10.1", info.versionName)
        assertEquals(15, info.versionCode)
        assertEquals("kiaraen-v0.10.1-vc15.apk", info.apkName)
        assertTrue(info.prerelease)
    }

    @Test
    fun `versionCode read from canonical asset name`() {
        val json = "[" + release(
            "v0.11.0",
            body = "تغییرات\\nversionCode: 16",
            assets = """[{"name":"kiaraen-v0.11.0-vc16.apk","size":10,
                "browser_download_url":"https://github.com/pvwvuow/kiaraen/releases/download/v0.11.0/kiaraen-v0.11.0-vc16.apk"}]""",
        ) + "]"
        assertEquals(16, AppUpdater.parseReleases(json)!!.versionCode)
    }

    @Test
    fun `canonical kiaraen apk preferred over stray apk`() {
        val json = "[" + release(
            "v0.10.1",
            assets = """[
              {"name":"app-release.apk","size":10,
               "browser_download_url":"https://github.com/pvwvuow/kiaraen/releases/download/v0.10.1/app-release.apk"},
              {"name":"kiaraen-v0.10.1-vc15.apk","size":20,
               "browser_download_url":"https://github.com/pvwvuow/kiaraen/releases/download/v0.10.1/kiaraen-v0.10.1-vc15.apk"}]""",
        ) + "]"
        assertEquals("kiaraen-v0.10.1-vc15.apk", AppUpdater.parseReleases(json)!!.apkName)
    }

    @Test
    fun `no usable release parses to null`() {
        assertNull(AppUpdater.parseReleases("[]"))
        assertNull(AppUpdater.parseReleases("not json"))
        assertNull(AppUpdater.parseReleases("[" + release("v1", draft = true) + "]"))
    }

    @Test
    fun `versionCode decides, name is the fallback`() {
        // 0.10.0 (vc14) installed -> 0.10.1 (vc15) is an update
        assertTrue(AppUpdater.isNewerThan("0.10.1", 15, "0.10.0", 14))
        assertFalse(AppUpdater.isNewerThan("0.10.1", 15, "0.10.1", 15))
        assertFalse(AppUpdater.isNewerThan("0.10.0", 14, "0.10.1", 15))
        // same name, higher code still updates; lower code never does
        assertTrue(AppUpdater.isNewerThan("0.10.1", 16, "0.10.1", 15))
        assertFalse(AppUpdater.isNewerThan("9.9.9", 3, "0.10.1", 15))
        // no code anywhere: semver-ish name comparison
        assertTrue(AppUpdater.isNewerThan("0.11.0", null, "0.10.9", 99))
        assertFalse(AppUpdater.isNewerThan("0.10.1", null, "0.10.1", 15))
        assertTrue(AppUpdater.compareVersionNames("v1.0.0", "0.99.9") > 0)
    }

    @Test
    fun `only own github release apk urls are allowed`() {
        assertTrue(
            AppUpdater.isAllowedApkUrl(
                "https://github.com/pvwvuow/kiaraen/releases/download/v0.10.1/kiaraen-v0.10.1-vc15.apk",
            ),
        )
        assertFalse(AppUpdater.isAllowedApkUrl("https://evil.example/kiaraen.apk"))
        assertFalse(
            AppUpdater.isAllowedApkUrl(
                "https://github.com/other/kiaraen/releases/download/v1/x.apk",
            ),
        )
        assertFalse(
            AppUpdater.isAllowedApkUrl(
                "http://github.com/pvwvuow/kiaraen/releases/download/v1/x.apk",
            ),
        )
        assertFalse(AppUpdater.isAllowedApkUrl(null))
    }

    @Test
    @Config(sdk = [27])
    fun `preflight never throws on API 27 (v0_10_5 update crash)`() {
        // v0.10.5 preflight called longVersionCode/signingInfo (API 28+)
        // outside any try: NoSuchMethodError crashed the app on tap on
        // Android 8.x. A missing/garbage APK must answer, not throw.
        val ctx = RuntimeEnvironment.getApplication()
        val garbage = File(ctx.cacheDir, "garbage.apk").apply { writeText("not an apk") }
        val msg = AppUpdater.preflight(ctx, garbage)
        assertTrue(msg == null || msg.isNotBlank())
        val missing = AppUpdater.install(ctx, File(ctx.cacheDir, "nope.apk"))
        assertTrue(missing is AppUpdater.InstallResult.Failed)
    }

    @Test
    fun `update journal survives and is consumed once`() {
        val ctx = RuntimeEnvironment.getApplication()
        AppUpdater.consumeJournal(ctx)
        AppUpdater.journal(ctx, "download.start")
        AppUpdater.journal(ctx, "install.open")
        val out = AppUpdater.consumeJournal(ctx)
        assertTrue(out.contains("download.start"))
        assertTrue(out.contains("install.open"))
        assertEquals("", AppUpdater.consumeJournal(ctx))
    }

    @Test
    fun `release with only stray app-release apk is skipped`() {
        // v0.10.2 shipped exactly this and Android refused install-over
        // a debug-signed install; the updater must never offer it.
        val json = "[" + release(
            "v0.10.2",
            assets = """[{"name":"app-release.apk","size":10,
               "browser_download_url":"https://github.com/pvwvuow/kiaraen/releases/download/v0.10.2/app-release.apk"}]""",
        ) + "]"
        assertNull(AppUpdater.parseReleases(json))
    }
}
