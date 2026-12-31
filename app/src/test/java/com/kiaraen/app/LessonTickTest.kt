package com.kiaraen.app

import android.app.Application
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.kiaraen.app.data.local.CategoryEntity
import com.kiaraen.app.data.local.KiaraDatabase
import com.kiaraen.app.data.local.WordEntity
import com.kiaraen.app.data.remote.ProgressRemoteDataSource
import com.kiaraen.app.data.remote.SupabaseProvider
import com.kiaraen.app.data.repository.ProgressRepository
import com.kiaraen.app.domain.ReviewMode
import com.kiaraen.app.domain.ReviewResult
import com.kiaraen.app.domain.lessonTickMark
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [34], application = Application::class)
class LessonTickTest {
    private lateinit var db: KiaraDatabase
    private lateinit var repo: ProgressRepository
    private val uid = "u"
    private var t = 1_760_000_000_000L

    @Before fun setUp() {
        db = Room.inMemoryDatabaseBuilder(
            ApplicationProvider.getApplicationContext<Application>(),
            KiaraDatabase::class.java,
        ).allowMainThreadQueries().build()
        SupabaseProvider.init(ApplicationProvider.getApplicationContext())
        repo = ProgressRepository(db, ProgressRemoteDataSource(SupabaseProvider.client))
    }

    @After fun tearDown() = db.close()
    private fun nextTime(): Long { t += 1_000; return t }

    @Test fun `tick mark follows web bot rule`() {
        assertEquals("", lessonTickMark(20, 19, 0, passed = true, failed = false))
        assertEquals("📝", lessonTickMark(20, 20, 0, passed = false, failed = false))
        assertEquals("❌", lessonTickMark(20, 20, 0, passed = false, failed = true))
        assertEquals("✅⭐", lessonTickMark(20, 20, 0, passed = true, failed = true))
        assertEquals("❌", lessonTickMark(20, 20, 1, passed = true, failed = false))
    }

    @Test fun `first lesson pass promotes whole unit and forgives, re-pass does not forgive blocker`() = runBlocking {
        val dao = db.progressDao()
        val unit = (1L..20L).toList()
        // real unit rows + passed attempt: isTickBlocker joins words/
        // categories/quiz_attempts, without them no word is a blocker
        db.contentDao().insertCategories(listOf(CategoryEntity(id = 1, levelId = "book1", key = "b1u01", title = "یونیت ۱", icon = "book", sort = 0)))
        db.contentDao().insertWords(unit.map {
            WordEntity(id = it, word = "w$it", pos = null, meaningFa = "م$it", levelId = "book1", categoryId = 1, difficulty = 1)
        })
        unit.forEach { repo.recordReview(uid, it, ReviewResult.CORRECT, ReviewMode.FLASHCARD, now = nextTime()) }
        repo.recordReview(uid, 1, ReviewResult.WRONG, ReviewMode.QUIZ, now = nextTime())
        assertEquals(listOf(1L), dao.mistakeWordIds(uid, 10))

        repo.completeLessonQuiz(uid, unit, unit.take(7), score = 7, total = 10, wasPassed = false, now = nextTime())
        repo.recordQuizAttempt(uid, "lesson:b1u01", score = 7, total = 10, durationMs = 1, now = nextTime())
        assertEquals(20, dao.learnedCountOnce(uid))
        assertEquals(emptyList<Long>(), dao.mistakeWordIds(uid, 10))

        // later mistake blocks the tick; ordinary quiz + lesson re-pass keep it
        repo.recordReview(uid, 2, ReviewResult.WRONG, ReviewMode.QUIZ, now = nextTime())
        repo.completeQuiz(uid, listOf(2), now = nextTime())
        assertEquals(listOf(2L), dao.mistakeWordIds(uid, 10))
        repo.completeLessonQuiz(uid, unit, unit.take(10), score = 10, total = 10, wasPassed = true, now = nextTime())
        assertEquals(listOf(2L), dao.mistakeWordIds(uid, 10))

        // mistakes test fail forgives nothing; pass restores
        repo.completeMistakesQuiz(uid, listOf(2), score = 0, total = 1, now = nextTime())
        assertEquals(listOf(2L), dao.mistakeWordIds(uid, 10))
        repo.completeMistakesQuiz(uid, listOf(2), score = 1, total = 1, now = nextTime())
        assertEquals(emptyList<Long>(), dao.mistakeWordIds(uid, 10))
    }

    @Test fun `failed lesson test promotes only correct answers`() = runBlocking {
        val dao = db.progressDao()
        val unit = (1L..20L).toList()
        repo.completeLessonQuiz(uid, unit, listOf(1, 2), score = 2, total = 10, wasPassed = false, now = nextTime())
        assertNotNull(dao.progressOf(uid, 1)?.learnedAt)
        assertNull(dao.progressOf(uid, 3)?.learnedAt)
    }

    @Test fun `lesson tick row derives from attempts progress and mistakes`() = runBlocking {
        val content = db.contentDao()
        content.insertCategories(listOf(CategoryEntity(id = 1, levelId = "book1", key = "b1u01", title = "یونیت ۱", icon = "book", sort = 0)))
        content.insertWords((1L..20L).map {
            WordEntity(id = it, word = "w$it", pos = null, meaningFa = "م$it", levelId = "book1", categoryId = 1, difficulty = 1)
        })
        (1L..20L).forEach { repo.recordReview(uid, it, ReviewResult.CORRECT, ReviewMode.FLASHCARD, now = nextTime()) }
        repo.recordQuizAttempt(uid, "lesson:b1u01", score = 8, total = 10, durationMs = 1, now = nextTime())
        val row = db.progressDao().lessonTicks(uid).first().single()
        assertEquals(20, row.readWords)
        assertEquals(1, row.passed)
        assertEquals("✅⭐", lessonTickMark(row.totalWords, row.readWords, row.mistakeWords, row.passed == 1, row.failed == 1))
    }
}
