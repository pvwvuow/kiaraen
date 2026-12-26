package com.kiaraen.app.data.local

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.kiaraDataStore by preferencesDataStore(name = "kiara_prefs")

/**
 * Tiny key-value settings. Guest mode remembers "ادامه بدون حساب" so the user
 * lands straight in the app on the next launch instead of the auth gate.
 *
 * v0.4.0 additions mirror the approved prototype screens: ویرایش پروفایل
 * (name/avatar)، یادآور (time/days/smart)، تنظیمات (sounds/speed/meaning)،
 * و «مجموعه‌های من» (marked collection ids).
 */
/** Coin award kinds — each has its own daily cap (web economy parity). */
enum class CoinKind { LEARN, QUIZ, REVIEW, GOAL }

class AppPrefs(private val context: Context) {

    private val store get() = context.kiaraDataStore

    val guestMode: Flow<Boolean> get() = store.data.map { it[KEY_GUEST] ?: false }

    suspend fun isGuest(): Boolean = guestMode.first()

    suspend fun setGuestMode(on: Boolean) {
        store.edit { it[KEY_GUEST] = on }
    }

    /** Daily word goal (هدف روزانه) — shown in the «من» tab + Goal screen. */
    val dailyGoal: Flow<Int> get() = store.data.map { it[KEY_GOAL] ?: 10 }

    suspend fun setDailyGoal(n: Int) {
        store.edit { it[KEY_GOAL] = n.coerceIn(1, 200) }
    }

    /** Local goal changed but profiles.daily_goal push not yet confirmed:
        GoalScreen must push it instead of pulling the stale server goal
        over the user's newer offline choice. */
    suspend fun isGoalPendingPush(): Boolean =
        store.data.first()[KEY_GOAL_PENDING] ?: false

    suspend fun setGoalPendingPush(pending: Boolean) {
        store.edit { it[KEY_GOAL_PENDING] = pending }
    }

    // ── ویرایش پروفایل ──────────────────────────────────────────────────────
    val displayName: Flow<String> get() = store.data.map { it[KEY_NAME] ?: "" }
    val avatarIndex: Flow<Int> get() = store.data.map { it[KEY_AVATAR] ?: 0 }

    suspend fun setDisplayName(name: String) {
        store.edit { it[KEY_NAME] = name.trim() }
    }

    suspend fun setAvatarIndex(i: Int) {
        store.edit { it[KEY_AVATAR] = i.coerceIn(0, 2) }
    }

    // ── یادآور یادگیری ──────────────────────────────────────────────────────
    val remindEnabled: Flow<Boolean> get() = store.data.map { it[KEY_REMIND_ON] ?: false }
    val remindHour: Flow<Int> get() = store.data.map { it[KEY_REMIND_H] ?: 20 }
    val remindMinute: Flow<Int> get() = store.data.map { it[KEY_REMIND_M] ?: 0 }
    /** Selected weekdays as ISO names (MONDAY..SUNDAY). */
    val remindDays: Flow<Set<String>> get() = store.data.map { it[KEY_REMIND_DAYS] ?: DEFAULT_DAYS }
    val remindSmart: Flow<Boolean> get() = store.data.map { it[KEY_REMIND_SMART] ?: false }
    /** Learned activity hour for smart reminders; -1 = not enough signal yet. */
    val remindSmartHour: Flow<Int> get() = store.data.map { it[KEY_REMIND_SMART_HOUR] ?: -1 }

    suspend fun setReminder(
        enabled: Boolean,
        hour: Int,
        minute: Int,
        days: Set<String>,
        smart: Boolean,
        smartHour: Int = -1,
    ) {
        store.edit {
            it[KEY_REMIND_ON] = enabled
            it[KEY_REMIND_H] = hour.coerceIn(0, 23)
            it[KEY_REMIND_M] = minute.coerceIn(0, 59)
            it[KEY_REMIND_DAYS] = days
            it[KEY_REMIND_SMART] = smart
            it[KEY_REMIND_SMART_HOUR] = if (smartHour in 0..23) smartHour else -1
        }
    }

    suspend fun setRemindSmartHour(hour: Int) {
        store.edit { it[KEY_REMIND_SMART_HOUR] = if (hour in 0..23) hour else -1 }
    }

