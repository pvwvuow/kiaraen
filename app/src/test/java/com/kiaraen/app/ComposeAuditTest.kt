package com.kiaraen.app

import android.app.Application
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.kiaraen.app.data.local.AppPrefs
import com.kiaraen.app.data.local.KiaraDatabase
import com.kiaraen.app.data.local.WordEntity
import com.kiaraen.app.data.local.WordProgressEntity
import com.kiaraen.app.data.local.normalizeSearchQuery
import com.kiaraen.app.data.remote.ProgressRemoteDataSource
import com.kiaraen.app.data.remote.SupabaseProvider
import com.kiaraen.app.data.repository.ProgressRepository
import com.kiaraen.app.domain.ReviewMode
import com.kiaraen.app.domain.ReviewResult
import com.kiaraen.app.ui.quiz.buildQuestions
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import kotlin.random.Random

/**
 * Guards for the Compose-fallback audit fixes: goal credit is web
 * day().l + day().r (never quiz answers / repeat taps), quiz prompts are
 * never duplicated by lemma, a ZWNJ-only search matches nothing, and a
 * corrupt coin pref cannot widen the daily caps.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [34], application = Application::class)
class ComposeAuditTest {
    private lateinit var db: KiaraDatabase
    private lateinit var repo: ProgressRepository
    private val uid = "u"
    private val dayMs = 86_400_000L
    private val today = 20_000L * dayMs // fixed epoch day, offset 0 below

    @Before fun setUp() {
        db = Room.inMemoryDatabaseBuilder(
            ApplicationProvider.getApplicationContext<Application>(),
            KiaraDatabase::class.java,
        ).allowMainThreadQueries().build()
        SupabaseProvider.init(ApplicationProvider.getApplicationContext())
        repo = ProgressRepository(db, ProgressRemoteDataSource(SupabaseProvider.client))
    }

    @After fun tearDown() = db.close()

    @Test fun `goal credit counts new-learn and first-review only`() = runBlocking {
        val dao = db.progressDao()
        var t = today
        fun next(): Long { t += 1_000; return t }

        // a whole quiz of correct answers: no goal credit (web day().q)
        repeat(10) { repo.recordReview(uid, 100L + it, ReviewResult.CORRECT, ReviewMode.QUIZ, now = next()) }
        // new word read «بلدم»: +1; reading it again: still +1
        repo.recordReview(uid, 1, ReviewResult.CORRECT, ReviewMode.FLASHCARD, now = next())
        repo.recordReview(uid, 1, ReviewResult.CORRECT, ReviewMode.FLASHCARD, now = next())
        // «یادآوری» first, then «بلدم»: web creates the word on the miss, no l++
        repo.recordReview(uid, 2, ReviewResult.AGAIN, ReviewMode.FLASHCARD, now = next())
        repo.recordReview(uid, 2, ReviewResult.CORRECT, ReviewMode.FLASHCARD, now = next())
        // first review of the day: +1; second review same word/day: no more
        repo.recordReview(uid, 4, ReviewResult.CORRECT, ReviewMode.MANUAL, now = next())
        repo.recordReview(uid, 4, ReviewResult.CORRECT, ReviewMode.MANUAL, now = next())
        // quizzed earlier today, then reviewed: web lr already today, no r++
        repo.recordReview(uid, 5, ReviewResult.CORRECT, ReviewMode.QUIZ, now = next())
        repo.recordReview(uid, 5, ReviewResult.CORRECT, ReviewMode.MANUAL, now = next())

        val counts = dao.goalCountsByDay(uid, offsetMs = 0).associate { it.day to it.cnt }
        assertEquals(2, counts[20_000L])
    }

    @Test fun `quiz never asks one lemma twice or as its own distractor`() {
        fun w(id: Long, word: String, meaning: String) = WordEntity(
            id = id, word = word, pos = null, meaningFa = meaning,
            levelId = "A1", categoryId = 1, difficulty = 1,
        )
        val pool = listOf(
            w(1, "book", "کتاب"), w(2, "book", "رزرو کردن"),
            w(3, "apple", "سیب"), w(4, "dog", "سگ"), w(5, "cat", "گربه"),
            w(6, "sun", "خورشید"), w(7, "moon", "ماه"),
        )
        val questions = buildQuestions(pool, pool, Random(42))
        assertEquals(questions.size, questions.map { it.prompt.lowercase() }.distinct().size)
        val book = questions.single { it.prompt == "book" }
        assertTrue(book.options.none { it == "کتاب" && book.answer != "کتاب" })
        assertTrue(book.options.none { it == "رزرو کردن" && book.answer != "رزرو کردن" })
    }

    @Test fun `zwnj-only search normalises to blank`() {
        assertTrue(normalizeSearchQuery("\u200C").isBlank())
        assertTrue(normalizeSearchQuery("\u064B\u0640").isBlank())
        assertEquals("کتاب", normalizeSearchQuery("كتاب"))
    }

    @Test fun `corrupt coin pref cannot widen daily caps`() {
        val prefs = AppPrefs(ApplicationProvider.getApplicationContext())
        val s = prefs.parseCoins("20000|999999999999|-500|-500|-500|0")
        assertEquals(Int.MAX_VALUE, s.balance)
        assertEquals(0, s.learnPaid)
        assertEquals(0, s.quizPaid)
        assertEquals(0, s.reviewPaid)
        val over = prefs.parseCoins("20000|10|9999|9999|9999|20000")
        assertEquals(60, over.learnPaid)
        assertEquals(120, over.quizPaid)
        assertEquals(40, over.reviewPaid)
    }

    @Test fun `spacing-blocked review pays XP once a day, not per tap`() = runBlocking {
        val dao = db.progressDao()
        // due but unspaced: interval 7d, last reviewed yesterday. A
        // correct review is spacing-blocked (lastReviewedAt frozen,
        // dueAt stays past), so the card re-enters the review queue —
        // repeats must not re-pay review XP (or the review coin,
        // gated on the same firstEventToday flag).
        dao.upsertProgress(
            listOf(
                WordProgressEntity(
                    userId = uid, wordId = 7, status = "review",
                    intervalDays = 7f, repetitions = 3, dueAt = today,
                    lastReviewedAt = today - dayMs, learnedAt = today - dayMs,
                ),
            ),
        )
        val first = repo.recordReview(
            uid, 7, ReviewResult.CORRECT, ReviewMode.MANUAL, now = today + 1_000,
        )
        val second = repo.recordReview(
            uid, 7, ReviewResult.CORRECT, ReviewMode.MANUAL, now = today + 2_000,
        )
        val third = repo.recordReview(
            uid, 7, ReviewResult.CORRECT, ReviewMode.MANUAL, now = today + 3_000,
        )
        assertTrue(first)
        assertEquals(false, second)
        assertEquals(false, third)
        assertEquals(10, dao.totalXp(uid))
    }
}
