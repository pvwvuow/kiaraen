package com.kiaraen.app.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Dao
interface ProgressDao {

    // ── word progress (STATE) ────────────────────────────────────────────────
    @Upsert
    suspend fun upsertProgress(items: List<WordProgressEntity>)

    @Query("SELECT * FROM word_progress WHERE userId = :userId AND wordId = :wordId")
    suspend fun progressOf(userId: String, wordId: Long): WordProgressEntity?

    @Query("SELECT * FROM word_progress WHERE userId = :userId AND status != 'new' AND dueAt <= :now ORDER BY dueAt LIMIT :limit")
    suspend fun dueQueue(userId: String, now: Long, limit: Int): List<WordProgressEntity>

    @Query("SELECT COUNT(*) FROM word_progress WHERE userId = :userId AND status != 'new' AND dueAt <= :now")
    fun dueCount(userId: String, now: Long): Flow<Int>

    @Query("SELECT COUNT(*) FROM word_progress WHERE userId = :userId AND status IN ('review','mastered') AND learnedAt IS NOT NULL")
    fun learnedCount(userId: String): Flow<Int>

    @Query("SELECT * FROM word_progress WHERE userId = :userId AND pendingSync = 1 LIMIT :limit")
    suspend fun pendingProgress(userId: String, limit: Int): List<WordProgressEntity>

    /* Only rows untouched since the pushed snapshot: an answer recorded
       while the push was in flight bumps clientUpdatedAt and must stay
       pending, or it would never reach the server. */
    @Query(
        "UPDATE word_progress SET pendingSync = 0 WHERE userId = :userId " +
            "AND wordId = :wordId AND clientUpdatedAt = :clientUpdatedAt",
    )
    suspend fun markProgressSynced(userId: String, wordId: Long, clientUpdatedAt: Long)

    @Query("SELECT * FROM word_progress WHERE userId = :userId")
    suspend fun allProgress(userId: String): List<WordProgressEntity>

    // ── review events ────────────────────────────────────────────────────────
    @Insert(onConflict = OnConflictStrategy.IGNORE)   // unique clientEventId fence
    suspend fun insertReviewLog(item: ReviewLogEntity): Long

    // User-scoped: another account's offline events must never be pushed
    // (and re-attributed) under whoever signs in next on this device.
    @Query("SELECT * FROM review_log WHERE userId = :userId AND pendingSync = 1 ORDER BY id LIMIT :limit")
    suspend fun pendingReviewLogs(userId: String, limit: Int): List<ReviewLogEntity>

    @Query("UPDATE review_log SET pendingSync = 0 WHERE userId = :userId AND id IN (:ids)")
    suspend fun markReviewLogsSynced(userId: String, ids: List<Long>)

    @Query("DELETE FROM review_log WHERE pendingSync = 0 AND createdAt < :before")
    suspend fun pruneSyncedReviewLogs(before: Long)

    /** Distinct LOCAL days (device UTC offset applied) — streaks follow the user's clock. */
    @Query("SELECT DISTINCT (createdAt + :offsetMs) / 86400000 AS day FROM review_log WHERE userId = :userId")
    suspend fun activeDays(userId: String, offsetMs: Long): List<Long>

    /** Reviews per local day — the «فعالیت این هفته» chart. */
    @Query(
        "SELECT (createdAt + :offsetMs) / 86400000 AS day, COUNT(*) AS cnt " +
            "FROM review_log WHERE userId = :userId GROUP BY day",
    )
    suspend fun reviewCountsByDay(userId: String, offsetMs: Long): List<ReviewDayCount>

