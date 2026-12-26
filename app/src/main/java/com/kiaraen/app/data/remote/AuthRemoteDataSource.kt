package com.kiaraen.app.data.remote

import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.gotrue.auth
import io.github.jan.supabase.gotrue.providers.Google
import io.github.jan.supabase.gotrue.providers.builtin.Email
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.rpc
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Auth via Supabase GoTrue. Passwords never touch our database — they are
 * handled (hashed) entirely by the Supabase Auth service.
 */
class AuthRemoteDataSource(private val client: SupabaseClient) {

    suspend fun signUp(email: String, password: String, displayName: String?) {
        client.auth.signUpWith(Email) {
            this.email = email
            this.password = password
            if (!displayName.isNullOrBlank()) {
                data = buildJsonObject { put("display_name", displayName) }
            }
        }
    }

    suspend fun signIn(email: String, password: String) {
        client.auth.signInWith(Email) {
            this.email = email
            this.password = password
        }
    }

    /**
     * Google sign-in via the Supabase OAuth provider. Opens the system
     * browser (Custom Tab); the result returns through the kiaraen://auth
     * deeplink, handled in MainActivity. Requires the Google provider to
     * be enabled in the Supabase dashboard (docs/10).
     */
    suspend fun signInWithGoogle() {
        client.auth.signInWith(Google)
    }

    /**
     * Sends the "reset your password" email. No explicit redirectUrl:
     * supabase-kt defaults to the configured deeplink (kiaraen://auth,
     * allowlisted in Supabase) and PKCE is on, so the emailed code only
     * works on this phone. The link signs the user in; AuthScreen then
     * forces the set-new-password step (see updatePassword).
     */
    suspend fun resetPassword(email: String) {
        client.auth.resetPasswordForEmail(email)
    }

    /** Sets a new password for the signed-in (recovery) session. */
    suspend fun updatePassword(newPassword: String) {
        client.auth.modifyUser {
            password = newPassword
        }
    }

    /**
     * Server sign-out needs the network. Offline it used to fail and keep the
     * session → the auth gate restored it and the user could never leave the
     * account. Fall back to dropping the local session.
     */
    suspend fun signOut() {
        try {
            client.auth.signOut()
        } catch (c: CancellationException) {
            throw c
        } catch (t: Throwable) {
            client.auth.clearSession()
        }
    }

    /**
     * In-app account deletion (market requirement). The client cannot call
     * the Admin API, so this runs the delete_own_account RPC (migration
     * 00008): it deletes exactly the caller's auth.users row and every
     * user table cascades from it. Fails honestly until 00008 is applied.
     */
    suspend fun deleteAccount() {
        client.postgrest.rpc("delete_own_account")
        runCatching { client.auth.clearSession() }
    }

    /**
     * Profile sync with public.profiles — the same row the WebView patches
     * (kiara-auth.js patchProfileRow/pullProfileRow): display_name +
     * daily_goal. RLS limits both directions to the caller's own row; the
     * row itself is created by the signup trigger, never by the client.
     * Avatar choice stays local (profiles.avatar_url is a URL, not an index).
     */
    suspend fun pullProfile(userId: String): ProfileDto? =
        client.from("profiles")
            .select {
                filter { eq("id", userId) }
                limit(1)
            }
            .decodeSingleOrNull<ProfileDto>()

    suspend fun pushProfile(userId: String, displayName: String?, dailyGoal: Int?) {
        val fields = buildJsonObject {
            if (!displayName.isNullOrBlank()) put("display_name", displayName.trim().take(60))
            if (dailyGoal != null && dailyGoal in 1..200) put("daily_goal", dailyGoal)
        }
        if (fields.isEmpty()) return
        client.from("profiles").update(fields) {
            filter { eq("id", userId) }
        }
    }

    suspend fun currentUserId(): String? =
        client.auth.currentSessionOrNull()?.user?.id
            ?: SupabaseProvider.storedSession()?.user?.id

    suspend fun userEmail(): String? =
        client.auth.currentSessionOrNull()?.user?.email
            ?: SupabaseProvider.storedSession()?.user?.email

    suspend fun isSignedIn(): Boolean = currentUserId() != null
}
