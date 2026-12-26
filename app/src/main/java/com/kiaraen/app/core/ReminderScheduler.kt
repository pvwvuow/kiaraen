package com.kiaraen.app.core

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.kiaraen.app.MainActivity
import com.kiaraen.app.R
import com.kiaraen.app.data.local.AppPrefs
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.flow.first

/**
 * یادآور یادگیری — the approved reminder screen backed by a real notification.
 * Strategy: a cheap periodic worker (every ~30 min) checks the persisted
 * settings (enabled? selected weekday? not already reminded for that
 * scheduled date) and posts the reminder. Smart mode uses the learned
 * activity hour once enough real activity exists, otherwise the chosen
 * time. No SCHEDULE_EXACT_ALARM permission needed; ±30 min accuracy is
 * exactly right for a study nudge. TEST payload posts immediately.
 */
object ReminderScheduler {

    const val CHANNEL_ID = "kiara_reminder"
    private const val PERIODIC = "kiara-reminder-periodic"
    private const val TEST = "kiara-reminder-test"
    const val KEY_TEST = "test"
    private const val PREF_LAST_DAY = "remind_last_day"

    fun ensureChannel(context: Context) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CHANNEL_ID) == null) {
            nm.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_ID,
                    "یادآور یادگیری",
                    NotificationManager.IMPORTANCE_DEFAULT,
                ).apply { description = "یادآوری روزانه برای حفظ کردن واژه‌های نو" },
            )
        }
    }

    /** Keep the periodic checker alive; call after every settings change. */
    fun reschedule(context: Context, enabled: Boolean) {
        val wm = WorkManager.getInstance(context)
        if (!enabled) {
            wm.cancelUniqueWork(PERIODIC)
            return
        }
        // KEEP, never UPDATE: the periodic spec never changes (the worker
        // re-reads the settings on every run), and the web UI re-syncs the
        // reminder on every page load — UPDATE there would churn/reset the
        // 30-min cadence on every app open. KEEP is a no-op while the
        // checker is alive and re-creates it if it is ever missing
        // (restore to a new phone, cancelled work).
        wm.enqueueUniquePeriodicWork(
            PERIODIC,
            ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<ReminderWorker>(30, TimeUnit.MINUTES).build(),
        )
    }

    fun postTest(context: Context) {
        WorkManager.getInstance(context).enqueueUniqueWork(
            TEST,
            ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<ReminderWorker>()
                .setInputData(workDataOf(KEY_TEST to true))
                .build(),
        )
    }

    fun hasNotificationPermission(context: Context): Boolean =
        Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(
                context, Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED

    /** Permission granted, app notifications on, and channel not silenced. */
    fun canPost(context: Context): Boolean {
        if (!hasNotificationPermission(context)) return false
        ensureChannel(context)
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CHANNEL_ID)?.importance ==
            NotificationManager.IMPORTANCE_NONE
        ) return false
        return androidx.core.app.NotificationManagerCompat.from(context)
            .areNotificationsEnabled()
    }

    /** Returns true only when Android can actually show the notification. */
    internal fun post(context: Context): Boolean {
        if (!canPost(context)) return false
        // CLEAR_TOP + singleTop: a notification tap reuses the running
        // activity (onNewIntent) instead of stacking a second MainActivity
        // with its own WebView/session on top of the first.
        val intent = Intent(context, MainActivity::class.java).addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP,
        )
        val pi = PendingIntent.getActivity(
            context, 11, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_kiara)
            .setContentTitle("وقت کیاراست! 🌟")
            .setContentText("۱۰ دقیقه وقت بذار، هدف امروزت رو کامل کن.")
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        return runCatching {
            androidx.core.app.NotificationManagerCompat.from(context).notify(1001, notif)
            true
        }.getOrDefault(false)
    }

    internal fun remindedOn(context: Context, date: LocalDate): Boolean {
        val prefs = context.getSharedPreferences("kiara_reminder", Context.MODE_PRIVATE)
        return prefs.getInt(PREF_LAST_DAY, -1) == date.toEpochDay().toInt()
    }

    internal fun markReminded(context: Context, date: LocalDate) {
        val prefs = context.getSharedPreferences("kiara_reminder", Context.MODE_PRIVATE)
        // commit(), not apply(): this is the once-only mark. If the process
        // dies right after posting, an async apply() can be lost and the
        // next checker run posts the same day's reminder again.
        prefs.edit().putInt(PREF_LAST_DAY, date.toEpochDay().toInt()).commit()
    }

    /**
     * Most active local hour from real activity timestamps, circularly
     * smoothed (20:50 + 21:10 is one evening habit). -1 until there is
     * enough signal to call it a habit.
     */
    fun smartHourFromTimes(times: List<Long>): Int {
        val valid = times.filter { it > 0 }
        if (valid.size < 10) return -1
        val zone = ZoneId.systemDefault()
        val hist = IntArray(24)
        valid.forEach { ms ->
            hist[Instant.ofEpochMilli(ms).atZone(zone).hour]++
        }
        var best = -1
        var bestScore = -1
        for (h in 0..23) {
            val score = hist[h] * 2 + hist[(h + 23) % 24] + hist[(h + 1) % 24]
            if (score > bestScore) {
                bestScore = score
                best = h
            }
        }
        return best
    }
}