    /**
     * Daily-goal credit per local day — web goalCheck() counts day().l +
     * day().r ONLY: a NEW word read «بلدم» (first-ever logged event,
     * flashcard correct) plus the first review
     * of a word that day (manual, nothing earlier that day). Quiz answers
     * and repeat taps used to count here via reviewCountsByDay, so a 10Q
     * quiz + one card paid the 12 goal coins web never grants.
     */
    @Query(
        "SELECT day, COUNT(*) AS cnt FROM (" +
            "SELECT (r.createdAt + :offsetMs) / 86400000 AS day FROM review_log r " +
            "WHERE r.userId = :userId AND (" +
            "(r.mode = 'flashcard' AND r.result IN ('correct', 'easy') " +
            "AND NOT EXISTS (SELECT 1 FROM review_log e WHERE e.userId = r.userId " +
            "AND e.wordId = r.wordId AND e.id < r.id)) " +
            "OR (r.mode = 'manual' " +
            "AND NOT EXISTS (SELECT 1 FROM review_log e WHERE e.userId = r.userId " +
            "AND e.wordId = r.wordId AND e.id < r.id " +
            "AND (e.createdAt + :offsetMs) / 86400000 = (r.createdAt + :offsetMs) / 86400000))" +
            ")) GROUP BY day",
    )
    suspend fun goalCountsByDay(userId: String, offsetMs: Long): List<ReviewDayCount>

    @Query("SELECT COALESCE(SUM(xp), 0) FROM review_log WHERE userId = :userId")
    suspend fun totalXp(userId: String): Int

    /** Quiz XP already paid today — the web/bot 50/day cap (QUIZ_XP_CAP). */
    @Query(
        "SELECT COALESCE(SUM(xp), 0) FROM review_log " +
            "WHERE userId = :userId AND mode = 'quiz' AND createdAt >= :sinceMs",
    )
    suspend fun quizXpSince(userId: String, sinceMs: Long): Int

    /** XP paid by one mode today — review daily cap (web REVIEW_XP_CAP). */
    @Query(
        "SELECT COALESCE(SUM(xp), 0) FROM review_log " +
            "WHERE userId = :userId AND mode = :mode AND createdAt >= :sinceMs",
    )
    suspend fun modeXpSince(userId: String, mode: String, sinceMs: Long): Int

    /** Paid events of one mode today — learn pay cap (web: one unit/day). */
    @Query(
        "SELECT COUNT(*) FROM review_log " +
            "WHERE userId = :userId AND mode = :mode AND xp > 0 AND createdAt >= :sinceMs",
    )
    suspend fun paidCountSince(userId: String, mode: String, sinceMs: Long): Int

    /** Events for one word since [sinceMs] — «first review of the day» pay gate. */
    @Query(
        "SELECT COUNT(*) FROM review_log " +
            "WHERE userId = :userId AND wordId = :wordId AND createdAt >= :sinceMs",
    )
    suspend fun eventCountSince(userId: String, wordId: Long, sinceMs: Long): Int

    /** Which of [ids] already have a progress row (learn pays new words only). */
    @Query("SELECT wordId FROM word_progress WHERE userId = :userId AND wordId IN (:ids)")
    suspend fun progressWordIds(userId: String, ids: List<Long>): List<Long>

    @Query("SELECT COUNT(*) FROM review_log WHERE userId = :userId")
    suspend fun reviewCount(userId: String): Int

    @Query("SELECT COUNT(*) FROM review_log WHERE userId = :userId AND result IN ('correct','easy')")
    suspend fun correctCount(userId: String): Int

    @Query("SELECT COUNT(*) FROM word_progress WHERE userId = :userId AND status IN ('review','mastered') AND learnedAt IS NOT NULL")
    suspend fun learnedCountOnce(userId: String): Int

    /* Same learned gate as learnedCountOnce: a pulled 'mastered' row with
       no learnedAt must not count as mastered-but-not-learned. */
    @Query("SELECT COUNT(*) FROM word_progress WHERE userId = :userId AND status = 'mastered' AND learnedAt IS NOT NULL")
    suspend fun masteredCountOnce(userId: String): Int

    // ── quiz attempts ────────────────────────────────────────────────────────
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertQuizAttempt(item: QuizAttemptEntity): Long

