package com.kiaraen.app

import android.content.Intent
import android.content.pm.ActivityInfo
import android.net.Uri
import android.graphics.Color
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
import com.kiaraen.app.web.KiaraWebHost
import io.github.jan.supabase.gotrue.handleDeeplinks

class MainActivity : ComponentActivity() {

    val container: AppContainer by lazy { (application as KiaraApplication).container }

    /** Non-null when the approved design (web/kiara-app.html) is the UI. */
    private var web: KiaraWebHost? = null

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
            enableEdgeToEdge(
                statusBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
            )
        }
        super.onCreate(savedInstanceState)

        if (useWeb) {
            val host = KiaraWebHost(this)
            if (host.attach(savedInstanceState)) {
                // the design is a portrait phone screen
                requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                web = host
                handleAuthIntent(intent)
                return
            }
        }
        handleAuthIntent(intent)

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

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleAuthIntent(intent)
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
        val host = web
        if (uri.path == "/callback" && host != null) {
            host.handleAuthCallback(uri)
        } else if (com.kiaraen.app.data.remote.SupabaseProvider.isConfigured) {
            runCatching {
                com.kiaraen.app.data.remote.SupabaseProvider.client
                    .handleDeeplinks(intent)
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web?.saveState(outState)
    }
}
