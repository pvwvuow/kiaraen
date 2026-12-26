package com.kiaraen.app.core

import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.SoundEffectConstants
import android.view.View

/**
 * Correct/wrong answer feedback for the native (Compose fallback) screens —
 * the same haptic + click the WebView plays through KiaraWebHost.haptic,
 * gated by the «صداها» setting (AppPrefs.soundsOn, web ST.set.sound).
 * The setting never mutes pronunciation: an explicit «بلندگو» tap always
 * speaks, exactly like KL.say on the web side.
 */
fun answerFeedback(view: View, correct: Boolean, enabled: Boolean) {
    if (!enabled) return
    val constant = when {
        correct && Build.VERSION.SDK_INT >= 30 -> HapticFeedbackConstants.CONFIRM
        !correct && Build.VERSION.SDK_INT >= 30 -> HapticFeedbackConstants.REJECT
        correct -> HapticFeedbackConstants.VIRTUAL_KEY
        else -> HapticFeedbackConstants.LONG_PRESS
    }
    runCatching {
        view.performHapticFeedback(constant)
        view.playSoundEffect(SoundEffectConstants.CLICK)
    }
}