    @Query("SELECT * FROM quiz_attempts WHERE userId = :userId AND pendingSync = 1 ORDER BY id LIMIT :limit")
    suspend fun pendingQuizAttempts(userId: String, limit: Int): List<QuizAttemptEntity>

    @Query("UPDATE quiz_attempts SET pendingSync = 0 WHERE userId = :userId AND id IN (:ids)")
    suspend fun markQuizAttemptsSynced(userId: String, ids: List<Long>)

    @Query("SELECT COUNT(*) FROM quiz_attempts WHERE userId = :userId")
    suspend fun quizAttemptCount(userId: String): Int

    /* Lesson tick inputs per canonical unit category. A pass is sticky
       (any 10-question lesson attempt at 7+), exactly like web ST.u.p=1;
       a failed attempt only shows ❌ until a later pass. */
    @Query("""
        SELECT c.id AS catId, c.key AS lessonId,
            COUNT(DISTINCT w.id) AS totalWords,
            COUNT(DISTINCT wp.wordId) AS readWords,
            COUNT(DISTINCT wm.wordId) AS mistakeWords,
            CASE WHEN EXISTS (
                SELECT 1 FROM quiz_attempts qa
                WHERE qa.userId = :userId AND qa.quizRef = 'lesson:' || c.key
                  AND qa.total = 10 AND qa.score >= 7
            ) THEN 1 ELSE 0 END AS passed,
            CASE WHEN EXISTS (
                SELECT 1 FROM quiz_attempts qa
                WHERE qa.userId = :userId AND qa.quizRef = 'lesson:' || c.key
                  AND qa.total = 10 AND qa.score < 7
            ) THEN 1 ELSE 0 END AS failed
        FROM categories c
        JOIN words w ON w.categoryId = c.id
        LEFT JOIN word_progress wp ON wp.wordId = w.id AND wp.userId = :userId
        LEFT JOIN word_mistakes wm ON wm.wordId = w.id AND wm.userId = :userId
        WHERE c.key GLOB 'b[1-6]u[0-9][0-9]'
        GROUP BY c.id, c.key
    """)
    fun lessonTicks(userId: String): Flow<List<LessonTickRow>>

    @Query("""
        SELECT EXISTS (
            SELECT 1 FROM quiz_attempts
            WHERE userId = :userId AND quizRef = 'lesson:' || :lessonId
              AND total = 10 AND score >= 7
        )
    """)
    suspend fun lessonPassed(userId: String, lessonId: String): Boolean

    /* A word of an already-passed unit: ordinary quizzes must not forgive
       its mistake; only the mistakes test restores the tick (bot rule). */
    @Query("""
        SELECT EXISTS (
            SELECT 1 FROM words w
            JOIN categories c ON c.id = w.categoryId
            JOIN quiz_attempts qa ON qa.userId = :userId
                AND qa.quizRef = 'lesson:' || c.key
                AND qa.total = 10 AND qa.score >= 7
            WHERE w.id = :wordId AND c.key GLOB 'b[1-6]u[0-9][0-9]'
        )
    """)
    suspend fun isTickBlocker(userId: String, wordId: Long): Boolean

    @Query("SELECT COUNT(*) FROM word_mistakes WHERE userId = :userId AND wordId IN (:ids)")
    suspend fun mistakeCountIn(userId: String, ids: List<Long>): Int

    /** Recent real activity for the smart-reminder hour (Compose fallback). */
    @Query(
        "SELECT createdAt FROM review_log WHERE userId = :userId " +
            "ORDER BY createdAt DESC LIMIT 500",
    )
    suspend fun recentReviewTimes(userId: String): List<Long>

    @Query(
        "SELECT createdAt FROM quiz_attempts WHERE userId = :userId " +
            "ORDER BY createdAt DESC LIMIT 100",
    )
    suspend fun recentQuizTimes(userId: String): List<Long>

