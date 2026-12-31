package com.kiaraen.app

import com.kiaraen.app.domain.SrsLite
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SrsLiteTest {

    private val now = 1_700_000_000_000L

    @Test
    fun `first correct answer schedules 1 day`() {
        val next = SrsLite.next(SrsLite.newStartingState, grade = true, nowEpochMs = now)
        assertEquals(1, next.repetitions)
        assertEquals(1f, next.intervalDays)
        assertEquals("review", next.status)
        assertEquals(now + 86_400_000L, next.dueAtEpochMs)
    }

    @Test
    fun `interval grows by ease factor`() {
        var s = SrsLite.newStartingState
        repeat(4) { s = SrsLite.next(s, true, now) }
        // reps 1,2,3 are fixed (1,3,7); reps 4 = 7 * 2.65 ≈ 18.5
        assertTrue("interval was ${s.intervalDays}", s.intervalDays in 17f..20f)
        assertEquals("mastered", s.status)
    }

    @Test
    fun `wrong answer resets and lowers ease`() {
        var s = SrsLite.newStartingState
        repeat(3) { s = SrsLite.next(s, true, now) }
        val easeBefore = s.easeFactor
        s = SrsLite.next(s, false, now)
        assertEquals(0, s.repetitions)
        assertEquals("learning", s.status)
        assertEquals(1f, s.intervalDays)
        assertTrue(s.easeFactor < easeBefore)
    }

    @Test
    fun `ease never drops below 1_3`() {
        var s = SrsLite.newStartingState
        repeat(20) { s = SrsLite.next(s, false, now) }
        assertEquals(1.3f, s.easeFactor)
    }

    @Test
    fun `corrupt pulled state still schedules a real interval`() {
        // interval 0 with reps >= 4 (or a NaN ease) used to stay due forever
        val zero = SrsLite.next(
            SrsLite.State("review", 2.5f, 0f, 5, 0L), grade = true, nowEpochMs = now,
        )
        assertTrue(zero.intervalDays >= 1f)
        assertTrue(zero.dueAtEpochMs > now)
        val nan = SrsLite.next(
            SrsLite.State("review", Float.NaN, Float.NaN, 5, 0L), grade = true, nowEpochMs = now,
        )
        assertTrue(nan.intervalDays.isFinite() && nan.intervalDays >= 1f)
        assertTrue(nan.easeFactor.isFinite())
        val nanWrong = SrsLite.next(
            SrsLite.State("review", Float.NaN, 7f, 3, 0L), grade = false, nowEpochMs = now,
        )
        assertTrue(nanWrong.easeFactor.isFinite())
    }

    @Test
    fun `interval capped at 180 days`() {
        var s = SrsLite.newStartingState
        repeat(15) { s = SrsLite.next(s, true, now) }
        assertTrue(s.intervalDays <= 180f)
    }
}
