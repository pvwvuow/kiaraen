package com.kiaraen.app

import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import com.kiaraen.app.core.AppContainer
import com.kiaraen.app.ui.AppRoot
import com.kiaraen.app.ui.theme.KiaraTheme
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.kiaraen.app.web.KiaraWebHost
import io.github.jan.supabase.gotrue.handleDeeplinks

class MainActivity : ComponentActivity() {

    val container: AppContainer by lazy { (application as KiaraApplication).container }

    /** Non-null when the approved design (web/kiara-app.html) is the UI. */
    private var web: KiaraWebHost? = null

    /**
     * The auth deeplink already dispatched by this activity instance chain.
     * A recreate (config change, renderer death) re-delivers the original
     * intent; without this mark the one-time OAuth code would be exchanged
     * a second time and the page would toast "link expired" over a session
     * that actually signed in. Restored from saved state in onCreate.
     */
    private var handledAuthUri: String? = null

    /**
     * The duel deep link (kiaraen://duel?level=…) already routed by this
     * activity instance chain. A recreate re-delivers the original intent;
     * without this mark rotation would yank the user back to the duel
     * lobby. A fresh tap (onNewIntent) always routes, even for the same
     * link. Restored from saved state in onCreate.
     */
    private var handledDuelUri: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        val useWeb = KiaraWebHost.isAvailable(this)
        // targetSdk 35 → Android 15 is ALWAYS edge-to-edge. Opt in explicitly on
        // every version. The design is cream (light) by default, but the dark
        // theme toggle (v0.6.0) persists — restore the matching chrome at once.
        val dark = useWeb && runCatching {
            kotlinx.coroutines.runBlocking {
                com.kiaraen.app.data.local.AppPrefs(applicationContext).isWebDark()
            }
        }.getOrDefault(false)
        if (useWeb) {
            if (dark) {
                enableEdgeToEdge(
                    statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
                    navigationBarStyle = SystemBarStyle.dark(KiaraWebHost.DARK_BG),
                )
            } else {
                enableEdgeToEdge(
                    statusBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                    navigationBarStyle = SystemBarStyle.light(KiaraWebHost.BG, KiaraWebHost.BG),
                )
            }
        } else {
            // Native fallback follows the system theme (KiaraTheme): dark
            // phones need light status/nav icons on the dark paper.
            val night = resources.configuration.uiMode and
                android.content.res.Configuration.UI_MODE_NIGHT_MASK ==
                android.content.res.Configuration.UI_MODE_NIGHT_YES
            if (night) {
                enableEdgeToEdge(
                    statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
                    navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
                )
            } else {
                enableEdgeToEdge(
                    statusBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                    navigationBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                )
            }
        }
        super.onCreate(savedInstanceState)
        hideStatusBar()
        // The theme window background is the splash picture (yellow +
        // Kiara) for the launch window; once created, swap it to the
        // page colour so it never peeks out behind the running UI
        // (keyboard resize, overscroll, transitions).
        window.setBackgroundDrawable(
            android.graphics.drawable.ColorDrawable(
                if (dark) KiaraWebHost.DARK_BG else KiaraWebHost.BG,
            ),
        )
        handledAuthUri = savedInstanceState?.getString(KEY_HANDLED_AUTH)
        handledDuelUri = savedInstanceState?.getString(KEY_HANDLED_DUEL)
        // Warm speech for both UIs: the native fallback's first «بلندگو»
        // tap used to land on a cold engine and say nothing.
        com.kiaraen.app.core.TtsPlayer.warmUp(applicationContext)

        if (useWeb) {
            val host = KiaraWebHost(this)
            if (host.attach(savedInstanceState, dark)) {
                // the design is a portrait phone screen
                requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                web = host
                handleDeepLinkIntent(intent, redelivered = savedInstanceState != null)
                return
            }
        }
        handleDeepLinkIntent(intent, redelivered = savedInstanceState != null)

