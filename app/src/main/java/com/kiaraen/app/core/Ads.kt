package com.kiaraen.app.core

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import com.adivery.sdk.Adivery
import com.adivery.sdk.AdiveryAdListener
import com.adivery.sdk.AdiveryBannerAdView
import com.adivery.sdk.AdiveryListener
import com.adivery.sdk.BannerSize
import com.kiaraen.app.BuildConfig

/**
 * Adivery ads (Mohammad's panel, 2026-12-30). The banner overlays one
 * of the five in-page slots Mohammad chose (kiara-ads.js reports the
 * visible slot's rect); there is no bottom bar. Interstitial is only
 * offered at a natural break (quiz/unit-test result, via the JS bridge)
 * with a frequency cap. Real (non-test) placements supplied by Mohammad 2026-12-30.
 */
object Ads {
    // Debug builds use Adivery's published test app and rewarded placement
    // (docs.adivery.com/testing) so testing never counts on the real account.
    private val APP_ID =
        if (BuildConfig.DEBUG) "59c36ce3-7125-40a7-bd34-144e6906c796" else "9dd5dbeb-8ea6-4bd7-87da-ec6f5fa386c9"
    private val REWARDED_PLACEMENT =
        if (BuildConfig.DEBUG) "16414bae-368e-4904-b259-c5b89362206d" else "eddabe0e-2d02-4e99-8343-d991068c2c6a"
    private const val BANNER_PLACEMENT = "e377e3c5-e97b-47d2-a941-c69b3869bcdb"
    private const val INTERSTITIAL_PLACEMENT = "d1cf221b-25ac-4d1d-893c-768c3b39f2a2"

    private const val MIN_SESSION_MS = 60_000L
    private const val MIN_GAP_MS = 180_000L

    @Volatile private var configured = false
    @Volatile private var sessionStartMs = 0L
    @Volatile private var lastInterstitialMs = 0L

    fun init(context: Context) {
        if (configured) return
        configured = true
        sessionStartMs = System.currentTimeMillis()
        runCatching {
            Adivery.configure(context.applicationContext as Application, APP_ID)
            Adivery.addGlobalListener(rewardedListener)
        }.onFailure { Log.w("KiaraAds", "configure failed", it) }
    }

    /**
     * In-page banner overlay: one banner view inside a full-screen
     * pass-through container above the WebView. JS reports the visible
     * slot rect (CSS px == dp) via [moveBanner]; the banner is GONE
     * until an ad loads AND a slot is on screen, so it never covers
     * buttons, the bottom nav, or empty space.
     */
    fun bannerOverlay(activity: Activity, onLoaded: () -> Unit): View {
        val density = activity.resources.displayMetrics.density
        // A recreated activity gets a new view: state of the old one must
        // not leak into it (a stale "shown" flag kept it GONE for good).
        retryHandler.removeCallbacksAndMessages(null)
        bannerLoaded = false
        bannerShown = false
        slotRect = null
        retryCount = 0
        val banner = AdiveryBannerAdView(activity).apply {
            visibility = View.GONE
            setPlacementId(BANNER_PLACEMENT)
            setBannerSize(BannerSize.BANNER)
            setBannerAdListener(object : AdiveryAdListener() {
                override fun onAdLoaded() {
                    activity.runOnUiThread {
                        bannerLoaded = true
                        retryCount = 0
                        retryHandler.removeCallbacksAndMessages(null)
                        onLoaded()
                        applyBannerRect(density)
                    }
                }
                override fun onError(reason: String) {
                    Log.w("KiaraAds", "banner error: $reason")
                    // No fill / offline at launch used to mean no banner until
                    // restart: ask again, backing off from 15s up to 2 min.
                    if (!bannerLoaded) scheduleRetry()
                }
            })
        }
        bannerView = banner
        val overlay = FrameLayout(activity).apply {
            // touches pass through everywhere except on the banner itself
            isClickable = false
            isFocusable = false
            // Pin to the physical top-left. Without a gravity the app's RTL
            // layout starts the view at the RIGHT edge, and the translation
            // below (measured from the left, like the page's rect) pushed it
            // off screen on every phone wider than 320dp.
            layoutDirection = View.LAYOUT_DIRECTION_LTR
            addView(
                banner,
                FrameLayout.LayoutParams((320*density).toInt(), (50*density).toInt(), Gravity.TOP or Gravity.LEFT),
            )
        }
        loadBanner()
        return overlay
    }

    private fun loadBanner() {
        val banner = bannerView ?: return
        lastLoadMs = System.currentTimeMillis()
        runCatching { banner.loadAd() }
            .onFailure { Log.w("KiaraAds", "banner load failed", it) }
    }

    private fun scheduleRetry() {
        val delay = minOf(15_000L shl minOf(retryCount, 3), 120_000L)
        retryCount++
        retryHandler.removeCallbacksAndMessages(null)
        retryHandler.postDelayed({ if (!bannerLoaded) loadBanner() }, delay)
    }

    /** UI thread. [announce] tells a freshly loaded page the banner is ready. */
    fun refreshBanner(announce: () -> Unit) {
        if (bannerLoaded) {
            announce()
        } else if (System.currentTimeMillis() - lastLoadMs > 30_000L) {
            loadBanner()
        }
    }

    private val retryHandler = Handler(Looper.getMainLooper())
    private var retryCount = 0
    private var lastLoadMs = 0L

