package com.kiaraen.app.data.repository

import com.kiaraen.app.data.remote.AuthRemoteDataSource
import com.kiaraen.app.data.remote.SupabaseProvider
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.gotrue.SessionStatus
import io.github.jan.supabase.gotrue.auth
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull

/** Raised when an auth action is attempted while no Supabase keys are wired in. */
class NotConfiguredException :
    IllegalStateException("supabase-not-configured")

/**
 * Thin auth facade. The ViewModel layer sees only this class, so swapping the
 * backend (or adding anonymous sessions later) never touches the UI.
 * Every network path first checks [SupabaseProvider.isConfigured] so the app
 * stays fully usable (guest/offline mode) in key-less builds.
 */
class AuthRepository(private val client: SupabaseClient) {

    private val remote = AuthRemoteDataSource(client)
    private val telegram = com.kiaraen.app.data.remote.TelegramRemoteDataSource(client)

    /** Cold-start only: reading sessionStatus touches the client lazily. */
    val sessionChanges by lazy { client.auth.sessionStatus }

    /**
     * Cold start: supabase-kt loads the stored session ASYNCHRONOUSLY, so an
     * immediate currentSessionOrNull() returns null for a signed-in user.
     * Wait (bounded) until loading from storage has finished.
     */
    suspend fun restoreSession(): String? {
        if (!SupabaseProvider.isConfigured) return null
        withTimeoutOrNull(SESSION_LOAD_TIMEOUT_MS) {
            client.auth.sessionStatus.first { it !is SessionStatus.LoadingFromStorage }
        }
        return currentUserId()
    }

    suspend fun signUp(email: String, password: String, displayName: String?): Result<Unit> =
        guarded { remote.signUp(email, password, displayName) }

    suspend fun signIn(email: String, password: String): Result<Unit> =
        guarded { remote.signIn(email, password) }

    suspend fun signInWithGoogle(): Result<Unit> =
        guarded { remote.signInWithGoogle() }

    suspend fun resetPassword(email: String): Result<Unit> =
        guarded { remote.resetPassword(email) }

    suspend fun updatePassword(newPassword: String): Result<Unit> =
        guarded { remote.updatePassword(newPassword) }

    suspend fun signOut(): Result<Unit> = guarded { remote.signOut() }

    suspend fun deleteAccount(): Result<Unit> = guarded { remote.deleteAccount() }

    /** profiles row (name/goal) — null when signed out or not configured. */
    suspend fun pullProfile(): com.kiaraen.app.data.remote.ProfileDto? {
        if (!SupabaseProvider.isConfigured) return null
        val uid = remote.currentUserId() ?: return null
        return try {
            remote.pullProfile(uid)
        } catch (c: kotlinx.coroutines.CancellationException) {
            throw c
        } catch (t: Throwable) {
            null
        }
    }

    /** Best-effort profiles push; local prefs stay the offline source.
        @return true only when the server row was actually written. */
    suspend fun pushProfile(displayName: String?, dailyGoal: Int?): Boolean {
        if (!SupabaseProvider.isConfigured) return false
        val uid = remote.currentUserId() ?: return false
        return try {
            remote.pushProfile(uid, displayName, dailyGoal)
            true
        } catch (c: kotlinx.coroutines.CancellationException) {
            throw c
        } catch (t: Throwable) {
            false
        }
    }

    /* ── Telegram linking (signed-in only; login stays WebView — docs/10) ── */

    /** Linked Telegram row, or null when unlinked / signed out / offline. */
    suspend fun telegramLink(): com.kiaraen.app.data.remote.TelegramLinkDto? {
        if (!SupabaseProvider.isConfigured) return null
        val uid = remote.currentUserId() ?: return null
        return try {
            telegram.pullLink(uid)
        } catch (c: kotlinx.coroutines.CancellationException) {
            throw c
        } catch (t: Throwable) {
            null
        }
    }

    suspend fun startTelegramLink():
        Result<com.kiaraen.app.data.remote.TelegramLinkStart> =
        if (!SupabaseProvider.isConfigured) Result.failure(NotConfiguredException())
        else try {
            Result.success(telegram.startLink())
        } catch (c: kotlinx.coroutines.CancellationException) {
            throw c
        } catch (t: Throwable) {
            Result.failure(t)
        }

    /** Detach Telegram from this account. */
    suspend fun unlinkTelegram(): Result<Boolean> =
        if (!SupabaseProvider.isConfigured) Result.failure(NotConfiguredException())
        else try {
            Result.success(telegram.unlink())
        } catch (c: kotlinx.coroutines.CancellationException) {
            throw c
        } catch (t: Throwable) {
            Result.failure(t)
        }

    /** Poll one link code → linked | conflict | pending | expired | … */
    suspend fun pollTelegramLink(code: String): Result<String> =
        if (!SupabaseProvider.isConfigured) Result.failure(NotConfiguredException())
        else try {
            Result.success(telegram.pollLink(code))
        } catch (c: kotlinx.coroutines.CancellationException) {
            throw c
        } catch (t: Throwable) {
            Result.failure(t)
        }

    suspend fun currentUserId(): String? =
        if (SupabaseProvider.isConfigured) remote.currentUserId() else null

    suspend fun userEmail(): String? =
        if (SupabaseProvider.isConfigured) remote.userEmail() else null

    private inline fun guarded(block: () -> Unit): Result<Unit> =
        if (!SupabaseProvider.isConfigured) Result.failure(NotConfiguredException())
        else try {
            block()
            Result.success(Unit)
        } catch (c: kotlinx.coroutines.CancellationException) {
            throw c // leaving the screen is not an auth failure to display
        } catch (t: Throwable) {
            Result.failure(t)
        }

    private companion object {
        const val SESSION_LOAD_TIMEOUT_MS = 4_000L
    }
}