    /** Device-wide activity for the reminder worker (no session there). */
    @Query("SELECT createdAt FROM review_log ORDER BY createdAt DESC LIMIT 500")
    suspend fun recentReviewTimesAll(): List<Long>

    @Query("SELECT createdAt FROM quiz_attempts ORDER BY createdAt DESC LIMIT 100")
    suspend fun recentQuizTimesAll(): List<Long>

    // ── mistakes (اشتباهات — one place) ──────────────────────────────────────
    @Query("SELECT * FROM word_mistakes WHERE userId = :userId AND wordId = :wordId")
    suspend fun mistakeOf(userId: String, wordId: Long): WordMistakeEntity?

    @Upsert
    suspend fun upsertMistake(item: WordMistakeEntity)

    /** Append a wrong answer: insert or increment (minSdk 26 → no ON CONFLICT DO UPDATE). */
    @Transaction
    suspend fun recordMistake(userId: String, wordId: Long, now: Long) {
        val existing = mistakeOf(userId, wordId)
        upsertMistake(
            if (existing == null) {
                WordMistakeEntity(userId = userId, wordId = wordId, wrongCount = 1, firstWrongAt = now, lastWrongAt = now)
            } else {
                existing.copy(wrongCount = existing.wrongCount + 1, lastWrongAt = now)
            },
        )
    }

    /** Answered correctly inside a COMPLETED quiz → the mistake is cleared. */
    @Query("DELETE FROM word_mistakes WHERE userId = :userId AND wordId = :wordId")
    suspend fun resolveMistake(userId: String, wordId: Long)

    /** Newest mistakes first — the quiz queue («مرور اشتباهات»). */
    @Query("SELECT wordId FROM word_mistakes WHERE userId = :userId ORDER BY lastWrongAt DESC LIMIT :limit")
    suspend fun mistakeWordIds(userId: String, limit: Int): List<Long>

    /** The one-place list screen — word info joined with the mistake counters. */
    @Query(
        "SELECT m.wordId AS wordId, w.word AS word, w.pos AS pos, w.meaningFa AS meaningFa, " +
            "m.wrongCount AS wrongCount, m.lastWrongAt AS lastWrongAt " +
            "FROM word_mistakes m JOIN words w ON w.id = m.wordId " +
            "WHERE m.userId = :userId ORDER BY m.lastWrongAt DESC LIMIT 500",
    )
    suspend fun mistakeWords(userId: String): List<MistakeRow>

    @Query("SELECT COUNT(*) FROM word_mistakes WHERE userId = :userId")
    fun mistakeCount(userId: String): Flow<Int>

    // ── bookmarks (ذخیره‌شده‌ها) ─────────────────────────────────────────────
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun addBookmark(item: WordBookmarkEntity)

    @Query("DELETE FROM word_bookmarks WHERE userId = :userId AND wordId = :wordId")
    suspend fun removeBookmark(userId: String, wordId: Long)

    @Query("SELECT wordId FROM word_bookmarks WHERE userId = :userId")
    fun bookmarkIds(userId: String): Flow<List<Long>>

    @Query("SELECT COUNT(*) FROM word_bookmarks WHERE userId = :userId")
    fun bookmarkCount(userId: String): Flow<Int>

    @Query(
        "SELECT words.* FROM word_bookmarks b " +
            "JOIN words ON words.id = b.wordId " +
            "WHERE b.userId = :userId ORDER BY b.createdAt DESC LIMIT 500",
    )
    suspend fun bookmarkedWords(userId: String): List<WordEntity>

    // ── hero counters for the redesigned topic/level screens ────────────────
    /** مرورشده‌های امروز داخل یک مجموعه — خط «۲۴ واژه این مجموعه مرور شد». */
    @Query(
        "SELECT COUNT(*) FROM collection_words cw " +
            "JOIN word_progress wp ON wp.wordId = cw.wordId AND wp.userId = :userId " +
            "AND wp.status != 'new' AND wp.dueAt <= :now " +
            "WHERE cw.collectionId = :collectionId",
    )
    fun dueInCollection(collectionId: Long, userId: String, now: Long): Flow<Int>