    @Volatile private var bannerLoaded = false
    private var bannerView: AdiveryBannerAdView? = null
    @Volatile private var slotRect: FloatArray? = null

    @Volatile private var bannerShown = false

    /**
     * JS bridge: visible slot rect in CSS px, or width 0 = hide.
     * Called from the JS binder thread once per animation frame while
     * scrolling. Translation is applied directly here — hopping through
     * runOnUiThread added a frame of lag, so the banner floated and
     * jumped against its slot (Mohammad's phone, v0.10.27).
     * setTranslationX/Y only update the render node, no layout; the
     * visibility toggle (which can request layout) still goes through
     * the UI thread, and only when it actually changes.
     */
    fun moveBanner(activity: Activity, x: Double, y: Double, w: Double, h: Double) {
        slotRect = if (w > 0 && h > 0) floatArrayOf(x.toFloat(), y.toFloat(), w.toFloat(), h.toFloat()) else null
        applyBannerRect(activity.resources.displayMetrics.density)
    }

    private fun applyBannerRect(density: Float) {
        val banner = bannerView ?: return
        val r = slotRect
        if (!bannerLoaded || r == null) {
            if (bannerShown) {
                bannerShown = false
                banner.post { banner.visibility = View.GONE }
            }
            return
        }
        // BannerSize.BANNER is exactly 320x50dp. Never stretch the view
        // to the (wider) slot: the ad content anchors to the start edge
        // and looks off-centre (Mohammad phone feedback 2026-12-30).
        // Centre the fixed-size banner in the slot and move it with
        // translation (no relayout) so scroll tracking stays in sync.
        // The view is always 320dp wide, also when the scaled page makes the
        // slot narrower: centre on the slot's middle, never off the left edge.
        banner.translationX = maxOf(0f, r[0] + (r[2] - 320f) / 2f) * density
        banner.translationY = (r[1] + (r[3] - 50f) / 2f) * density
        if (!bannerShown) {
            bannerShown = true
            banner.post { banner.visibility = View.VISIBLE }
        }
    }

    /* ── rewarded ad (hearts) ── */
    private const val REWARDED_WAIT_MS = 20_000L
    private val rewardedHandler = Handler(Looper.getMainLooper())

    // Main thread only. Non-null while the page waits for an answer.
    private var rewardedEvent: ((String) -> Unit)? = null
    private var rewardedShowing = false

    private val rewardedListener = object : AdiveryListener() {
        override fun onRewardedAdLoaded(placementId: String) {
            rewardedHandler.post { if (placementId == REWARDED_PLACEMENT) showRewardedIfLoaded() }
        }

        override fun onRewardedAdClosed(placementId: String, isRewarded: Boolean) {
            rewardedHandler.post {
                if (placementId != REWARDED_PLACEMENT) return@post
                finishRewarded(if (isRewarded) "rewarded" else "skipped")
            }
        }
    }

    fun prepareRewarded(activity: Activity) {
        runCatching { Adivery.prepareRewardedAd(activity, REWARDED_PLACEMENT) }
            .onFailure { Log.w("KiaraAds", "prepare rewarded failed", it) }
    }

    /**
     * The learner asked for the ad. [event] gets "shown", then "rewarded"
     * or "skipped"; or "unavailable" when none arrives in time.
     */
    fun showRewarded(activity: Activity, event: (String) -> Unit) {
        activity.runOnUiThread {
            rewardedHandler.removeCallbacksAndMessages(null)
            rewardedEvent = event
            rewardedShowing = false
            prepareRewarded(activity)
            rewardedHandler.postDelayed({
                if (!rewardedShowing) finishRewarded("unavailable")
            }, REWARDED_WAIT_MS)
            showRewardedIfLoaded()
        }
    }

    private fun showRewardedIfLoaded() {
        val event = rewardedEvent ?: return
        if (rewardedShowing) return
        runCatching {
            if (Adivery.isLoaded(REWARDED_PLACEMENT)) {
                rewardedShowing = true
                Adivery.showAd(REWARDED_PLACEMENT)
                event("shown")
            }
        }.onFailure {
            Log.w("KiaraAds", "show rewarded failed", it)
            finishRewarded("unavailable")
        }
    }

    private fun finishRewarded(result: String) {
        val event = rewardedEvent ?: return
        rewardedEvent = null
        rewardedShowing = false
        rewardedHandler.removeCallbacksAndMessages(null)
        event(result)
    }

    fun prepareInterstitial(activity: Activity) {
        runCatching { Adivery.prepareInterstitialAd(activity, INTERSTITIAL_PLACEMENT) }
            .onFailure { Log.w("KiaraAds", "prepare interstitial failed", it) }
    }

    /** Called from the page at a quiz/unit-test result. Caps decide. */
    fun maybeShowInterstitial(activity: Activity) {
        val now = System.currentTimeMillis()
        if (now - sessionStartMs < MIN_SESSION_MS) return
        if (now - lastInterstitialMs < MIN_GAP_MS) return
        activity.runOnUiThread {
            runCatching {
                if (Adivery.isLoaded(INTERSTITIAL_PLACEMENT)) {
                    lastInterstitialMs = System.currentTimeMillis()
                    Adivery.showAd(INTERSTITIAL_PLACEMENT)
                }
            }.onFailure { Log.w("KiaraAds", "show interstitial failed", it) }
        }
    }
}
