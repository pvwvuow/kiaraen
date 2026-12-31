package com.kiaraen.app.web

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ImageView
import android.widget.ProgressBar
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewFeature
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.lifecycleScope
import com.kiaraen.app.BuildConfig
import com.kiaraen.app.R
import com.kiaraen.app.core.Ads
import com.kiaraen.app.core.AppUpdater
import com.kiaraen.app.core.ReminderScheduler
import com.kiaraen.app.core.TtsPlayer
import com.kiaraen.app.data.local.AppPrefs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.time.DayOfWeek

/**
 * The approved kiara design, pixel for pixel: the prototype page (built from
 * web/kiara-app.html by the `prepareKiaraWeb` Gradle task) runs full screen in
 * a WebView. Everything the page cannot do itself comes from [Bridge]:
 * English speech, real reminder notifications, share / rate, haptics and a
 * file backup of the learner's saved state. Android back walks the page's own
 * screens first and only then closes the app.
 */
class KiaraWebHost(private val activity: ComponentActivity) {

    companion object {
        const val ENTRY = "web/index.html"
        private const val URL = "file:///android_asset/$ENTRY"
        private const val BACKUP = "kiara-web-state.json"
        private const val KEY_PENDING_AUTH = "kiara.pendingAuth"
        private const val KEY_PENDING_DUEL = "kiara.pendingDuel"
        // The learner state is ~1 MB even fully progressed; anything far
        // beyond that is a page bug, not a backup worth filling disk with.
        private const val MAX_BACKUP_CHARS = 16 * 1024 * 1024
        val BG: Int = Color.parseColor("#F7F6F3")

        /** Warm-charcoal page background of the dark theme (kiara-dark.css). */
        val DARK_BG: Int = Color.parseColor("#161411")

        /** True when the build packed the web UI (and we are not in a JVM unit test). */
        fun isAvailable(context: Context): Boolean {
            if (Build.FINGERPRINT == "robolectric") return false
            return runCatching { context.assets.open(ENTRY).close(); true }.getOrDefault(false)
        }
    }

