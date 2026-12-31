package com.kiaraen.app.data.remote

import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.gotrue.auth
import io.github.jan.supabase.postgrest.from
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** One started Telegram link flow (Worker /auth/link/start, mode=link). */
data class TelegramLinkStart(
    val code: String,
    val deepLink: String,
    val fingerprint: String,
    val expiresInSeconds: Long,
)

/** Worker refused / unreachable; [status] is the HTTP code when known. */
class TelegramLinkException(val status: Int, message: String) : IOException(message)

/**
 * Telegram account linking for a SIGNED-IN user — the same deep-link code
 * flow the WebView runs (web/kiara-auth.js signInTelegram('link')):
 *   app → POST {BOT}/auth/link/start {mode:link} + session Bearer
 *   user confirms inside @kiaraENbot (same fingerprint both sides)
 *   app polls POST {BOT}/auth/link/poll {code} → linked | conflict | …
 *
 * Telegram LOGIN (mode=login) is deliberately NOT here: it returns a
 * one-time token_hash that must become a supabase-kt session, and the
 * 2.6.1 gotrue-kt signature for that is unverified in this repo
 * (docs/10) — guessing it would break the build. Link mode needs no
 * session conversion, so the fallback can offer real linking today.
 *
 * BOT_URL: native BuildConfig has no bot field (only the WebView gets
 * KIARA_CFG.bot); this is the same public Worker URL the web code falls
 * back to. It is a public endpoint, not a secret.
 */
class TelegramRemoteDataSource(private val client: SupabaseClient) {

    /** Current telegram_links row, or null when not linked / not migrated. */
    suspend fun pullLink(userId: String): TelegramLinkDto? =
        client.from("telegram_links")
            .select {
                filter { eq("user_id", userId) }
                limit(1)
            }
            .decodeSingleOrNull<TelegramLinkDto>()

    suspend fun startLink(): TelegramLinkStart {
        val token = accessToken()
            ?: throw TelegramLinkException(401, "not-signed-in")
        val json = botApi("/auth/link/start", buildJsonObject { put("mode", "link") }.toString(), token)
        val code = json["code"]?.jsonPrimitive?.content
        val deepLink = json["deep_link"]?.jsonPrimitive?.content
        val fingerprint = json["fingerprint"]?.jsonPrimitive?.content
        if (code.isNullOrBlank() || deepLink.isNullOrBlank() || fingerprint.isNullOrBlank()) {
            throw TelegramLinkException(502, "bad-start-response")
        }
        // The deep link is opened with ACTION_VIEW: only ever hand Android
        // a Telegram link, whatever the Worker response contains
        if (!deepLink.startsWith("https://t.me/") && !deepLink.startsWith("tg://")) {
            throw TelegramLinkException(502, "bad-deep-link")
        }
        val expires = (json["expires_in"]?.jsonPrimitive?.content?.toLongOrNull() ?: 300L)
            .coerceIn(30L, 3600L)
        return TelegramLinkStart(code, deepLink, fingerprint, expires)
    }

    /** @return pending | await_confirm | linked | conflict | expired | … */
    suspend fun pollLink(code: String): String {
        val json = botApi(
            "/auth/link/poll",
            buildJsonObject { put("code", code) }.toString(),
            accessToken = null,
        )
        return json["status"]?.jsonPrimitive?.content ?: "expired"
    }

    /** Detach Telegram (Worker clears D1 + telegram_links row).
     *  @return true when a link actually existed. */
    suspend fun unlink(): Boolean {
        val token = accessToken()
            ?: throw TelegramLinkException(401, "not-signed-in")
        val json = botApi("/auth/link/unlink", "{}", token)
        return json["unlinked"]?.jsonPrimitive?.content == "true"
    }

    private suspend fun accessToken(): String? =
        client.auth.currentSessionOrNull()?.accessToken
            ?: SupabaseProvider.storedSession()?.accessToken

    private suspend fun botApi(
        path: String,
        body: String,
        accessToken: String?,
    ): kotlinx.serialization.json.JsonObject = withContext(Dispatchers.IO) {
        val conn = (URL(BOT_URL + path).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 10_000
            readTimeout = 15_000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            if (accessToken != null) setRequestProperty("Authorization", "Bearer $accessToken")
        }
        try {
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val status = conn.responseCode
            val text = (if (status in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.use { it.readText() }.orEmpty()
            val json = runCatching { Json.parseToJsonElement(text).jsonObject }.getOrNull()
            if (status !in 200..299 || json == null) {
                throw TelegramLinkException(
                    status,
                    json?.get("error")?.jsonPrimitive?.content ?: "HTTP $status",
                )
            }
            json
        } finally {
            conn.disconnect()
        }
    }

    private companion object {
        const val BOT_URL = "https://kiara-vocab-bot.stagmusic4.workers.dev"
    }
}
