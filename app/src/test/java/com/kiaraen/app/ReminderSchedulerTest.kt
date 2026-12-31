package com.kiaraen.app

import android.app.NotificationManager
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.kiaraen.app.core.ReminderScheduler
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows
import org.robolectric.annotation.Config

/**
 * Reminder notification proof without a device (Mohammad: «فکر کنم
 * نوتیفیکیشن اپ اصلا کار نمی‌کنه» — he is not the tester).
 * Android 8 (his Galaxy S9+, sdk 26): no runtime permission exists;
 * channel creation + post must simply work. Android 13+ (sdk 33):
 * without POST_NOTIFICATIONS the post must honestly report false.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [34])
class ReminderSchedulerTest {

    private val ctx: Context get() = ApplicationProvider.getApplicationContext()

    @Test
    @Config(sdk = [26])
    fun `android 8 channel created and reminder posts`() {
        assertTrue(ReminderScheduler.hasNotificationPermission(ctx))
        ReminderScheduler.ensureChannel(ctx)
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = nm.getNotificationChannel(ReminderScheduler.CHANNEL_ID)
        assertNotNull(channel)
        assertEquals(NotificationManager.IMPORTANCE_DEFAULT, channel!!.importance)
        assertTrue(ReminderScheduler.canPost(ctx))
        assertTrue(ReminderScheduler.post(ctx))
        val shadow = Shadows.shadowOf(nm)
        assertEquals(1, shadow.allNotifications.size)
        assertEquals(
            "وقت کیاراست! 🌟",
            shadow.allNotifications[0].extras
                .getCharSequence(android.app.Notification.EXTRA_TITLE)?.toString(),
        )
    }

    @Test
    @Config(sdk = [26])
    fun `android 8 silenced channel reports cannot post`() {
        ReminderScheduler.ensureChannel(ctx)
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = nm.getNotificationChannel(ReminderScheduler.CHANNEL_ID)!!
        channel.importance = NotificationManager.IMPORTANCE_NONE
        nm.createNotificationChannel(channel)
        assertFalse(ReminderScheduler.canPost(ctx))
        assertFalse(ReminderScheduler.post(ctx))
    }

    @Test
    @Config(sdk = [33])
    fun `android 13 without permission cannot post`() {
        assertFalse(ReminderScheduler.hasNotificationPermission(ctx))
        assertFalse(ReminderScheduler.canPost(ctx))
        assertFalse(ReminderScheduler.post(ctx))
    }

    @Test
    fun `smart hour needs real signal`() {
        assertEquals(-1, ReminderScheduler.smartHourFromTimes(emptyList()))
        assertEquals(-1, ReminderScheduler.smartHourFromTimes(listOf(1L, 2L, 3L)))
    }
}