        setContent {
            // Persian-first UI → right-to-left everywhere
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                KiaraTheme {
                    // One inset boundary for the whole app: status bar, nav bar,
                    // display cutout AND the keyboard. Consumed here, so inner
                    // Scaffold/NavigationBar don't pad twice.
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(MaterialTheme.colorScheme.background)
                            .safeDrawingPadding(),
                    ) {
                        AppRoot(container)
                    }
                }
            }
        }
    }

    /**
     * Fullscreen (Mohammad 2026-12-29): the phone status bar (antenna,
     * Wi-Fi, SIM) stays hidden; a swipe down from the top edge reveals
     * it transiently over the app, then it hides itself again.
     * Transient bars overlay, so the page layout never jumps.
     */
    private fun hideStatusBar() {
        WindowInsetsControllerCompat(window, window.decorView).apply {
            systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.statusBars())
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        // Returning from the browser (OAuth) or a system dialog can
        // leave the bar shown; re-hide whenever we regain focus.
        if (hasFocus) hideStatusBar()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLinkIntent(intent, redelivered = false)
    }

    /** Routes kiaraen://auth… and kiaraen://duel…; anything else ignored. */
    private fun handleDeepLinkIntent(intent: Intent?, redelivered: Boolean) {
        val uri: Uri = intent?.data ?: return
        if (uri.scheme != "kiaraen") return
        when (uri.host) {
            "auth" -> handleAuthIntent(intent)
            "duel" -> handleDuelIntent(uri, redelivered)
        }
    }

    /**
     * Duel deep link (kiaraen://duel?level=B2): open the duel lobby with
     * the level preselected. Only the exact host with no path routes, and
     * the level is whitelisted here (A2/B1/B2/C1, case-insensitive) — a
     * missing or unknown level still opens the lobby, on its default
     * level, and nothing unvalidated ever reaches the page. With no web
     * host (native fallback has no duel screen) the app just opens.
     */
    private fun handleDuelIntent(uri: Uri, redelivered: Boolean) {
        val path = uri.path.orEmpty().trimEnd('/')
        if (path.isNotEmpty()) return
        if (redelivered && uri.toString() == handledDuelUri) return
        handledDuelUri = uri.toString()
        val level = uri.getQueryParameter("level")?.trim()?.uppercase()
            ?.takeIf { it in DUEL_LEVELS } ?: ""
        web?.handleDuelDeepLink(level)
    }

    /**
     * Auth deeplinks (kiaraen://auth…):
     *  - /callback → the web UI's own PKCE flow (window.KiaraAuth)
     *  - bare host → native supabase-kt OAuth (fallback Compose UI)
     * Anything else is ignored; only one-time codes arrive here.
     */
    private fun handleAuthIntent(intent: Intent?) {
        val uri: Uri = intent?.data ?: return
        if (uri.scheme != "kiaraen" || uri.host != "auth") return
        if (uri.toString() == handledAuthUri) return
        handledAuthUri = uri.toString()
        val host = web
        val path = uri.path.orEmpty().trimEnd('/')
        if (path == "/callback") {
            // The web PKCE code belongs to the page alone. With no web host
            // (WebView unavailable) it must NOT fall through to the native
            // client, which would consume the one-time code against the
            // wrong verifier.
            host?.handleAuthCallback(uri)
        } else if (path.isEmpty() &&
            com.kiaraen.app.data.remote.SupabaseProvider.isConfigured
        ) {
            runCatching {
                com.kiaraen.app.data.remote.SupabaseProvider.client
                    .handleDeeplinks(intent)
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString(KEY_HANDLED_AUTH, handledAuthUri)
        outState.putString(KEY_HANDLED_DUEL, handledDuelUri)
        web?.saveState(outState)
    }

    private companion object {
        const val KEY_HANDLED_AUTH = "kiara.handledAuth"
        const val KEY_HANDLED_DUEL = "kiara.handledDuel"
        val DUEL_LEVELS = setOf("A2", "B1", "B2", "C1")
    }
}
