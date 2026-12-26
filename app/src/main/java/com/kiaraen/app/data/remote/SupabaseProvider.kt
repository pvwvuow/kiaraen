package com.kiaraen.app.data.remote

import android.content.Context
import com.kiaraen.app.BuildConfig
import com.russhwolf.settings.SharedPreferencesSettings
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.gotrue.Auth
import io.github.jan.supabase.gotrue.FlowType
import io.github.jan.supabase.gotrue.SettingsCodeVerifierCache
import io.github.jan.supabase.gotrue.SettingsSessionManager
import io.github.jan.supabase.gotrue.user.UserSession
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.storage.Storage
import io.ktor.client.engine.android.Android

/**
 * Single Supabase client. Only the anon (publishable) key is used here —
 * real security is enforced server-side by RLS (supabase/migrations/00003).
 * The service_role key NEVER reaches this file or the repo.
 *
 * The app is BUILDABLE and RUNNABLE without keys: when SUPABASE_URL is empty
 * the app switches to guest/offline mode instead of crashing:
 *   - [isConfigured] is the single switch every network path checks first
 *   - [client] then points to a harmless placeholder URL that is never called
 *
 * ⚠️ Session storage: supabase-kt 2.x's default SettingsSessionManager builds
 * a no-arg multiplatform `Settings()` which cannot obtain an Android Context
 * inside a plain Kotlin object and throws IllegalStateException at client
 * creation (= crash on every launch). We therefore wire an explicit
 * SharedPreferences-backed manager with our application context — the exact
 * fix recommended by supabase-kt's "Session Saving" wiki page.
 *
 * ⚠️ HTTP engine: set explicitly instead of ktor's ServiceLoader discovery,
 * which is fragile in R8-minified release builds.
 */
object SupabaseProvider {

    @Volatile private var appContext: Context? = null
    @Volatile private var sessionStore: SettingsSessionManager? = null

    /** Must run before anything touches [client] (called in Application.onCreate). */
    fun init(context: Context) {
        appContext = context.applicationContext
    }

    val url: String = BuildConfig.SUPABASE_URL.trim().trimEnd('/')
    val anonKey: String = BuildConfig.SUPABASE_ANON_KEY.trim()

    val isConfigured: Boolean = url.startsWith("http") && anonKey.isNotBlank()

    val client: SupabaseClient by lazy {
        val ctx = appContext
            ?: error("SupabaseProvider.init(context) was not called before client access")
        createSupabaseClient(
            supabaseUrl = if (isConfigured) url else "https://placeholder.supabase.invalid",
            supabaseKey = if (isConfigured) anonKey else "placeholder-anon-key",
        ) {
            httpEngine = Android.create()
            install(Auth) {
                // both the session manager AND the PKCE code-verifier cache
                // default to a no-arg Settings() that cannot obtain a Context
                // on Android — wire both explicitly to SharedPreferences.
                val settings = SharedPreferencesSettings(
                    ctx.getSharedPreferences("kiara_session", Context.MODE_PRIVATE),
                )
                val manager = SettingsSessionManager(settings)
                sessionStore = manager
                sessionManager = manager
                codeVerifierCache = SettingsCodeVerifierCache(settings)
                // Google OAuth (native fallback UI): PKCE + deeplink return.
                // The web UI runs its own PKCE against kiaraen://auth/callback.
                flowType = FlowType.PKCE
                scheme = "kiaraen"
                host = "auth"
            }
            install(Postgrest)
            install(Storage)
        }
    }

    /**
     * The session persisted on this device, even while supabase-kt has not
     * (yet) marked it Authenticated — cold start, or offline when the token
     * refresh failed. Lets a signed-in user keep using their own data offline.
     */
    suspend fun storedSession(): UserSession? {
        if (!isConfigured) return null
        val session = runCatching { sessionStore?.loadSession() }.getOrNull() ?: return null
        // an expired access token must not keep presenting as signed-in
        // forever when refresh keeps failing (offline/revoked): identity
        // falls back to guest/local until a real session is restored.
        return session.takeIf { jwtNotExpired(it.accessToken) }
    }

    /** exp claim check without trusting the token for anything else. */
    private fun jwtNotExpired(token: String): Boolean = runCatching {
        val payload = token.split(".").getOrNull(1) ?: return false
        val json = String(
            android.util.Base64.decode(
                payload, android.util.Base64.URL_SAFE or android.util.Base64.NO_PADDING,
            ),
            Charsets.UTF_8,
        )
        val exp = Regex("\"exp\"\\s*:\\s*(\\d+)").find(json)
            ?.groupValues?.get(1)?.toLongOrNull() ?: return false
        exp > System.currentTimeMillis() / 1000
    }.getOrDefault(false)
}