    /** واژه‌های آموخته‌شده یک سطح — هیرو «پکیج واژگان». */
    @Query(
        "SELECT COUNT(*) FROM words w " +
            "JOIN word_progress wp ON wp.wordId = w.id AND wp.userId = :userId " +
            "AND wp.status IN ('review','mastered') AND wp.learnedAt IS NOT NULL " +
            "WHERE w.levelId = :levelId",
    )
    fun learnedInLevel(levelId: String, userId: String): Flow<Int>

    /** تعداد آموخته per category — گرید دسته‌ها در صفحه سطح. */
    @Query(
        "SELECT w.categoryId AS catId, COUNT(*) AS cnt FROM words w " +
            "JOIN word_progress wp ON wp.wordId = w.id AND wp.userId = :userId " +
            "AND wp.status IN ('review','mastered') AND wp.learnedAt IS NOT NULL " +
            "GROUP BY w.categoryId",
    )
    fun learnedPerCategory(userId: String): Flow<List<CatLearnedCount>>

    // ── stats cache (local; refreshed from review_log + server pull) ────────
    @Upsert
    suspend fun upsertStats(item: UserStatsEntity)

    @Query("SELECT * FROM user_stats WHERE userId = :userId")
    fun stats(userId: String): Flow<UserStatsEntity?>

    /**
     * Rebuilds the local stats row from local facts. Monotonic counters keep
     * the larger of local vs. cached (a pulled server row may know history
     * this device never saw); state counts (learned/mastered) come straight
     * from word_progress.
     */
    @Transaction
    suspend fun recomputeLocalStats(userId: String, todayDay: Long, offsetMs: Long) {
        val days = activeDays(userId, offsetMs).toSet()
        val s = com.kiaraen.app.domain.StreakCalculator.compute(days, todayDay)
        val existing = statsOnce(userId) ?: UserStatsEntity(userId = userId)
        /* A pulled cross-device streak has no local review_log behind it
           (sync does not pull the log): recomputing from local days only
           erased a 20-day streak on a fresh phone. Preserve the anchor
           while it is still alive (today/yesterday), extending it by a
           new local day today. */
        val anchorDay = existing.lastActivityDay
        val streak = com.kiaraen.app.domain.StreakCalculator.currentWithAnchor(
            existing.currentStreak, anchorDay, days, todayDay,
        )
        val lastDay = listOfNotNull(days.maxOrNull(), anchorDay).maxOrNull()
        upsertStats(
            existing.copy(
                totalReviews = maxOf(reviewCount(userId), existing.totalReviews),
                totalCorrect = maxOf(correctCount(userId), existing.totalCorrect),
                totalLearned = learnedCountOnce(userId),
                totalMastered = masteredCountOnce(userId),
                currentStreak = streak,
                longestStreak = maxOf(s.longest, existing.longestStreak, streak),
                lastActivityDay = lastDay,
                totalXp = maxOf(totalXp(userId), existing.totalXp),
                totalQuizAttempts = maxOf(quizAttemptCount(userId), existing.totalQuizAttempts),
            )
        )
    }

    @Query("SELECT * FROM user_stats WHERE userId = :userId")
    suspend fun statsOnce(userId: String): UserStatsEntity?

    // ── account switch / sign-out hygiene ───────────────────────────────────
    @Query("DELETE FROM word_progress WHERE userId = :userId")
    suspend fun clearProgress(userId: String)

    @Query("DELETE FROM review_log WHERE userId = :userId")
    suspend fun clearReviewLog(userId: String)

    @Query("DELETE FROM quiz_attempts WHERE userId = :userId")
    suspend fun clearQuizAttempts(userId: String)

    @Query("DELETE FROM user_stats WHERE userId = :userId")
    suspend fun clearStats(userId: String)

