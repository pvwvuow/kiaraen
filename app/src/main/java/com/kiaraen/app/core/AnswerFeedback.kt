package com.kiaraen.app.core

import android.media.AudioAttributes
import android.media.SoundPool
import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.View
import com.kiaraen.app.R

/**
 * Correct/wrong answer feedback for the native (Compose fallback) screens —
 * haptic + the same soft click pop the WebView synthesizes with WebAudio,
 * gated by the «صداها» setting (AppPrefs.soundsOn, web ST.set.sound).
 * The setting never mutes pronunciation: an explicit «بلندگو» tap always
 * speaks, exactly like KL.say on the web side.
 *
 * The pop is a bundled wav (res/raw/kiara_click.wav), NOT the system
 * playSoundEffect(CLICK): that is silent whenever the phone's
 * touch-sounds setting is off, which made buttons feel dead.
 */
private object ClickPop {
    @Volatile private var pool: SoundPool? = null
    @Volatile private var soundId = 0
    @Volatile private var loaded = false

    fun play(view: View, correct: Boolean) {
        runCatching {
            val ctx = view.context.applicationContext
            val p = pool ?: synchronized(this) {
                pool ?: SoundPool.Builder()
                    .setMaxStreams(2)
                    .setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build(),
                    )
                    .build()
                    .also { created ->
                        pool = created
                        created.setOnLoadCompleteListener { _, _, status ->
                            loaded = status == 0
                        }
                        soundId = created.load(ctx, R.raw.kiara_click, 1)
                    }
            }
            // first-ever play may land before load completes; the haptic
            // still fires and every later answer pops
            if (loaded && soundId != 0) {
                p.play(soundId, 0.7f, 0.7f, 1, 0, if (correct) 1.25f else 0.75f)
            }
        }
    }
}

fun answerFeedback(view: View, correct: Boolean, enabled: Boolean) {
    if (!enabled) return
    val constant = when {
        correct && Build.VERSION.SDK_INT >= 30 -> HapticFeedbackConstants.CONFIRM
        !correct && Build.VERSION.SDK_INT >= 30 -> HapticFeedbackConstants.REJECT
        correct -> HapticFeedbackConstants.VIRTUAL_KEY
        else -> HapticFeedbackConstants.LONG_PRESS
    }
    runCatching { view.performHapticFeedback(constant) }
    ClickPop.play(view, correct)
}
