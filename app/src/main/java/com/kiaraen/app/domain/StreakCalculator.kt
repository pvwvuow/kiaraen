package com.kiaraen.app.domain

/**
 * Streak math over distinct active days (epoch day numbers, e.g. from review_log).
 * Pure + unit tested; the server trigger in 00004_stats_triggers.sql implements
 * the same rules — parity is asserted in docs/07-testing.md.
 */
object StreakCalculator {

    data class Streaks(val current: Int, val longest: Int)

    /**
     * @param activeDays distinct epoch-days (any order)
     * @param today      the epoch-day to anchor "current" to
     */
    fun compute(activeDays: Set<Long>, today: Long): Streaks {
        if (activeDays.isEmpty()) return Streaks(0, 0)

        val sorted = activeDays.sorted()
        var longest = 1
        var run = 1
        for (i in 1 until sorted.size) {
            run = if (sorted[i] - sorted[i - 1] == 1L) run + 1 else 1
            if (run > longest) longest = run
        }

        // current = the run that reaches today or yesterday
        val last = sorted.last()
        var current = 0
        if (last == today || last == today - 1) {
            current = 1
            var i = sorted.size - 1
            while (i > 0 && sorted[i] - sorted[i - 1] == 1L) {
                current++
                i--
            }
        }
        return Streaks(current, longest)
    }

    /**
     * Current streak when a cached/pulled streak may know days this
     * device's log does not (cross-device pull has no review_log behind
     * it). [anchorDay] is the cached row's last-activity day.
     *
     * The anchor must survive its own extension: pulled 20 ending
     * yesterday + first local activity today = 21, and the NEXT
     * recompute the same day (anchor now today, local run = 1) must
     * still read 21 — requiring anchor > newest local day collapsed it
     * back to the local run on the second refresh. A dead anchor
     * (before yesterday) never resurrects: the local run decides.
     */
    fun currentWithAnchor(
        cachedStreak: Int,
        anchorDay: Long?,
        activeDays: Set<Long>,
        today: Long,
    ): Int {
        val local = compute(activeDays, today).current
        if (anchorDay == null || anchorDay < today - 1 || cachedStreak <= 0) return local
        val extended = cachedStreak + if (today in activeDays && anchorDay < today) 1 else 0
        return maxOf(local, extended)
    }
}
