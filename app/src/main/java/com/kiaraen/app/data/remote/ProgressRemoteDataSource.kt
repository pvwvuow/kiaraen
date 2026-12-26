package com.kiaraen.app.data.remote

import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.query.Order

/**
 * Progress push/pull. All requests carry the user's JWT automatically
 * (GoTrue plugin) → PostgREST enforces RLS; a client can only ever touch
 * its own rows even if the code tried otherwise.
 */
class ProgressRemoteDataSource(private val client: SupabaseClient) {

    suspend fun pushProgress(rows: List<ProgressDto>) {
        if (rows.isEmpty()) return
        client.from("user_word_progress")
            .upsert(rows, onConflict = "user_id,word_id")
    }

    suspend fun pushReviewLogs(rows: List<ReviewLogDto>) {
        if (rows.isEmpty()) return
        // ignoreDuplicates → a retried batch with the same client_event_id is a no-op
        client.from("review_log").upsert(rows, onConflict = "user_id,client_event_id", ignoreDuplicates = true)
    }

    suspend fun pushQuizAttempts(rows: List<QuizAttemptDto>) {
        if (rows.isEmpty()) return
        client.from("quiz_attempts").upsert(rows, onConflict = "user_id,client_event_id", ignoreDuplicates = true)
    }

    /* PostgREST caps every response at max_rows=1000 with no hint that more
       exist — page with a stable order until a short page comes back, or a
       user past 1000 progressed words silently loses the rest on a new
       device (the pack has 7,531 words). */
    suspend fun pullProgress(userId: String): List<ProgressDto> {
        val all = mutableListOf<ProgressDto>()
        var from = 0L
        while (true) {
            val page = client.from("user_word_progress")
                .select {
                    filter { eq("user_id", userId) }
                    order("word_id", Order.ASCENDING)
                    range(from, from + PAGE - 1)
                }
                .decodeList<ProgressDto>()
            all += page
            if (page.size < PAGE) break
            from += PAGE
        }
        return all
    }

    private companion object { const val PAGE = 1000 }

    /* Only lesson attempts are pulled: they are the tick truth on a fresh
       device (ordinary attempts stay push-only history). */
    suspend fun pullLessonAttempts(userId: String): List<QuizAttemptDto> {
        val all = mutableListOf<QuizAttemptDto>()
        var from = 0L
        while (true) {
            val page = client.from("quiz_attempts")
                .select {
                    filter {
                        eq("user_id", userId)
                        like("quiz_ref", "lesson:%")
                    }
                    order("created_at", Order.ASCENDING)
                    range(from, from + PAGE - 1)
                }
                .decodeList<QuizAttemptDto>()
            all += page
            if (page.size < PAGE) break
            from += PAGE
        }
        return all
    }

    suspend fun pullStats(userId: String): UserStatsDto? =
        client.from("user_stats")
            .select { filter { eq("user_id", userId) }; limit(1) }
            .decodeSingleOrNull<UserStatsDto>()
}
