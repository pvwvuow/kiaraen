package com.kiaraen.app.data.repository

import com.kiaraen.app.data.local.KiaraDatabase
import com.kiaraen.app.data.local.QuizAttemptEntity
import com.kiaraen.app.data.local.ReviewLogEntity
import com.kiaraen.app.data.local.WordProgressEntity
import com.kiaraen.app.data.remote.ProgressDto
import com.kiaraen.app.data.remote.ProgressRemoteDataSource
import com.kiaraen.app.domain.ReviewMode
import com.kiaraen.app.domain.ReviewResult
import com.kiaraen.app.domain.SrsLite
import com.kiaraen.app.domain.lessonTestPassed
import com.kiaraen.app.domain.mistakesTestPassed
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.util.TimeZone
import java.util.UUID

/**
 * All learning writes happen here: local Room FIRST (offline-first, instant UI),
 * rows flagged pendingSync; SyncEngine pushes them later. The server dedupes
 * retries (client_event_id) and resolves multi-device races (LWW guard).
 *
 * «یادگرفته» gate (v0.7.0): reading a card NEVER grants learned on its own.
 * recordReview keeps un-learned words at "learning" and defers learnedAt;
 * only completeQuiz() — called when the user finishes a quiz to the END —
 * promotes the words answered correctly and clears their mistakes.
 */
