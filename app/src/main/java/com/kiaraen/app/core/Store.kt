package com.kiaraen.app.core

import android.content.Context
import android.content.Intent
import android.net.Uri
import com.kiaraen.app.BuildConfig

/**
 * The market this build ships in (`-Pkiara.market=myket|bazaar`).
 * Updates, rating and sharing all point at that market's own page:
 * store apps must be updated only by the store.
 */
object Store {
    private val bazaar get() = BuildConfig.MARKET == "bazaar"

    val nameFa: String get() = if (bazaar) "کافه‌بازار" else "مایکت"

    val webUrl: String
        get() = if (bazaar) {
            "https://cafebazaar.ir/app/${BuildConfig.APPLICATION_ID}"
        } else {
            "https://myket.ir/app/${BuildConfig.APPLICATION_ID}"
        }

    /** Opens the app page in the market app, else on the web. False when neither opens. */
    fun open(context: Context): Boolean {
        val scheme = if (bazaar) "bazaar" else "myket"
        val market = if (bazaar) "com.farsitel.bazaar" else "ir.mservices.market"
        val inApp = Intent(Intent.ACTION_VIEW, Uri.parse("$scheme://details?id=${BuildConfig.APPLICATION_ID}"))
            .setPackage(market)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val onWeb = Intent(Intent.ACTION_VIEW, Uri.parse(webUrl))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return runCatching { context.startActivity(inApp) }.isSuccess ||
            runCatching { context.startActivity(onWeb) }.isSuccess
    }
}