    // ── تنظیمات ─────────────────────────────────────────────────────────────
    /** «صداها» — answer haptic/click only (web ST.set.sound); TTS always speaks. */
    val soundsOn: Flow<Boolean> get() = store.data.map { it[KEY_SOUNDS] ?: true }
    val speechRate: Flow<String> get() = store.data.map { it[KEY_RATE] ?: "normal" } // slow|normal|fast
    /** «نمایش خودکار معنی» — auto-reveal the meaning (web ST.set.auto, default on). */
    val showMeaningFirst: Flow<Boolean> get() = store.data.map { it[KEY_MEANING_FIRST] ?: true }

    suspend fun setSoundsOn(on: Boolean) = store.edit { it[KEY_SOUNDS] = on }
    suspend fun setSpeechRate(rate: String) = store.edit { it[KEY_RATE] = rate }
    suspend fun setShowMeaningFirst(on: Boolean) = store.edit { it[KEY_MEANING_FIRST] = on }

    // ── مجموعه‌های من (marked in «همه مجموعه‌ها») ───────────────────────────
    val markedCollections: Flow<Set<String>> get() = store.data.map { it[KEY_MARKED] ?: emptySet() }

    suspend fun toggleMarkedCollection(id: Long): Boolean {
        var added = false
        store.edit {
            val cur = it[KEY_MARKED] ?: emptySet()
            val key = id.toString()
            added = key !in cur
            it[KEY_MARKED] = if (added) cur + key else cur - key
        }
        return added
    }

    // ── سکه‌ها (economy) ────────────────────────────────────────────────────
    /* Coin balance + per-kind daily paid counters, one atomic string pref:
       "epochDay|balance|learnPaid|quizPaid|reviewPaid|goalPaidDay".
       Before this the Compose HUD showed session coins that were never
       stored anywhere — closing the app silently burned them, while the
       web economy (kiara-live.js ST.coins) persists with daily caps:
       learn +3/new word (one 20-word unit/day → 60), quiz +12/correct
       capped 120/day, review +1/correct capped 40/day, goal +12 once. */
    val coinBalance: Flow<Int> get() = store.data.map { parseCoins(it[KEY_COINS]).balance }

    suspend fun coinBalanceOnce(): Int = parseCoins(store.data.first()[KEY_COINS]).balance

    /** Awards up to the kind's daily cap; returns the amount actually paid. */
    suspend fun awardCoins(kind: CoinKind, amount: Int): Int {
        if (amount <= 0) return 0
        var paid = 0
        store.edit { prefs ->
            val today = java.time.LocalDate.now().toEpochDay()
            var s = parseCoins(prefs[KEY_COINS])
            if (s.day != today) s = s.copy(day = today, learnPaid = 0, quizPaid = 0, reviewPaid = 0)
            paid = when (kind) {
                CoinKind.LEARN -> minOf(amount, (LEARN_COIN_CAP - s.learnPaid).coerceAtLeast(0))
                CoinKind.QUIZ -> minOf(amount, (QUIZ_COIN_CAP - s.quizPaid).coerceAtLeast(0))
                CoinKind.REVIEW -> minOf(amount, (REVIEW_COIN_CAP - s.reviewPaid).coerceAtLeast(0))
                CoinKind.GOAL -> if (s.goalPaidDay == today) 0 else minOf(amount, GOAL_COIN_CAP)
            }
            if (paid > 0) {
                s = when (kind) {
                    CoinKind.LEARN -> s.copy(learnPaid = s.learnPaid + paid)
                    CoinKind.QUIZ -> s.copy(quizPaid = s.quizPaid + paid)
                    CoinKind.REVIEW -> s.copy(reviewPaid = s.reviewPaid + paid)
                    CoinKind.GOAL -> s.copy(goalPaidDay = today)
                }.copy(
                    // balance is capped at Int.MAX_VALUE on parse; a plain
                    // +paid wrapped it negative and the next parse zeroed it
                    balance = (s.balance.toLong() + paid)
                        .coerceAtMost(Int.MAX_VALUE.toLong()).toInt(),
                )
                prefs[KEY_COINS] = s.encode()
            }
        }
        return paid
    }

