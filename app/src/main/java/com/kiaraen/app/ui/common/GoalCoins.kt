package com.kiaraen.app.ui.common

import com.kiaraen.app.core.AppContainer
import com.kiaraen.app.data.local.CoinKind
import com.kiaraen.app.data.local.ProgressDao
import kotlinx.coroutines.flow.first
import java.time.LocalDate
import java.util.TimeZone

/**
 * Web goalCheck(): completing the daily goal pays a flat 12 coins, once
 * per day. GoalScreen promised this but nothing in the Compose fallback
 * ever paid it. Called after learn/review writes; the once-per-day fence
 * lives in AppPrefs.awardCoins(GOAL).
 */
suspend fun awardGoalCoinsIfReached(
    container: AppContainer,
    progressDao: ProgressDao,
    userId: String,
) {
    val goal = runCatching { container.appPrefs.dailyGoal.first() }.getOrDefault(10)
    if (goal <= 0) return
    val offset = TimeZone.getDefault().getOffset(System.currentTimeMillis()).toLong()
    val counts = runCatching { progressDao.goalCountsByDay(userId, offset) }
        .getOrDefault(emptyList())
    val todayDone = counts.firstOrNull { it.day == LocalDate.now().toEpochDay() }?.cnt ?: 0
    if (todayDone >= goal) {
        runCatching { container.appPrefs.awardCoins(CoinKind.GOAL, GOAL_COINS) }
    }
}

const val GOAL_COINS = 12
