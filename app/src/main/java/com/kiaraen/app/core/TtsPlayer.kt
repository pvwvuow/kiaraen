package com.kiaraen.app.core

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Bundle
import android.net.Uri
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/**
 * Tiny TextToSpeech wrapper for the «بلندگو» buttons and listening mode.
 * Initialized lazily on first use. A missing/failed engine or a missing
 * English voice pack (Mohammad's phone, 2026-12-26: speaker tapped, total
 * silence) falls back to streaming the pronunciation online instead of
 * staying silent; only a fully offline TTS-less device gets no audio.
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
    @Volatile private var appContext: Context? = null
    @Volatile private var player: MediaPlayer? = null
    @Volatile private var lastEnglish: Pair<String, String>? = null

    /**
     * Set by the WebView host: called with the text when TTS and every
     * online host failed, so the page can retry through its own audio
     * stack and toast honestly. Without it (Compose fallback) a Toast
     * says the same. Silence with no explanation was the bug report.
     */
    @Volatile var onSpeechFailed: ((String) -> Unit)? = null

    /**
     * Set by the WebView host: called with the route ("native"/"online")
     * when pronunciation actually started playing, so diag can prove
     * speech works on this phone without the user testing/reporting.
     * Route only — never the spoken text.
     */
    @Volatile var onSpeechOk: ((String) -> Unit)? = null

    // Bumped on every new online request / stop: a slow host answering
    // after a newer tap must not start talking over it.
    @Volatile private var onlineSeq = 0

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
        appContext = context.applicationContext
        val clean = words.map { it.trim() }.filter { it.isNotEmpty() }
        if (clean.isEmpty()) return
        val engine = runCatching { obtain(context) }.getOrNull()
        if (engine == null) {
            // warming up: keep the first word, same latest-tap contract
            speak(context, clean.first(), Locale.US, rate)
            return
        }
        if (!hasEnglishVoice(engine)) {
            // per-word speakWith would restart the online player for each
            // word and only the last would ever be heard
            speakOnlineList(clean, rate)
            return
        }
        clean.forEachIndexed { i, w ->
            speakWith(engine, w, Locale.US, rate, flush = i == 0)
        }
    }

    fun stop() {
        synchronized(this) { pending = null }
        onlineSeq++
        runCatching { tts?.stop() }
        stopOnline()
    }

    /**
     * True only when the engine really has an English voice. Some
     * engines (Samsung especially) report setLanguage(en) as available
     * with no voice data installed, then speak() returns SUCCESS and
     * plays silence — checking the voice list catches that phone.
     */
    private fun hasEnglishVoice(engine: TextToSpeech): Boolean = runCatching {
        val voices = engine.voices
        // a null/empty list means the engine cannot tell us; trust
        // setLanguage's verdict in speakWith instead of going online
        voices.isNullOrEmpty() || voices.any { it.locale?.language == "en" }
    }.getOrDefault(true)

    private fun stopOnline() {
        val p = player
        player = null
        runCatching { p?.stop() }
        runCatching { p?.release() }
    }

    /**
     * Streamed pronunciation when the device TTS cannot speak English.
     * Several hosts are tried in order — translate.google.com alone is
     * unreachable on some networks (the old code then failed silently).
     * A queue plays word by word; total failure is reported, never mute.
     */
    private fun speakOnline(text: String, rate: String) =
        speakOnlineList(listOf(text), rate)

    private fun onlineUrls(text: String): List<String> {
        val q = Uri.encode(text.take(180))
        return listOf(
            // Bot Worker proxies TTS server-side: direct google/youdao
            // hosts are unreachable on Mohammad's network (Iran), the
            // Worker's egress is not.
            "https://kiara-vocab-bot.stagmusic4.workers.dev/tts?q=$q",
            "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en&q=$q",
            "https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en&q=$q",
            "https://dict.youdao.com/dictvoice?audio=$q&type=2",
        )
    }

    private fun speakOnlineList(words: List<String>, rate: String) {
        val ctx = appContext ?: run { reportFailed(words.firstOrNull().orEmpty()); return }
        val seq = ++onlineSeq
        stopOnline()

        fun playWord(index: Int) {
            if (seq != onlineSeq) return
            if (index >= words.size) return
            val urls = onlineUrls(words[index])

            fun attempt(host: Int) {
                if (seq != onlineSeq) return
                if (host >= urls.size) {
                    if (index == 0 && words.size == 1) reportFailed(words[index])
                    else playWord(index + 1) // one dead word must not kill the queue
                    return
                }
                stopOnline()
                runCatching {
                    val mp = MediaPlayer()
                    player = mp
                    mp.setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build(),
                    )
                    mp.setDataSource(ctx, Uri.parse(urls[host]), mapOf("User-Agent" to "Mozilla/5.0"))
                    mp.setOnPreparedListener { m ->
                        if (seq != onlineSeq) { stopOnline(); return@setOnPreparedListener }
                        runCatching {
                            m.playbackParams = m.playbackParams.setSpeed(
                                when (rate) {
                                    "slow" -> 0.7f
                                    "fast" -> 1.3f
                                    else -> 0.95f
                                },
                            )
                        }
                        runCatching { m.start() }
                            .onSuccess { runCatching { onSpeechOk?.invoke("online") } }
                            .onFailure { attempt(host + 1) }
                    }
                    mp.setOnCompletionListener {
                        if (player === it) stopOnline()
                        playWord(index + 1)
                    }
                    mp.setOnErrorListener { m, _, _ ->
                        if (player === m) stopOnline()
                        attempt(host + 1)
                        true
                    }
                    mp.prepareAsync()
                }.onFailure { attempt(host + 1) }
            }
            attempt(0)
        }
        playWord(0)
    }

    private fun reportFailed(text: String) {
        val cb = onSpeechFailed
        if (cb != null) {
            runCatching { cb(text) }
            return
        }
        val ctx = appContext ?: return
        android.os.Handler(android.os.Looper.getMainLooper()).post {
            runCatching {
                android.widget.Toast.makeText(
                    ctx, "صدای تلفظ پخش نشد؛ اینترنت رو چک کن",
                    android.widget.Toast.LENGTH_SHORT,
                ).show()
            }
        }
    }

    private fun speak(context: Context, text: String, locale: Locale, rate: String) {
        appContext = context.applicationContext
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
        if (locale.language == "en") lastEnglish = text to rate
        val ok = runCatching {
            // A missing English voice pack must not read the word with a
            // Persian voice or stay silent: stream the pronunciation.
            // setLanguage alone is not proof (see hasEnglishVoice).
            if (locale.language == "en" && !hasEnglishVoice(engine)) {
                speakOnline(text, rate)
                return
            }
            if (locale.language == "en") {
                // Pin a real local English voice when one exists: Samsung
                // engines otherwise report en available and speak silence.
                runCatching {
                    val v = engine.voices
                        ?.filter { it.locale?.language == "en" }
                        ?.sortedBy { it.isNetworkConnectionRequired }
                        ?.firstOrNull()
                    if (v != null) engine.voice = v
                }
            }
            val lang = engine.setLanguage(locale)
            if (lang == TextToSpeech.LANG_MISSING_DATA ||
                lang == TextToSpeech.LANG_NOT_SUPPORTED
            ) {
                if (locale.language == "en") {
                    speakOnline(text, rate)
                    return
                }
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
            // Explicit media stream + full volume: default params can
            // land on a muted notification stream on Samsung devices.
            val params = Bundle().apply {
                putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC)
                putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f)
            }
            engine.speak(spoken, if (flush) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD, params, "kiara")
        }.getOrNull()
        if (ok == TextToSpeech.ERROR && locale.language == "en") {
            speakOnline(text, rate)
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
        stopOnline()
    }

    private fun obtain(context: Context): TextToSpeech? {
        appContext = context.applicationContext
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
                            flush = pending /* spoken online below */
                        }
                        pending = null
                    }
                }
                if (status != TextToSpeech.SUCCESS) {
                    runCatching { engine?.shutdown() }
                    val queued = flush
                    if (queued != null && queued.second.language == "en") {
                        speakOnline(queued.first, queued.third)
                    }
                } else runCatching {
                    engine?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                        override fun onStart(utteranceId: String?) {}
                        override fun onDone(utteranceId: String?) {
                            runCatching { onSpeechOk?.invoke("native") }
                        }
                        @Deprecated("deprecated in API 21")
                        override fun onError(utteranceId: String?) {
                            lastEnglish?.let { speakOnline(it.first, it.second) }
                        }
                        override fun onError(utteranceId: String?, errorCode: Int) {
                            lastEnglish?.let { speakOnline(it.first, it.second) }
                        }
                    })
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
