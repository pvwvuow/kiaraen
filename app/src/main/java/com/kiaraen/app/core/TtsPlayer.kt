package com.kiaraen.app.core

import android.content.Context
import android.speech.tts.TextToSpeech
import java.util.Locale

/**
 * Tiny TextToSpeech wrapper for the «بلندگو» buttons and listening mode.
 * Initialized lazily on first use; a missing/failed engine is silently ignored
 * (every call is guarded) so learning never breaks on TTS-less devices.
 * Persian device locale is kept for Persian strings, English (US) for words.
 *
 * A tap that lands while the engine is still warming up is queued (latest
 * only) and spoken the moment init succeeds, instead of being dropped. A
 * failed init clears the engine so the next tap retries — a transient
 * failure (engine updating, service restarting) must not silence speech
 * for the rest of the process lifetime.
 */
object TtsPlayer {

    @Volatile private var tts: TextToSpeech? = null
    @Volatile private var ready = false

    // Guarded by synchronized(this): the one utterance waiting for init.
    private var pending: Triple<String, Locale, String>? = null

    /** Start the engine early so the very first «بلندگو» tap already speaks. */
    fun warmUp(context: Context) {
        runCatching { obtain(context) }
    }

    fun speakWord(context: Context, word: String, rate: String = "normal") {
        speak(context, word, Locale.US, rate)
    }

    fun speakPersian(context: Context, text: String, rate: String = "normal") {
        speak(context, text, Locale("fa", "IR"), rate)
    }

    /** Read-aloud queue: words play one after another (QUEUE_ADD), never
     *  flushing the previous word mid-syllable. */
    fun speakQueue(context: Context, words: List<String>, rate: String = "normal") {
        val clean = words.map { it.trim() }.filter { it.isNotEmpty() }
        if (clean.isEmpty()) return
        val engine = runCatching { obtain(context) }.getOrNull()
        if (engine == null) {
            // warming up: keep the first word, same latest-tap contract
            speak(context, clean.first(), Locale.US, rate)
            return
        }
        clean.forEachIndexed { i, w ->
            speakWith(engine, w, Locale.US, rate, flush = i == 0)
        }
    }

    fun stop() {
        synchronized(this) { pending = null }
        runCatching { tts?.stop() }
    }

    private fun speak(context: Context, text: String, locale: Locale, rate: String) {
        val trimmed = text.trim()
        if (trimmed.isEmpty()) return
        val engine = runCatching { obtain(context) }.getOrNull()
        if (engine != null) {
            speakWith(engine, trimmed, locale, rate)
            return
        }
        // Engine warming up (or just failed and will retry): keep the
        // latest tap and speak it from the init callback. Re-check under
        // the lock — init may have completed between obtain() and here,
        // and a stale queued tap must never flush on a later init.
        var readyEngine: TextToSpeech? = null
        synchronized(this) {
            val current = tts
            if (current != null && ready) {
                pending = null
                readyEngine = current
            } else {
                pending = Triple(trimmed, locale, rate)
            }
        }
        readyEngine?.let { speakWith(it, trimmed, locale, rate) }
    }

    private fun speakWith(engine: TextToSpeech, text: String, locale: Locale, rate: String, flush: Boolean = true) {
        runCatching {
            // A missing voice pack (common for en-US / fa-IR) must not leave
            // the previous language in charge silently: fall back to the
            // device default voice, which at least reads the word aloud.
            val lang = engine.setLanguage(locale)
            if (lang == TextToSpeech.LANG_MISSING_DATA ||
                lang == TextToSpeech.LANG_NOT_SUPPORTED
            ) {
                engine.language = Locale.getDefault()
            }
            engine.setSpeechRate(
                when (rate) {
                    "slow" -> 0.65f
                    "fast" -> 1.35f
                    else -> 0.95f
                },
            )
            engine.setPitch(1.05f)
            // speak() rejects input longer than the engine limit outright;
            // clamp instead of losing the whole utterance. The utterance id
            // is a constant, never the (unbounded) text itself.
            val max = TextToSpeech.getMaxSpeechInputLength()
            val spoken = if (max > 0 && text.length > max) text.take(max) else text
            engine.speak(spoken, if (flush) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD, null, "kiara")
        }
    }

    fun shutdown() {
        val engine: TextToSpeech?
        synchronized(this) {
            engine = tts
            tts = null
            ready = false
            pending = null
        }
        runCatching { engine?.stop(); engine?.shutdown() }
    }

    private fun obtain(context: Context): TextToSpeech? {
        synchronized(this) {
            val current = tts
            if (current != null) return if (ready) current else null
            var engine: TextToSpeech? = null
            engine = TextToSpeech(context.applicationContext) { status ->
                var flush: Triple<String, Locale, String>? = null
                var flushEngine: TextToSpeech? = null
                synchronized(this@TtsPlayer) {
                    // A shutdown/retry may have replaced this engine while
                    // it was initializing; its callback must not mark the
                    // replacement ready or kill it.
                    if (tts === engine) {
                        if (status == TextToSpeech.SUCCESS) {
                            ready = true
                            flush = pending
                            flushEngine = engine
                        } else {
                            tts = null
                            ready = false
                        }
                        pending = null
                    }
                }
                if (status != TextToSpeech.SUCCESS) {
                    runCatching { engine?.shutdown() }
                }
                val queued = flush
                val target = flushEngine
                if (queued != null && target != null) {
                    speakWith(target, queued.first, queued.second, queued.third)
                }
            }
            tts = engine
            ready = false
            return null
        }
    }
}