class ReminderWorker(appContext: Context, params: WorkerParameters) :
    CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val ctx = applicationContext
        return try {
            val isTest = inputData.getBoolean(ReminderScheduler.KEY_TEST, false)
            val prefs = AppPrefs(ctx)
            val enabled = prefs.remindEnabled.first()
            if (isTest) {
                ReminderScheduler.post(ctx)
                return Result.success()
            }
            if (!enabled) return Result.success()

            // Stored weekday names are ISO enum names (SATURDAY..FRIDAY) from
            // both the WebView and Compose. A display name ("Saturday") here
            // never matched, so the periodic reminder silently never fired.
            val days = prefs.remindDays.first().map { it.uppercase() }.toSet()
            val smart = prefs.remindSmart.first()
            var smartHour = prefs.remindSmartHour.first()
            if (smart) {
                /* Recompute from real activity on every run: enabling
                   smart before 10 activities stored -1 forever (only a
                   settings change recomputed it), so smart mode never
                   activated and a learned hour went stale. */
                val dao = com.kiaraen.app.data.local.KiaraDatabase.get(ctx).progressDao()
                val learned = ReminderScheduler.smartHourFromTimes(
                    dao.recentReviewTimesAll() + dao.recentQuizTimesAll(),
                )
                if (learned != smartHour) {
                    smartHour = learned
                    runCatching { prefs.setRemindSmartHour(learned) }
                }
            }
            val at = if (smart && smartHour in 0..23) {
                LocalTime.of(smartHour, 0)
            } else {
                // Coerce: a restored/corrupt prefs value outside 0..23 /
                // 0..59 must not throw here and silently kill every future
                // reminder (the catch below would swallow it forever).
                LocalTime.of(
                    prefs.remindHour.first().coerceIn(0, 23),
                    prefs.remindMinute.first().coerceIn(0, 59),
                )
            }
            val now = LocalDateTime.now()
            // Check today's schedule and yesterday's: a 22:00/23:00 reminder
            // delayed past midnight is still inside its 2h window, and it
            // belongs to the scheduled date (weekday + once-only mark).
            for (date in listOf(now.toLocalDate(), now.toLocalDate().minusDays(1))) {
                if (date.dayOfWeek.name !in days) continue
                val start = LocalDateTime.of(date, at)
                if (now.isBefore(start) || now.isAfter(start.plusMinutes(120))) continue
                if (ReminderScheduler.remindedOn(ctx, date)) continue
                // Mark only after a real post: if permission/channel was off,
                // granting it later inside the window must still remind.
                if (ReminderScheduler.post(ctx)) {
                    ReminderScheduler.markReminded(ctx, date)
                }
                break
            }
            Result.success()
        } catch (c: kotlinx.coroutines.CancellationException) {
            throw c // WorkManager stopping us is not a reminder failure
        } catch (t: Throwable) {
            Result.success() // a reminder failure must never surface to the user
        }
    }
}