    @Query("DELETE FROM word_mistakes WHERE userId = :userId")
    suspend fun clearMistakes(userId: String)

    @Query("DELETE FROM word_bookmarks WHERE userId = :userId")
    suspend fun clearBookmarks(userId: String)

    @Transaction
    suspend fun clearUserData(userId: String) {
        clearProgress(userId); clearReviewLog(userId); clearQuizAttempts(userId); clearStats(userId); clearMistakes(userId); clearBookmarks(userId)
    }

    // ── local-mode → account linking: keep everything the user did offline ──
    // OR IGNORE: a word the account already owns keeps the account's row
    // (a plain UPDATE violated the (userId, wordId) primary key and failed
    // the whole hand-off on every sync).
    @Query("UPDATE OR IGNORE word_progress SET userId = :to WHERE userId = 'local'")
    suspend fun migrateProgressLocal(to: String)

    @Query("DELETE FROM word_progress WHERE userId = 'local'")
    suspend fun deleteLocalProgress()

    @Query("UPDATE review_log SET userId = :to WHERE userId = 'local'")
    suspend fun migrateReviewLogLocal(to: String)

    @Query("UPDATE quiz_attempts SET userId = :to WHERE userId = 'local'")
    suspend fun migrateQuizAttemptsLocal(to: String)

    @Query("UPDATE OR IGNORE user_stats SET userId = :to WHERE userId = 'local'")
    suspend fun migrateStatsLocal(to: String)

    @Query("DELETE FROM user_stats WHERE userId = 'local'")
    suspend fun deleteLocalStats()

    @Query("UPDATE OR IGNORE word_mistakes SET userId = :to WHERE userId = 'local'")
    suspend fun migrateMistakesLocal(to: String)

    @Query("DELETE FROM word_mistakes WHERE userId = 'local'")
    suspend fun deleteLocalMistakes()

    @Query("UPDATE OR IGNORE word_bookmarks SET userId = :to WHERE userId = 'local'")
    suspend fun migrateBookmarksLocal(to: String)

    @Query("DELETE FROM word_bookmarks WHERE userId = 'local'")
    suspend fun deleteLocalBookmarks()

    /* Guest→account conflicts are MERGED, not deleted: if the account
       already owns a word/stat/mistake, the guest side may still be more
       advanced. Union/max wins and the merged row stays pendingSync. */
    @Query("""
        UPDATE word_progress SET
            status = CASE WHEN (SELECT l.familiarity FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId)
                               > familiarity
                          THEN (SELECT l.status FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId)
                          ELSE status END,
            familiarity = MAX(familiarity, (SELECT l.familiarity FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId)),
            correctCount = MAX(correctCount, (SELECT l.correctCount FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId)),
            wrongCount = MAX(wrongCount, (SELECT l.wrongCount FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId)),
            intervalDays = MAX(intervalDays, (SELECT l.intervalDays FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId)),
            repetitions = MAX(repetitions, (SELECT l.repetitions FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId)),
            dueAt = CASE WHEN dueAt = 0 THEN (SELECT l.dueAt FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId)
                         WHEN (SELECT l.dueAt FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId) = 0
                         THEN dueAt
                         ELSE MIN(dueAt, (SELECT l.dueAt FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId)) END,
            lastReviewedAt = NULLIF(MAX(COALESCE(lastReviewedAt, 0),
                                COALESCE((SELECT l.lastReviewedAt FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId), 0)), 0),
            learnedAt = CASE WHEN learnedAt IS NULL THEN (SELECT l.learnedAt FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId)
                             WHEN (SELECT l.learnedAt FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId) IS NULL
                             THEN learnedAt
                             ELSE MIN(learnedAt, (SELECT l.learnedAt FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId)) END,
            clientUpdatedAt = MAX(clientUpdatedAt, (SELECT l.clientUpdatedAt FROM word_progress l
                                WHERE l.userId = 'local' AND l.wordId = word_progress.wordId)),
            pendingSync = 1
        WHERE userId = :to AND EXISTS (
            SELECT 1 FROM word_progress l
            WHERE l.userId = 'local' AND l.wordId = word_progress.wordId)
    """)
    suspend fun mergeLocalProgressConflicts(to: String)