    internal data class CoinState(
        val day: Long = 0, val balance: Int = 0,
        val learnPaid: Int = 0, val quizPaid: Int = 0, val reviewPaid: Int = 0,
        val goalPaidDay: Long = 0,
    ) {
        fun encode(): String = "$day|$balance|$learnPaid|$quizPaid|$reviewPaid|$goalPaidDay"
    }

    internal fun parseCoins(raw: String?): CoinState {
        val p = raw?.split('|')?.map { it.toLongOrNull() ?: 0L } ?: return CoinState()
        if (p.size < 6) return CoinState()
        /* Corrupt/restored values must not widen the daily caps: a negative
           paid counter granted cap+|paid| coins, and a balance past Int
           range wrapped negative through toInt(). */
        return CoinState(
            day = p[0].coerceAtLeast(0),
            balance = p[1].coerceIn(0, Int.MAX_VALUE.toLong()).toInt(),
            learnPaid = p[2].coerceIn(0, LEARN_COIN_CAP.toLong()).toInt(),
            quizPaid = p[3].coerceIn(0, QUIZ_COIN_CAP.toLong()).toInt(),
            reviewPaid = p[4].coerceIn(0, REVIEW_COIN_CAP.toLong()).toInt(),
            goalPaidDay = p[5].coerceAtLeast(0),
        )
    }

    /**
     * Sign-out / account deletion: identity prefs belong to the account that
     * just left — the next person signing in on this phone must not inherit
     * the previous name/avatar/marked collections. Device prefs (sounds,
     * rate, reminder, goal) stay.
     */
    suspend fun clearIdentityPrefs() {
        store.edit {
            it.remove(KEY_NAME)
            it.remove(KEY_AVATAR)
            it.remove(KEY_MARKED)
            it.remove(KEY_COINS) // balance/caps are per-account, never inherited
            it.remove(KEY_GOAL_PENDING) // a pending push belonged to that account
        }
    }

    // ── تم تاریک (WebView UI) — persisted so cold start paints the right chrome ──
    suspend fun isWebDark(): Boolean = store.data.first().let { it[KEY_WEB_DARK] ?: false }

    suspend fun setWebDark(on: Boolean) {
        store.edit { it[KEY_WEB_DARK] = on }
    }

    private companion object {
        val KEY_GUEST = booleanPreferencesKey("guest_mode")
        val KEY_GOAL = intPreferencesKey("daily_goal")
        val KEY_GOAL_PENDING = booleanPreferencesKey("daily_goal_pending_push")
        val KEY_NAME = stringPreferencesKey("display_name")
        val KEY_AVATAR = intPreferencesKey("avatar_index")
        val KEY_REMIND_ON = booleanPreferencesKey("remind_enabled")
        val KEY_REMIND_H = intPreferencesKey("remind_hour")
        val KEY_REMIND_M = intPreferencesKey("remind_minute")
        val KEY_REMIND_DAYS = stringSetPreferencesKey("remind_days")
        val KEY_REMIND_SMART = booleanPreferencesKey("remind_smart")
        val KEY_REMIND_SMART_HOUR = intPreferencesKey("remind_smart_hour")
        val KEY_SOUNDS = booleanPreferencesKey("sounds_on")
        val KEY_RATE = stringPreferencesKey("speech_rate")
        val KEY_MEANING_FIRST = booleanPreferencesKey("meaning_first")
        val KEY_MARKED = stringSetPreferencesKey("marked_collections")
        val KEY_WEB_DARK = booleanPreferencesKey("web_dark")
        val KEY_COINS = stringPreferencesKey("coin_state")

        const val LEARN_COIN_CAP = 60    // 20 new words/day × 3 (web onLearn)
        const val QUIZ_COIN_CAP = 120    // web quizCoinAward
        const val REVIEW_COIN_CAP = 40   // web reviewAward
        const val GOAL_COIN_CAP = 12     // web goalCheck flat award

        // Same default as the WebView state: Saturday..Thursday, Friday off.
        val DEFAULT_DAYS = java.time.DayOfWeek.entries
            .filter { it != java.time.DayOfWeek.FRIDAY }
            .map { it.name }.toSet()
    }
}
