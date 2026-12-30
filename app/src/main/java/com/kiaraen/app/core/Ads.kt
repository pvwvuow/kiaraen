package com.kiaraen.app.core

import android.app.Activity
import android.app.Application
import android.content.Context
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import com.adivery.sdk.Adivery
import com.adivery.sdk.AdiveryAdListener
import com.adivery.sdk.AdiveryBannerAdView
import com.adivery.sdk.BannerSize

/**
 * Adivery ads (Mohammad's panel, 2026-12-30). The banner overlays one
 * of the five in-page slots Mohammad chose (kiara-ads.js reports the
 * visible slot's rect); there is no bottom bar. Interstitial is only
 * offered at a natural break (quiz/unit-test result, via the JS bridge)
 * with a frequency cap. Test ads are ON in the panel for now — turn the
 * panel toggle off before real-user release.
 */
object Ads {
    private const val APP_ID = "9dd5dbeb-8ea6-4bd7-87da-ec6f5fa386c9"
    private const val BANNER_PLACEMENT = "c28c7315-d32c-4870-8e14-ded5c5ba8dd1"
    private const val INTERSTITIAL_PLACEMENT = "49890d03-c445-4d5d-92b5-0cbd7c506d70"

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
        val banner = AdiveryBannerAdView(activity).apply {
            visibility = View.GONE
            setPlacementId(BANNER_PLACEMENT)
            setBannerSize(BannerSize.BANNER)
            setBannerAdListener(object : AdiveryAdListener() {
                override fun onAdLoaded() {
                    activity.runOnUiThread {
                        bannerLoaded = true
                        onLoaded()
                        applyBannerRect(density)
                    }
                }
                override fun onError(reason: String) {
                    // Docs: onError is log-only, never drive app logic from it.
                    Log.w("KiaraAds", "banner error: $reason")
                }
            })
        }
        bannerView = banner
        val overlay = FrameLayout(activity).apply {
            // touches pass through everywhere except on the banner itself
            isClickable = false
            isFocusable = false
            addView(banner, FrameLayout.LayoutParams(0, 0))
        }
        runCatching { banner.loadAd() }
            .onFailure { Log.w("KiaraAds", "banner load failed", it) }
        return overlay
    }

    @Volatile private var bannerLoaded = false
    private var bannerView: AdiveryBannerAdView? = null
    @Volatile private var slotRect: FloatArray? = null

    /** JS bridge: visible slot rect in CSS px, or width 0 = hide. */
    fun moveBanner(activity: Activity, x: Double, y: Double, w: Double, h: Double) {
        slotRect = if (w > 0 && h > 0) floatArrayOf(x.toFloat(), y.toFloat(), w.toFloat(), h.toFloat()) else null
        val density = activity.resources.displayMetrics.density
        activity.runOnUiThread { applyBannerRect(density) }
    }

    private fun applyBannerRect(density: Float) {
        val banner = bannerView ?: return
        val r = slotRect
        if (!bannerLoaded || r == null) {
            banner.visibility = View.GONE
            return
        }
        val lp = FrameLayout.LayoutParams(
            (r[2] * density).toInt(),
            (r[3] * density).toInt(),
        ).apply {
            leftMargin = (r[0] * density).toInt()
            topMargin = (r[1] * density).toInt()
        }
        banner.layoutParams = lp
        banner.visibility = View.VISIBLE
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