    @Query("""
        UPDATE user_stats SET
            totalReviews = MAX(totalReviews, (SELECT l.totalReviews FROM user_stats l WHERE l.userId = 'local')),
            totalCorrect = MAX(totalCorrect, (SELECT l.totalCorrect FROM user_stats l WHERE l.userId = 'local')),
            totalLearned = MAX(totalLearned, (SELECT l.totalLearned FROM user_stats l WHERE l.userId = 'local')),
            totalMastered = MAX(totalMastered, (SELECT l.totalMastered FROM user_stats l WHERE l.userId = 'local')),
            currentStreak = MAX(currentStreak, (SELECT l.currentStreak FROM user_stats l WHERE l.userId = 'local')),
            longestStreak = MAX(longestStreak, (SELECT l.longestStreak FROM user_stats l WHERE l.userId = 'local')),
            lastActivityDay = NULLIF(MAX(COALESCE(lastActivityDay, 0),
                COALESCE((SELECT l.lastActivityDay FROM user_stats l WHERE l.userId = 'local'), 0)), 0),
            totalXp = MAX(totalXp, (SELECT l.totalXp FROM user_stats l WHERE l.userId = 'local')),
            totalQuizAttempts = MAX(totalQuizAttempts,
                (SELECT l.totalQuizAttempts FROM user_stats l WHERE l.userId = 'local'))
        WHERE userId = :to AND EXISTS (SELECT 1 FROM user_stats l WHERE l.userId = 'local')
    """)
    suspend fun mergeLocalStatsConflicts(to: String)

    @Query("""
        UPDATE word_mistakes SET
            wrongCount = MAX(wrongCount, (SELECT l.wrongCount FROM word_mistakes l
                                WHERE l.userId = 'local' AND l.wordId = word_mistakes.wordId)),
            firstWrongAt = MIN(firstWrongAt, (SELECT l.firstWrongAt FROM word_mistakes l
                                WHERE l.userId = 'local' AND l.wordId = word_mistakes.wordId)),
            lastWrongAt = MAX(lastWrongAt, (SELECT l.lastWrongAt FROM word_mistakes l
                                WHERE l.userId = 'local' AND l.wordId = word_mistakes.wordId))
        WHERE userId = :to AND EXISTS (
            SELECT 1 FROM word_mistakes l
            WHERE l.userId = 'local' AND l.wordId = word_mistakes.wordId)
    """)
    suspend fun mergeLocalMistakeConflicts(to: String)

    @Query("""
        UPDATE word_bookmarks SET
            createdAt = MIN(createdAt, (SELECT l.createdAt FROM word_bookmarks l
                                WHERE l.userId = 'local' AND l.wordId = word_bookmarks.wordId))
        WHERE userId = :to AND EXISTS (
            SELECT 1 FROM word_bookmarks l
            WHERE l.userId = 'local' AND l.wordId = word_bookmarks.wordId)
    """)
    suspend fun mergeLocalBookmarkConflicts(to: String)

    @Transaction
    suspend fun migrateLocalData(to: String) {
        mergeLocalProgressConflicts(to)
        mergeLocalStatsConflicts(to)
        mergeLocalMistakeConflicts(to)
        mergeLocalBookmarkConflicts(to)
        migrateProgressLocal(to)
        deleteLocalProgress()          // leftovers = words the account already had
        migrateReviewLogLocal(to)
        migrateQuizAttemptsLocal(to)
        migrateStatsLocal(to)
        deleteLocalStats()
        migrateMistakesLocal(to)
        deleteLocalMistakes()
        migrateBookmarksLocal(to)
        deleteLocalBookmarks()
    }
}