    private var webView: WebView? = null
    private var splash: View? = null
    private var pageReady = false
    private var pendingAuthCallback: String? = null
    // Duel deep link owed to the page: a whitelisted level ("B2") or ""
    // for the lobby's default level; null = no link pending.
    private var pendingDuelLevel: String? = null
    private var insetTopCss = 0f
    private var darkTheme = false
    private var authReloadTried = false
    private var duelReloadTried = false
    // Bridge calls arrive on binder threads and can overlap: file backup
    // writes share one tmp file, and reminder updates must land in tap
    // order (an out-of-order off could cancel a just-enabled reminder).
    private val backupLock = Any()
    private val reminderMutex = Mutex()
    private val permissionCallbacks = mutableListOf<(Boolean) -> Unit>()
    // Pending <input type=file> callback from the page (profile photo).
    // Without a WebChromeClient.onShowFileChooser the WebView silently
    // ignores the tap — Mohammad: «دکمه upload رو میزنم چیزی کار نمیکنه».
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private val photoPickerLauncher =
        activity.registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
            val cb = fileChooserCallback
            fileChooserCallback = null
            // null uri = user cancelled: must still answer, or the input
            // stays dead for every later tap
            cb?.onReceiveValue(uri?.let { arrayOf(it) })
        }
    private val prefs by lazy { AppPrefs(activity.applicationContext) }

    // must be registered while the activity is being created
    private val permissionLauncher =
        activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            // Every waiter gets the answer: a reminder toggle and a test
            // tap can both be waiting on the same dialog.
            val callbacks = permissionCallbacks.toList()
            permissionCallbacks.clear()
            callbacks.forEach { runCatching { it(granted) } }
        }

    /** Builds the screen. Returns false (→ native UI) if this phone has no usable WebView. */
    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    fun attach(savedState: Bundle?, dark: Boolean): Boolean {
        // An auth code queued before a recreate (renderer death, config
        // change) is still owed to the page; MainActivity will not
        // re-deliver the intent, so restore it from saved state here.
        pendingAuthCallback = savedState?.getString(KEY_PENDING_AUTH)
        pendingDuelLevel = savedState?.getString(KEY_PENDING_DUEL)
        val wv = try {
            WebView(activity)
        } catch (t: Throwable) {
            return false // WebView missing or updating right now
        }
        webView = wv
        // In-app theme toggle is the only authority (Mohammad 2026-12-31):
        // never let Android algorithmic darkening invert the light theme
        // on a phone whose system dark mode is on. The page declares
        // color-scheme light/dark itself (kiara-shell.css).
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(wv.settings, false)
        }
        wv.setBackgroundColor(BG)
        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            textZoom = 100 // the design is drawn to scale; system font size must not break it
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            allowContentAccess = true // photo picker returns content:// uris the page must read
            allowFileAccess = false // android_asset pages still load
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = false
        }
        wv.overScrollMode = View.OVER_SCROLL_NEVER
        wv.isVerticalScrollBarEnabled = false
        wv.isHorizontalScrollBarEnabled = false
        wv.isLongClickable = false
        wv.setOnLongClickListener { true }
        wv.addJavascriptInterface(Bridge(), "KiaraNative")
        wv.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams,
            ): Boolean {
                fileChooserCallback?.onReceiveValue(null) // supersede a stale request
                fileChooserCallback = callback
                return try {
                    photoPickerLauncher.launch("image/*")
                    true
                } catch (t: Throwable) {
                    fileChooserCallback = null
                    callback.onReceiveValue(null)
                    false
                }
            }
        }
        wv.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                // Only the bundled app may load inside the WebView (the JS
                // bridge is injected into every frame, so no other origin
                // may ever render here). The path is pinned to the web/
                // asset folder with no ".." segment: a crafted
                // file:///android_asset/../ link must not walk out of the
                // assets into private app files.
                val path = url.path.orEmpty()
                if (url.scheme == "file" &&
                    path.startsWith("/android_asset/web/") &&
                    ".." !in path.split('/')
                ) return false
                // External subframes are blocked silently; only a main-frame
                // navigation is handed to the system browser/app.
                if (!request.isForMainFrame) return true
                openExternal(url)
                return true
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                // A reload/recreate starts a fresh page: until it finishes,
                // auth callbacks queue instead of evaluating into a dying
                // page where window.KiaraAuth no longer exists (the code
                // was silently lost there).
                pageReady = false
            }

            override fun onPageFinished(view: WebView, url: String?) {
                if (url?.startsWith("file:///android_asset/") != true) return
                pageReady = true
                // ONE splash until the page itself is ready (KL+KIARA
                // painted), not merely loaded: hiding on load showed
                // login/home/sync repaints as 3-4 loading states.
                var tries = 0
                fun pollReady() {
                    view.evaluateJavascript(
                        "(window.KL&&window.KIARA&&document.querySelector('.scr.on'))?1:0"
                    ) { r ->
                        if (r == "1" || ++tries > 30) hideSplash()
                        else view.postDelayed({ pollReady() }, 100)
                    }
                }
                pollReady()
                pushInsets()
                pendingAuthCallback?.let { deliverAuthCallback(it) }
                pendingDuelLevel?.let { deliverDuelDeepLink(it) }
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                // the page renderer was killed (low memory on weak phones): start over, don't crash
                pageReady = false
                (view.parent as? ViewGroup)?.removeView(view)
                runCatching { view.destroy() }
                webView = null
                activity.recreate()
                return true
            }
        }

        // Full-screen page frame; the Adivery banner overlays one of the
        // five in-page slots Mohammad chose (no bottom bar — removed
        // 2026-12-30 at his order).
        val root = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(BG)
        }
        val pageFrame = FrameLayout(activity)
        root.addView(
            pageFrame,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f),
        )
        Ads.prepareInterstitial(activity)
        pageFrame.addView(
            wv,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
        )
        // Loading splash over the WebView until the page is ready: cold
        // start used to show a blank cream screen while the page parsed.
        // Same picture as the system splash + CSS splash (yellow + Kiara
        // head, NO white disc — Mohammad 2026-12-29), so the three hand
        // over without a flash or a size jump. Failsafe
        // removal in case onPageFinished never arrives.
        val density = activity.resources.displayMetrics.density
        fun dp(v: Int) = (v * density).toInt()
        val splashView = FrameLayout(activity).apply {
            setBackgroundColor(Color.parseColor("#FECE01"))
            isClickable = true // swallow taps meant for the not-yet-ready page
            addView(
                ImageView(activity).apply {
                    setImageResource(R.drawable.khead)
                    contentDescription = null
                    // One gentle settle-in, once (Mohammad 2026-12-30:
                    // the avatar seemed to move back and forth several
                    // times across the splash handovers). A single
                    // 500ms ease from 97% — no loop, no bounce — then
                    // perfectly still until the fade-out.
                    scaleX = 0.97f
                    scaleY = 0.97f
                    animate().scaleX(1f).scaleY(1f).setDuration(500)
                        .setInterpolator(android.view.animation.DecelerateInterpolator())
                        .start()
                },
                FrameLayout.LayoutParams(dp(205), dp(205), Gravity.CENTER),
            )
        }
        splash = splashView
        // Banner overlay above the page, below the splash. When the ad
        // loads, the page expands its slots and reports the visible one.
        pageFrame.addView(
            Ads.bannerOverlay(activity) {
                webView?.evaluateJavascript(
                    "window.KiaraAdLoaded && KiaraAdLoaded()", null,
                )
            },
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )
        pageFrame.addView(
            splashView,
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
        )
        splashView.postDelayed({ hideSplash() }, 8000)
        // Native pronunciation that failed everywhere retries in the page
        // (WebView audio stack) instead of staying silent.
        TtsPlayer.onSpeechFailed = { text ->
            activity.runOnUiThread {
                if (!activity.isDestroyed) {
                    webView?.evaluateJavascript(
                        "window.KL && KL.sayFailed && KL.sayFailed(" +
                            org.json.JSONObject.quote(text) + ")",
                        null,
                    )
                }
            }
        }
        // Pronunciation proof for diag: route only, no spoken text.
        TtsPlayer.onSpeechOk = { route ->
            activity.runOnUiThread {
                if (!activity.isDestroyed) {
                    webView?.evaluateJavascript(
                        "window.KL && KL.sayOk && KL.sayOk(" +
                            org.json.JSONObject.quote(route) + ")",
                        null,
                    )
                }
            }
        }
        // Theme was already read once by MainActivity for the chrome;
        // reading DataStore again here blocked the main thread a second
        // time on every cold start.
        darkTheme = dark
        if (darkTheme) {
            wv.setBackgroundColor(DARK_BG)
            root.setBackgroundColor(DARK_BG)
        }
        // Draw under the status bar (the design has its own status row there),
        // keep clear of the navigation bar and side cutouts.
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val side = insets.getInsets(
                WindowInsetsCompat.Type.navigationBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            val top = insets.getInsets(
                WindowInsetsCompat.Type.statusBars() or WindowInsetsCompat.Type.displayCutout(),
            ).top
            v.setPadding(side.left, 0, side.right, side.bottom)
            insetTopCss = top / v.resources.displayMetrics.density
            pushInsets()
            WindowInsetsCompat.CONSUMED
        }
        activity.setContentView(root)

        val restored = savedState != null && wv.restoreState(savedState) != null
        if (!restored) wv.loadUrl(URL)

        activity.onBackPressedDispatcher.addCallback(
            activity,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    val view = webView
                    if (view == null || !pageReady) {
                        activity.finish()
                        return
                    }
                    view.evaluateJavascript("(window.kiaraBack && window.kiaraBack()) ? 1 : 0") { r ->
                        if (r != "1") activity.finish()
                    }
                }
            },
        )
        activity.lifecycle.addObserver(
            object : DefaultLifecycleObserver {
                override fun onResume(owner: LifecycleOwner) {
                    webView?.onResume()
                    if (pageReady) webView?.evaluateJavascript("window.KL && KL.onResume && KL.onResume()", null)
                }

                override fun onPause(owner: LifecycleOwner) {
                    webView?.onPause()
                }

                override fun onDestroy(owner: LifecycleOwner) {
                    pageReady = false
                    splash = null
                    TtsPlayer.onSpeechFailed = null
                    permissionCallbacks.clear()
                    fileChooserCallback?.onReceiveValue(null)
                    fileChooserCallback = null
                    val view = webView
                    webView = null
                    runCatching {
                        view?.stopLoading()
                        view?.removeJavascriptInterface("KiaraNative")
                        (view?.parent as? ViewGroup)?.removeView(view)
                        view?.destroy()
                    }
                }
            },
        )
        return true
    }

    private fun hideSplash() {
        val view = splash ?: return
        splash = null
        view.animate().alpha(0f).setDuration(300).withEndAction {
            (view.parent as? ViewGroup)?.removeView(view)
        }.start()
    }

    /**
     * Google OAuth return (kiaraen://auth/callback?code=…). The page owns
     * the PKCE verifier, so the URL is handed to window.KiaraAuth; queued
     * until the page exists on a cold start straight from the browser.
     */
    fun handleAuthCallback(uri: Uri) {
        authReloadTried = false
        val url = uri.toString()
        if (!pageReady) {
            pendingAuthCallback = url
            return
        }
        deliverAuthCallback(url)
    }

    private fun deliverAuthCallback(url: String) {
        // Keep the code queued until the page confirms it took it: the
        // current page may be privacy.html (no KiaraAuth) or mid-reload,
        // where a fire-and-forget evaluate would drop a one-time code.
        pendingAuthCallback = url
        val view = webView ?: return
        val quoted = org.json.JSONObject.quote(url)
        view.evaluateJavascript(
            "(function(){try{if(window.KiaraAuth){" +
                "KiaraAuth.handleCallback($quoted);return 1}}catch(e){}return 0})()",
        ) { result ->
            if (result == "1") {
                if (pendingAuthCallback == url) pendingAuthCallback = null
                authReloadTried = false
            } else if (!authReloadTried) {
                // Wrong page (e.g. privacy): go back to the app entry once;
                // onPageFinished re-delivers the still-queued code there.
                authReloadTried = true
                webView?.loadUrl(URL)
            }
        }
    }

    /**
     * Duel deep link (kiaraen://duel?level=…, level already whitelisted
     * by MainActivity; "" = default level). Queued until the page exists
     * on a cold start, exactly like the auth callback.
     */
    fun handleDuelDeepLink(level: String) {
        duelReloadTried = false
        if (!pageReady) {
            pendingDuelLevel = level
            return
        }
        deliverDuelDeepLink(level)
    }

    private fun deliverDuelDeepLink(level: String) {
        // Keep the route queued until the page confirms it took it: the
        // current page may be privacy.html (no KiaraDuel) or mid-reload.
        pendingDuelLevel = level
        val view = webView ?: return
        val quoted = org.json.JSONObject.quote(level)
        view.evaluateJavascript(
            "(function(){try{if(window.KiaraDuel&&KiaraDuel.open){" +
                "KiaraDuel.open($quoted);return 1}}catch(e){}return 0})()",
        ) { result ->
            if (result == "1") {
                if (pendingDuelLevel == level) pendingDuelLevel = null
                duelReloadTried = false
            } else if (!duelReloadTried) {
                // Wrong page (e.g. privacy): go back to the app entry once;
                // onPageFinished re-delivers the still-queued route there.
                duelReloadTried = true
                webView?.loadUrl(URL)
            }
        }
    }

    fun saveState(out: Bundle) {
        webView?.saveState(out)
        pendingAuthCallback?.let { out.putString(KEY_PENDING_AUTH, it) }
        pendingDuelLevel?.let { out.putString(KEY_PENDING_DUEL, it) }
    }

    private fun pushInsets() {
        if (!pageReady) return
        webView?.evaluateJavascript("window.kiaraSetInsetTop && kiaraSetInsetTop($insetTopCss)", null)
    }

    /**
     * Switch the Android chrome to match the page's dark class: light status
     * icons on the dark surface, matching nav-bar color, and the persisted
     * flag so the next cold start paints the right chrome immediately.
     */
    fun applyTheme(dark: Boolean) {
        darkTheme = dark
        val bg = if (dark) DARK_BG else BG
        webView?.setBackgroundColor(bg)
        (webView?.parent as? View)?.setBackgroundColor(bg)
        activity.enableEdgeToEdge(
            statusBarStyle = if (dark) SystemBarStyle.dark(Color.TRANSPARENT)
            else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
            navigationBarStyle = if (dark) SystemBarStyle.dark(bg) else SystemBarStyle.light(bg, bg),
        )
        // Fullscreen stays: status bar hidden, swipe from top reveals it.
        WindowInsetsControllerCompat(activity.window, activity.window.decorView).apply {
            systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.statusBars())
        }
        activity.lifecycleScope.launch { runCatching { prefs.setWebDark(dark) } }
    }

    private fun openExternal(uri: Uri) {
        if (uri.scheme !in setOf("https", "tg", "mailto")) return
        runCatching {
            activity.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }

    private fun withNotificationPermission(cb: (Boolean) -> Unit) {
        if (Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        ) {
            cb(true)
            return
        }
        if (activity.isFinishing || activity.isDestroyed) {
            cb(false)
            return
        }
        val first = permissionCallbacks.isEmpty()
        permissionCallbacks.add(cb)
        if (!first) return // dialog already showing; this callback is queued
        runCatching { permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS) }
            .onFailure {
                val callbacks = permissionCallbacks.toList()
                permissionCallbacks.clear()
                callbacks.forEach { runCatching { it(false) } }
            }
    }

    /** Called by the page (window.KiaraNative) on a background thread. */
    inner class Bridge {
        private val app: Context get() = activity.applicationContext
        private val updateInFlight = java.util.concurrent.atomic.AtomicBoolean(false)

        /** False = not queued; the page falls back to streamed audio. */
        @JavascriptInterface
        fun speak(text: String?, rate: Double): Boolean {
            val t = text?.trim().orEmpty()
            if (t.isEmpty()) return false
            val r = when {
                rate < 0.8 -> "slow"
                rate > 1.2 -> "fast"
                else -> "normal"
            }
            activity.runOnUiThread { TtsPlayer.speakWord(app, t, r) }
            return true
        }

        /** False = not queued; the page falls back to streamed audio. */
        @JavascriptInterface
        fun speakQueue(wordsJson: String?, rate: Double): Boolean {
            val words = runCatching {
                val arr = org.json.JSONArray(wordsJson ?: "[]")
                (0 until arr.length()).map { arr.optString(it) }
            }.getOrDefault(emptyList())
            if (words.isEmpty()) return false
            val r = when {
                rate < 0.8 -> "slow"
                rate > 1.2 -> "fast"
                else -> "normal"
            }
            activity.runOnUiThread { TtsPlayer.speakQueue(app, words, r) }
            return true
        }

        /** Natural break (quiz/unit-test result): native caps decide. */
        @JavascriptInterface
        fun maybeShowInterstitialAd() {
            Ads.maybeShowInterstitial(activity)
        }

        /** Page (re)loaded or came back: re-announce a loaded banner, else retry. */
        @JavascriptInterface
        fun refreshAds() {
            activity.runOnUiThread {
                Ads.refreshBanner {
                    webView?.evaluateJavascript("window.KiaraAdLoaded && KiaraAdLoaded()", null)
                }
            }
        }

        /** Visible in-page ad slot rect (CSS px); width 0 hides the banner. */
        @JavascriptInterface
        fun reportAdSlot(x: Double, y: Double, w: Double, h: Double) {
            Ads.moveBanner(activity, x, y, w, h)
        }

        @JavascriptInterface
        fun stopSpeak() {
            activity.runOnUiThread { TtsPlayer.stop() }
        }

        @JavascriptInterface
        fun setReminder(
            on: Boolean,
            hour: Int,
            minute: Int,
            days: String?,
            smart: Boolean,
            fromUser: Boolean,
            smartHour: Int,
        ) {
            // Only real ISO weekday names may reach storage: anything else
            // would sit in DataStore forever and never match the worker.
            val validDays = DayOfWeek.entries.map { it.name }.toSet()
            val set = days.orEmpty().split(',')
                .map { it.trim().uppercase() }
                .filter { it in validDays }
                .toSet()
            activity.lifecycleScope.launch(Dispatchers.IO) {
                // Serialized: rapid toggles must persist + reschedule in tap
                // order, never with a stale "off" landing last.
                reminderMutex.withLock {
                    runCatching { prefs.setReminder(on, hour, minute, set, smart, smartHour) }
                    runCatching { ReminderScheduler.reschedule(app, on) }
                }
            }
            // The page only sets fromUser on the off->on transition, so this
            // never re-prompts on every time/day tweak. A denial is said out
            // loud instead of leaving an "on" reminder that cannot arrive.
            if (on && fromUser) {
                activity.runOnUiThread {
                    withNotificationPermission { ok ->
                        if (!ok && !activity.isDestroyed) {
                            webView?.evaluateJavascript(
                                "window.KIARA && KIARA.toast(" +
                                    "'بدون اجازهٔ اعلان، یادآور نمی‌رسه')",
                                null,
                            )
                        }
                    }
                }
            }
        }

        /**
         * "ok" when a reminder notification can actually be shown,
         * otherwise why not ("permission"/"channel"/"disabled"). The
         * page logs it to diag when the reminder is on, so a silently
         * undeliverable reminder is visible without user testing.
         * Android 8 (Galaxy S9+): no runtime permission exists; the
         * channel + app-level toggle are the whole story.
         */
        @JavascriptInterface
        fun reminderStatus(): String {
            if (!ReminderScheduler.hasNotificationPermission(app)) return "permission"
            ReminderScheduler.ensureChannel(app)
            val nm = app.getSystemService(android.content.Context.NOTIFICATION_SERVICE)
                as android.app.NotificationManager
            if (nm.getNotificationChannel(ReminderScheduler.CHANNEL_ID)?.importance ==
                android.app.NotificationManager.IMPORTANCE_NONE
            ) return "channel"
            return if (androidx.core.app.NotificationManagerCompat.from(app)
                    .areNotificationsEnabled()
            ) "ok" else "disabled"
        }

        @JavascriptInterface
        /** False = permission still needed; the page must not claim "sent". */
        fun testReminder(): Boolean {
            if (ReminderScheduler.canPost(app)) {
                ReminderScheduler.postTest(app)
                return true
            }
            activity.runOnUiThread {
                withNotificationPermission { ok -> if (ok) ReminderScheduler.postTest(app) }
            }
            return false
        }

        @JavascriptInterface
        fun share(text: String?) {
            activity.runOnUiThread {
                runCatching {
                    val send = Intent(Intent.ACTION_SEND)
                        .setType("text/plain")
                        .putExtra(Intent.EXTRA_TEXT, text.orEmpty())
                    activity.startActivity(Intent.createChooser(send, null))
                }
            }
        }

        @JavascriptInterface
        fun rate() {
            activity.runOnUiThread {
                val id = activity.packageName
                try {
                    activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$id")))
                } catch (e: ActivityNotFoundException) {
                    openExternal(Uri.parse("https://play.google.com/store/apps/details?id=$id"))
                } catch (t: Throwable) {
                    // nothing to open on this phone
                }
            }
        }

        @JavascriptInterface
        fun ringerMode(): String {
            return try {
                val am = activity.getSystemService(android.content.Context.AUDIO_SERVICE) as android.media.AudioManager
                when (am.ringerMode) {
                    android.media.AudioManager.RINGER_MODE_SILENT -> "silent"
                    android.media.AudioManager.RINGER_MODE_VIBRATE -> "vibrate"
                    else -> "normal"
                }
            } catch (t: Throwable) { "normal" }
        }

        @JavascriptInterface
        fun haptic(kind: String?) {
            activity.runOnUiThread {
                val c = when (kind) {
                    "ok" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
                    "bad" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
                    else -> HapticFeedbackConstants.KEYBOARD_TAP
                }
                // Haptic only: the page plays its own WebAudio click pop.
                // The old system playSoundEffect(CLICK) here was silent
                // whenever touch sounds were off, and would double the
                // pop on phones where they are on.
                runCatching { webView?.performHapticFeedback(c) }
            }
        }

        /**
         * Open an auth URL in the system browser / Telegram app. Google
         * sign-in must never run inside the WebView, and the Telegram
         * deep link must reach the Telegram app. Allow-listed hosts only:
         * our Supabase project (OAuth authorize) and t.me (bot deep link).
         */
        @JavascriptInterface
        fun openExternal(url: String?) {
            val uri = runCatching { Uri.parse(url) }.getOrNull() ?: return
            val supabaseHost = runCatching { Uri.parse(BuildConfig.SUPABASE_URL).host }
                .getOrNull()
            val allowed = uri.scheme == "https" &&
                (uri.host == "t.me" || uri.host == "accounts.google.com" ||
                    (supabaseHost != null && uri.host == supabaseHost))
            if (!allowed) return
            activity.runOnUiThread { this@KiaraWebHost.openExternal(uri) }
        }

        @JavascriptInterface
        fun appVersion(): String = BuildConfig.VERSION_NAME

        @JavascriptInterface
        fun appVersionCode(): Int = BuildConfig.VERSION_CODE

        /**
         * In-app update (GitHub Releases). Async: the answer lands in
         * window.KiaraUpdate.onCheck(jsonString) — the WebView itself
         * cannot download-to-install, so check/download/install all run
         * natively and report progress back the same way.
         */
        @JavascriptInterface
        fun checkUpdate() {
            // An uncaught throw in this coroutine crashes the whole app
            // (that is what "tap update → app closes" was). Every update
            // step is journaled before it runs and failures answer the
            // page instead of killing the process.
            AppUpdater.journal(app, "check.start")
            activity.lifecycleScope.launch(Dispatchers.IO) {
              try {
                val payload = when (val r = AppUpdater.check()) {
                    is AppUpdater.CheckResult.Found -> org.json.JSONObject()
                        .put("ok", true)
                        .put("release", r.release.toJson())
                    AppUpdater.CheckResult.NoRelease -> org.json.JSONObject()
                        .put("ok", true)
                        .put("release", org.json.JSONObject.NULL)
                        .put("currentVersion", BuildConfig.VERSION_NAME)
                    is AppUpdater.CheckResult.Failed -> org.json.JSONObject()
                        .put("ok", false)
                        .put("message", r.messageFa)
                        .put("currentVersion", BuildConfig.VERSION_NAME)
                }
                AppUpdater.journal(app, "check.done")
                emitUpdateEvent("onCheck", payload)
              } catch (t: Throwable) {
                AppUpdater.journal(app, "check.fail:${t.javaClass.simpleName}")
                emitUpdateEvent(
                    "onCheck",
                    org.json.JSONObject().put("ok", false)
                        .put("message", "بررسی آپدیت نشد؛ دوباره تلاش کن")
                        .put("currentVersion", BuildConfig.VERSION_NAME),
                )
              }
            }
        }

        @JavascriptInterface
        fun downloadAndInstallUpdate(apkUrl: String?, apkName: String?, apkSize: Double) {
            // Double-tap guard: two concurrent downloads into the same
            // .part/dest corrupt each other. One at a time, ever.
            if (!updateInFlight.compareAndSet(false, true)) {
                emitUpdateEvent(
                    "onInstall",
                    org.json.JSONObject().put("ok", false)
                        .put("message", "دانلود آپدیت در حال انجامه؛ صبر کن"),
                )
                return
            }
            val name = apkName.orEmpty().substringAfterLast('/')
            if (!AppUpdater.isAllowedApkUrl(apkUrl) || !name.endsWith(".apk", true)) {
                updateInFlight.set(false)
                emitUpdateEvent(
                    "onInstall",
                    org.json.JSONObject().put("ok", false)
                        .put("message", "لینک آپدیت معتبر نیست"),
                )
                return
            }
            AppUpdater.journal(app, "download.start")
            activity.lifecycleScope.launch(Dispatchers.IO) {
              try {
                val release = AppUpdater.ReleaseInfo(
                    versionName = "",
                    versionCode = null,
                    tag = "",
                    notes = "",
                    apkUrl = apkUrl.orEmpty(),
                    apkName = name,
                    apkSize = apkSize.toLong(),
                    prerelease = false,
                )
                val file = AppUpdater.download(app, release) { pct ->
                    emitUpdateEvent(
                        "onProgress",
                        org.json.JSONObject().put("pct", pct),
                    )
                }
                if (file == null) {
                    AppUpdater.journal(app, "download.fail")
                    emitUpdateEvent(
                        "onInstall",
                        org.json.JSONObject().put("ok", false)
                            .put("message", "دانلود آپدیت نشد؛ اینترنت را چک کن و دوباره تلاش کن"),
                    )
                    return@launch
                }
                AppUpdater.journal(app, "download.done")
                // install() preflights (APK parse + certs) — keep that
                // off the main thread; only startActivity needs it, and
                // AppUpdater.install is safe from any thread.
                when (val r = AppUpdater.install(app, file)) {
                    AppUpdater.InstallResult.InstallerOpened -> emitUpdateEvent(
                        "onInstall",
                        org.json.JSONObject().put("ok", true).put("state", "installer"),
                    )
                    AppUpdater.InstallResult.NeedsInstallPermission -> emitUpdateEvent(
                        "onInstall",
                        org.json.JSONObject().put("ok", false).put("state", "permission")
                            .put(
                                "message",
                                "دانلود تمام شد؛ اجازهٔ نصب از کیارا را روشن کن و دوباره «نصب آپدیت» را بزن",
                            ),
                    )
                    is AppUpdater.InstallResult.Failed -> emitUpdateEvent(
                        "onInstall",
                        org.json.JSONObject().put("ok", false).put("message", r.messageFa),
                    )
                }
              } catch (t: Throwable) {
                AppUpdater.journal(app, "update.fail:${t.javaClass.simpleName}")
                emitUpdateEvent(
                    "onInstall",
                    org.json.JSONObject().put("ok", false)
                        .put("message", "آپدیت نشد؛ دوباره تلاش کن یا فایل را دستی بگیر"),
                )
              } finally {
                updateInFlight.set(false)
              }
            }
        }

        /**
         * Update journal + last crash from the previous run, consumed
         * once: the page forwards them to /diag on launch, so a crash
         * during update is visible server-side without Mohammad
         * having to report or share anything.
         */
        @JavascriptInterface
        fun consumeDiagJournal(): String {
            val journal = AppUpdater.consumeJournal(app)
            val crash = runCatching {
                val f = File(app.filesDir, "last_crash.txt")
                if (f.isFile) f.readText().also { f.delete() } else ""
            }.getOrDefault("")
            return org.json.JSONObject()
                .put("journal", journal)
                .put("crash", crash.take(2000))
                .toString()
        }

        private fun emitUpdateEvent(fn: String, payload: org.json.JSONObject) {
            val quoted = org.json.JSONObject.quote(payload.toString())
            activity.runOnUiThread {
                // evaluateJavascript on a destroyed WebView throws on the
                // UI thread and crashes the app — progress callbacks can
                // land after the activity/WebView is gone.
                runCatching {
                    if (!activity.isDestroyed) {
                        webView?.evaluateJavascript(
                            "window.KiaraUpdate && KiaraUpdate.$fn && KiaraUpdate.$fn($quoted)",
                            null,
                        )
                    }
                }
            }
        }

        @JavascriptInterface
        fun setStatusBarTheme(dark: Boolean) {
            activity.runOnUiThread { applyTheme(dark) }
        }

        @JavascriptInterface
        fun saveBackup(json: String?) {
            // Synchronized: bridge calls overlap on binder threads, and two
            // writers sharing one tmp file could interleave into a corrupt
            // mirror (or a wipe racing a save resurrecting wiped progress).
            synchronized(backupLock) {
                runCatching {
                    val dir = activity.filesDir
                    val tmp = File(dir, "$BACKUP.tmp")
                    if (json.isNullOrEmpty()) {
                        // Empty means "wipe": account switch / account deletion.
                        // Returning early here resurrected the previous account's
                        // progress from this file on the next load.
                        tmp.delete()
                        File(dir, BACKUP).delete()
                        return@runCatching
                    }
                    if (json.length > MAX_BACKUP_CHARS) return@runCatching
                    tmp.writeText(json)
                    if (!tmp.renameTo(File(dir, BACKUP))) {
                        // Rename over an existing file can fail on some
                        // filesystems; a plain copy still lands the newest
                        // state instead of silently keeping the stale mirror.
                        tmp.copyTo(File(dir, BACKUP), overwrite = true)
                        tmp.delete()
                    }
                }
            }
        }

        @JavascriptInterface
        fun loadBackup(): String = synchronized(backupLock) {
            runCatching {
                File(activity.filesDir, BACKUP)
                    .takeIf { it.isFile && it.length() <= MAX_BACKUP_CHARS }
                    ?.readText()
            }.getOrNull().orEmpty()
        }
    }
}