class ProgressRepository(
    private val db: KiaraDatabase,
    private val remote: ProgressRemoteDataSource,
) {
    private val dao = db.progressDao()

    /**
     * ALL state writes are confined to one thread: recordReview (per answer)
     * and completeQuiz (at the end) are separate suspend calls that do
     * read-modify-write on the same rows — interleaving them lost promotions
     * under the quiz's per-answer coroutines. One queue makes the gate airtight.
     */
    private val writeDispatcher = Dispatchers.IO.limitedParallelism(1)

    /**
     * One answered card/question → SRS update + append-only event.
     * @return true when this was the word's first logged event today
     * (any mode) — the review coin/XP pay gate. Judged from the log,
     * not lastReviewedAt: the spacing guard freezes lastReviewedAt on
     * an early correct answer, so every repeat the same day still
     * looked like «first review of the day» and farmed review XP/coins
     * up to their daily caps on a single due-but-unspaced card.
     */
    suspend fun recordReview(
        userId: String,
        wordId: Long,
        result: ReviewResult,
        mode: ReviewMode,
        quizRef: String? = null,
        now: Long = System.currentTimeMillis(),
        payXp: Boolean = true,
    ) = withContext(writeDispatcher) {
        val grade = result == ReviewResult.CORRECT || result == ReviewResult.EASY
        val startOfDay = todayDay(now) * 86_400_000L - offsetMs(now)
        val firstEventToday = dao.eventCountSince(userId, wordId, startOfDay) == 0
        val existing = dao.progressOf(userId, wordId)
        val current = existing ?: WordProgressEntity(userId = userId, wordId = wordId)
        /* Spacing guard (web quizAdvance / bot grade): a correct answer
           before one full interval has elapsed since the last review
           must not advance repetitions/interval — re-reading a lesson
           4x in one day farmed reps 1->3->7->mastered. The event and
           counts still record; wrong answers still reset. */
        val spaced = existing?.lastReviewedAt?.let { last ->
            val elapsedDays = todayDay(now) - todayDay(last)
            elapsedDays >= kotlin.math.ceil(current.intervalDays.toDouble()).toLong()
        } ?: true
        val advance = !grade || existing == null ||
            current.repetitions <= 0 || current.intervalDays <= 0f || spaced
        val next = if (!advance) {
            SrsLite.State(current.status, current.easeFactor,
                current.intervalDays, current.repetitions, current.dueAt)
        } else SrsLite.next(
            SrsLite.State(
                status = current.status, easeFactor = current.easeFactor,
                intervalDays = current.intervalDays, repetitions = current.repetitions,
                dueAtEpochMs = current.dueAt,
            ), grade, now,
            )
        }
        // Gate: a word the user never passed in a completed quiz stays
        // "learning" — SRS still schedules it (dueAt/intervals kept), but it
        // never counts as learned and never leaves the learning rotation.
        val alreadyLearned = current.learnedAt != null
        val status = if (!alreadyLearned && next.status != "learning") "learning" else next.status
        dao.upsertProgress(
            listOf(
                current.copy(
                    status = status,
                    easeFactor = next.easeFactor,
                    intervalDays = next.intervalDays,
                    repetitions = next.repetitions,
                    dueAt = next.dueAtEpochMs,
                    correctCount = current.correctCount + if (grade) 1 else 0,
                    wrongCount = current.wrongCount + if (grade) 0 else 1,
                    // a spacing-blocked grade must not restart the
                    // elapsed clock, or daily early grades block forever
                    lastReviewedAt = if (advance) now else current.lastReviewedAt,
                    learnedAt = current.learnedAt,   // only completeQuiz() sets it
                    clientUpdatedAt = now,
                    pendingSync = true,
                ),
            ),
        )
        dao.insertReviewLog(
            ReviewLogEntity(
                userId = userId, wordId = wordId,
                result = result.name.lowercase(), mode = mode.name.lowercase(),
                quizRef = quizRef,
                // Quiz answers pass payXp=false: web pays quiz XP only on
                // completion (hearts-out = abandoned = 0), via awardQuizXp.
                xp = if (!payXp) 0 else xpAward(mode, grade, isNewWord = existing == null,
                    firstEventToday = firstEventToday, userId = userId, now = now),
                clientEventId = UUID.randomUUID().toString(), createdAt = now,
            ),
        )
        // every wrong answer — flashcard «یادآوری», review «فردا», quiz ✗ — lands
        // in the ONE mistakes list (اشتباهات رو یک جا بنویس).
        if (!grade) dao.recordMistake(userId, wordId, now)
        dao.recomputeLocalStats(userId, todayDay(now), offsetMs(now))
        firstEventToday
    }

    suspend fun recordQuizAttempt(
        userId: String, quizRef: String, score: Int, total: Int, durationMs: Long,
        now: Long = System.currentTimeMillis(),
    ) = withContext(writeDispatcher) {
        dao.insertQuizAttempt(
            QuizAttemptEntity(
                userId = userId, quizRef = quizRef, score = score, total = total,
                durationMs = durationMs, clientEventId = UUID.randomUUID().toString(), createdAt = now,
            ),
        )
        dao.recomputeLocalStats(userId, todayDay(now), offsetMs(now))
    }

    /**
     * The quiz gate — called ONCE when a quiz is completed to the end
     * («آزمون رو کامل زد»). Correct answers:
     *   • promote the word to learned (learnedAt set, status review/mastered
     *     per the repetitions the SRS already counted),
     *   • clear its mistake row (the mistake is fixed).
     * Wrong answers were already recorded by recordReview — they stay in
     * اشتباهات for «مرور اشتباهات». An ABANDONED quiz (hearts ran out) never
     * calls this → nothing is added to learned.
     *
     * @return the number of words that became «یادگرفته» right now.
     */
    suspend fun completeQuiz(
        userId: String,
        correctWordIds: List<Long>,
        now: Long = System.currentTimeMillis(),
    ): Int = withContext(writeDispatcher) {
        // Blocker check INSIDE the write queue: outside it, a lesson pass
        // recorded between the check and the forgive let an ordinary quiz
        // clear a tick-blocker only the mistakes test may forgive.
        val forgive = correctWordIds.distinct().filter { !dao.isTickBlocker(userId, it) }
        completeQuizLocked(userId, correctWordIds, forgive, now)
    }

    /**
     * Canonical unit test (web/bot): 10 questions, pass at 7+, hearts never
     * gate it. First pass promotes the WHOLE unit and forgives its mistakes
     * (✅⭐); a re-pass promotes but must not forgive a later tick-blocker;
     * a fail promotes only correct answers and leaves ❌.
     * [wasPassed] is captured before this attempt is recorded.
     */
    suspend fun completeLessonQuiz(
        userId: String,
        unitWordIds: List<Long>,
        correctWordIds: List<Long>,
        score: Int,
        total: Int,
        wasPassed: Boolean,
        now: Long = System.currentTimeMillis(),
    ): Int {
        val pass = lessonTestPassed(score, total)
        return withContext(writeDispatcher) { completeQuizLocked(
            userId,
            promoteIds = if (pass) unitWordIds else correctWordIds,
            forgiveIds = if (pass && !wasPassed) unitWordIds else emptyList(),
            now = now,
        ) }
    }

    /**
     * Mistakes test: pass at 70%+ forgives/promotes exactly the tested
     * words (the only way a blocked ✅⭐ returns); a fail forgives nothing.
     */
    suspend fun completeMistakesQuiz(
        userId: String,
        targetWordIds: List<Long>,
        score: Int,
        total: Int,
        now: Long = System.currentTimeMillis(),
    ): Int = if (mistakesTestPassed(score, total)) {
        withContext(writeDispatcher) {
            completeQuizLocked(userId, targetWordIds, targetWordIds, now)
        }
    } else 0

    /** Caller must already hold [writeDispatcher]. */
    private suspend fun completeQuizLocked(
        userId: String,
        promoteIds: List<Long>,
        forgiveIds: List<Long>,
        now: Long,
    ): Int {
        var promoted = 0
        for (wordId in promoteIds.distinct()) {
            // fallback row: a fast completion must not depend on the per-answer
            // write having landed first (the dispatcher orders them anyway)
            val current = dao.progressOf(userId, wordId)
                ?: WordProgressEntity(userId = userId, wordId = wordId)
            if (current.learnedAt != null) continue          // already learned
            dao.upsertProgress(
                listOf(
                    current.copy(
                        status = if (current.repetitions >= MASTERED_REPS) "mastered" else "review",
                        learnedAt = now,
                        clientUpdatedAt = now,
                        pendingSync = true,
                    ),
                ),
            )
            promoted++
        }
        forgiveIds.distinct().forEach { dao.resolveMistake(userId, it) }
        dao.recomputeLocalStats(userId, todayDay(now), offsetMs(now))
        promoted
    }

    /**
     * Quiz XP, paid ONCE when a quiz/test is completed to the end:
     * +5 per correct answer, capped at 50/day (web quizXpAward). An
     * abandoned ordinary quiz (hearts out) never calls this → 0 XP,
     * exactly like web onQuizDone pays=false. Recorded as one quiz-mode
     * event on a correct word so it syncs and sums into totalXp.
     * @return XP actually paid (after the daily cap).
     */
    suspend fun awardQuizXp(
        userId: String,
        score: Int,
        quizRef: String,
        correctWordIds: List<Long>,
        now: Long = System.currentTimeMillis(),
    ): Int = withContext(writeDispatcher) {
        val wordId = correctWordIds.firstOrNull() ?: return@withContext 0
        if (score <= 0) return@withContext 0
        val startOfDay = todayDay(now) * 86_400_000L - offsetMs(now)
        val paidToday = dao.quizXpSince(userId, startOfDay)
        val award = minOf(score * XP_QUIZ_CORRECT, (QUIZ_XP_CAP - paidToday).coerceAtLeast(0))
        if (award <= 0) return@withContext 0
        dao.insertReviewLog(
            ReviewLogEntity(
                userId = userId, wordId = wordId,
                result = "correct", mode = "quiz", quizRef = quizRef,
                xp = award, clientEventId = UUID.randomUUID().toString(), createdAt = now,
            ),
        )
        dao.recomputeLocalStats(userId, todayDay(now), offsetMs(now))
        award
    }

    /**
     * Rebuild the stats cache from local facts — screens call this on open
     * so a streak from days ago decays instead of displaying forever
     * (recompute only ran on writes before).
     */
    suspend fun refreshStats(userId: String) = withContext(writeDispatcher) {
        val now = System.currentTimeMillis()
        dao.recomputeLocalStats(userId, todayDay(now), offsetMs(now))
    }

    suspend fun dueQueue(userId: String, limit: Int = 20): List<WordProgressEntity> =
        dao.dueQueue(userId, System.currentTimeMillis(), limit)

    suspend fun dueCountOnce(userId: String): Int =
        dao.dueCount(userId, System.currentTimeMillis()).first()

    /**
     * Merge a pulled row set (other device's writes) into local state by
     * Last-Write-Wins on clientUpdatedAt. Pure logic → unit tested.
     */
    /* Merges run on the same single write queue as recordReview: the LWW
       read-check-upsert must not interleave with a just-recorded answer,
       or the pull overwrites it with the older remote row. */
    suspend fun mergePulledProgress(userId: String, pulled: List<ProgressDto>) =
        withContext(writeDispatcher) {
        val rows = pulled.map { dto ->
            Triple(dto, toEpoch(dto.clientUpdatedAt), toEpoch(dto.dueAt))
        }
        val winners = rows.mapNotNull { (dto, clientUpdated, due) ->
            val local = dao.progressOf(userId, dto.wordId)
            if (local != null && !com.kiaraen.app.domain.SyncRules.remoteWins(local.clientUpdatedAt, clientUpdated)) {
                return@mapNotNull null
            }
            WordProgressEntity(
                userId = userId, wordId = dto.wordId, status = dto.status,
                familiarity = dto.familiarity, correctCount = dto.correctCount,
                wrongCount = dto.wrongCount, easeFactor = dto.easeFactor,
                intervalDays = dto.intervalDays, repetitions = dto.repetitions,
                dueAt = due, lastReviewedAt = dto.lastReviewedAt?.let(::toEpoch),
                learnedAt = dto.learnedAt?.let(::toEpoch), source = dto.source,
                clientUpdatedAt = clientUpdated, pendingSync = false,
            )
        }
        if (winners.isNotEmpty()) dao.upsertProgress(winners)
    }

    suspend fun mergePulledStats(userId: String, stats: com.kiaraen.app.data.remote.UserStatsDto?) =
        withContext(writeDispatcher) {
        if (stats == null) return@withContext
        /* Max-merge, never overwrite: pull also runs after a failed push,
           so a stale server row must not regress newer local counters.
           last_activity_date is a plain date — map it to the epoch day. */
        val local = dao.statsOnce(userId)
        val remoteDay = stats.lastActivityDate?.let {
            runCatching { LocalDate.parse(it).toEpochDay() }.getOrNull()
        }
        dao.upsertStats(
            com.kiaraen.app.data.local.UserStatsEntity(
                userId = userId,
                totalReviews = maxOf(local?.totalReviews ?: 0, stats.totalReviews),
                totalCorrect = maxOf(local?.totalCorrect ?: 0, stats.totalCorrect),
                totalLearned = maxOf(local?.totalLearned ?: 0, stats.totalLearned),
                totalMastered = maxOf(local?.totalMastered ?: 0, stats.totalMastered),
                /* Streak is time-sensitive, NOT monotonic: max-merge
                   resurrected a month-old server streak forever. Take the
                   side whose last activity is fresher (ties → local). */
                currentStreak = if ((remoteDay ?: Long.MIN_VALUE) > (local?.lastActivityDay ?: Long.MIN_VALUE)) {
                    stats.currentStreak
                } else {
                    local?.currentStreak ?: 0
                },
                longestStreak = maxOf(local?.longestStreak ?: 0, stats.longestStreak),
                lastActivityDay = listOfNotNull(local?.lastActivityDay, remoteDay).maxOrNull(),
                totalXp = maxOf(local?.totalXp ?: 0, stats.totalXp),
                totalQuizAttempts = maxOf(local?.totalQuizAttempts ?: 0, stats.totalQuizAttempts),
            ),
        )
    }

    /** Pulled lesson attempts restore ✅⭐/❌ on a fresh device. */
    suspend fun mergePulledLessonAttempts(
        userId: String,
        pulled: List<com.kiaraen.app.data.remote.QuizAttemptDto>,
    ) = withContext(writeDispatcher) {
        pulled.forEach { dto ->
            dao.insertQuizAttempt(
                QuizAttemptEntity(
                    userId = userId, quizRef = dto.quizRef, score = dto.score,
                    total = dto.total, durationMs = dto.durationMs,
                    clientEventId = dto.clientEventId,
                    createdAt = toEpoch(dto.createdAt), pendingSync = false,
                ),
            )
        }
    }

    suspend fun clearUserData(userId: String) =
        withContext(writeDispatcher) { dao.clearUserData(userId) }

    /**
     * Guest → account hand-off (idempotent): everything the user learned while
     * offline under the "local" id is re-owned by the real account, keeping the
     * pendingSync flags so the very next sync pushes it to Supabase.
     */
    suspend fun linkLocalData(userId: String) =
        withContext(writeDispatcher) { dao.migrateLocalData(userId) }

    /* ── helpers ───────────────────────────────────────────────────────────────────── */

    /* PostgREST returns timestamptz as «2026-12-26T10:00:00+00:00», which
       Instant.parse rejects (it only accepts «Z») — every pulled timestamp
       silently became epoch 0, so LWW never accepted remote updates and a
       fresh device got everything due immediately with learnedAt=1970. */
    private fun toEpoch(iso: String): Long =
        runCatching { OffsetDateTime.parse(iso).toInstant().toEpochMilli() }
            .recoverCatching { Instant.parse(iso).toEpochMilli() }
            .getOrElse { 0L }

    /** Device UTC offset (DST-aware) — Tehran is +3:30, so UTC days were wrong. */
    private fun offsetMs(now: Long): Long = TimeZone.getDefault().getOffset(now).toLong()

    private fun todayDay(now: Long): Long = (now + offsetMs(now)) / 86_400_000L

    /**
     * XP exactly as the web/bot economy (kiara-live.js): learn pays +10 only
     * for a word seen for the first time, review pays +10/«again» +2 only on
     * the word's first review of the day, quiz pays +5 per correct answer
     * (wrong = 0) capped at 50 XP/day. The old flat 10/2 for every tap let
     * the fallback farm XP the web side never grants.
     */
    private suspend fun xpAward(
        mode: ReviewMode,
        grade: Boolean,
        isNewWord: Boolean,
        firstEventToday: Boolean,
        userId: String,
        now: Long,
    ): Int = when (mode) {
        ReviewMode.QUIZ -> {
            if (!grade) 0
            else {
                val startOfDay = todayDay(now) * 86_400_000L - offsetMs(now)
                val paidToday = dao.quizXpSince(userId, startOfDay)
                minOf(XP_QUIZ_CORRECT, (QUIZ_XP_CAP - paidToday).coerceAtLeast(0))
            }
        }
        ReviewMode.FLASHCARD -> {
            /* Web onLearn: learn pay capped at one 20-word unit/day —
               clicking through collections otherwise farms XP. */
            if (!grade || !isNewWord) 0
            else {
                val startOfDay = todayDay(now) * 86_400_000L - offsetMs(now)
                val paidToday = dao.paidCountSince(userId, "flashcard", startOfDay)
                if (paidToday >= LEARN_PAY_CAP) 0 else XP_CORRECT
            }
        }
        else -> {
            if (!firstEventToday) 0
            else {
                /* Web reviewAward: review XP capped at 400/day. */
                val startOfDay = todayDay(now) * 86_400_000L - offsetMs(now)
                val paidToday = dao.modeXpSince(userId, mode.name.lowercase(), startOfDay)
                minOf(
                    if (grade) XP_CORRECT else XP_WRONG,
                    (REVIEW_XP_CAP - paidToday).coerceAtLeast(0),
                )
            }
        }
    }

    companion object {
        const val XP_CORRECT = 10
        const val XP_WRONG = 2
        const val XP_QUIZ_CORRECT = 5
        const val QUIZ_XP_CAP = 50
        const val LEARN_PAY_CAP = 20    // new words/day (web LESSON)
        const val REVIEW_XP_CAP = 400   // web REVIEW_XP_CAP
        const val MASTERED_REPS = 4   // SrsLite contract: 4 correct → mastered
    }
}
