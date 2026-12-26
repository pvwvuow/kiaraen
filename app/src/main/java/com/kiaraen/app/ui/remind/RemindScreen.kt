package com.kiaraen.app.ui.remind

import android.Manifest
import android.os.Build
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.core.ReminderScheduler
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.kiara.ArchPanel
import com.kiaraen.app.ui.kiara.BigAction
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.KiaraSwitch
import com.kiaraen.app.ui.kiara.KickerPill
import com.kiaraen.app.ui.kiara.StageSection
import com.kiaraen.app.ui.kiara.StageSheet
import com.kiaraen.app.ui.kiara.SunnyHeader
import com.kiaraen.app.ui.kiara.faNum
import com.kiaraen.app.ui.kiara.overlapUp
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.CardShadow
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldDark
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.IceCream
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Lalezar
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold
import java.time.DayOfWeek
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * یادآور یادگیری — from-scratch «ساعت آفتابی» (2026-12-26) wired to a
 * REAL notification: the time stands huge on a yellow arch, quick times
 * ride a sun arc, weekdays are orbs, smart-time switch, and
 * «آزمایش یادآور» posting immediately. Settings persist in AppPrefs;
 * ReminderScheduler keeps a 30-min checker.
 */
private val TIME_CHIPS = listOf(8 to 0, 14 to 0, 20 to 0, 22 to 0)

@Composable
fun RemindScreen(onBack: () -> Unit) {
    val container = LocalAppContainer.current
    val context = LocalContext.current

    var enabled by remember { mutableStateOf(false) }
    var hour by remember { mutableStateOf(20) }
    var minute by remember { mutableStateOf(0) }
    var days by remember { mutableStateOf(DayOfWeek.entries.map { it.name }.toSet()) }
    var smart by remember { mutableStateOf(false) }
    var smartHour by remember { mutableStateOf(-1) }
    var loaded by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        enabled = container.appPrefs.remindEnabled.first()
        hour = container.appPrefs.remindHour.first()
        minute = container.appPrefs.remindMinute.first()
        days = container.appPrefs.remindDays.first()
        smart = container.appPrefs.remindSmart.first()
        smartHour = container.appPrefs.remindSmartHour.first()
        loaded = true
    }

    var persistJob by remember { mutableStateOf<kotlinx.coroutines.Job?>(null) }
    fun persist() {
        // A toggle before the stored settings load would persist the
        // defaults over them; the load then reverts the UI to the stored
        // values, leaving prefs/scheduler silently mismatched.
        if (!loaded) return
        val e = enabled; val h = hour; val m = minute; val d = days; val s = smart
        /* Rapid toggles launched overlapping persists; the smart-hour DAO
           read let an older write land after a newer one and resurrect
           stale settings. Only the latest persist may write. */
        persistJob?.cancel()
        // writeScope: exiting right after a toggle cancelled the
        // composition-scope persist (smart-hour DAO read delays it)
        persistJob = container.writeScope.launch {
            // Smart hour comes from this user's real review/quiz activity;
            // -1 (not enough signal) keeps the chosen time in charge.
            val sh = if (s) {
                runCatching {
                    val uid = container.authRepository.currentUserId() ?: "local"
                    val dao = container.database.progressDao()
                    ReminderScheduler.smartHourFromTimes(
                        dao.recentReviewTimes(uid) + dao.recentQuizTimes(uid),
                    )
                }.getOrDefault(-1)
            } else {
                -1
            }
            smartHour = sh
            runCatching { container.appPrefs.setReminder(e, h, m, d, s, sh) }
            runCatching { ReminderScheduler.reschedule(context, e) }
        }
    }

    val notifPermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted || Build.VERSION.SDK_INT < 33) {
            ReminderScheduler.postTest(context)
        } else {
            Toast.makeText(
                context, "بدون اجازهٔ اعلان، یادآور نمی‌رسه", Toast.LENGTH_LONG,
            ).show()
        }
    }
    val enablePermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (!granted && Build.VERSION.SDK_INT >= 33) {
            Toast.makeText(
                context, "بدون اجازهٔ اعلان، یادآور نمی‌رسه", Toast.LENGTH_LONG,
            ).show()
        }
    }
    val effectiveHour = if (smart && smartHour in 0..23) smartHour else hour
    val effectiveMinute = if (smart && smartHour in 0..23) 0 else minute

    Column(
        Modifier.fillMaxSize().stageBackground().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = "یادآور یادگیری",
                subtitle = when {
                    !enabled -> "یادآور خاموش است"
                    days.isEmpty() -> "هیچ روزی انتخاب نشده؛ یادآور نمی‌رسه"
                    smart && smartHour in 0..23 ->
                        "زمان هوشمند · حدود ساعت ${faNum(effectiveHour)}:۰۰"
                    smart -> "زمان هوشمند بعد از چند فعالیت فعال می‌شود؛ فعلاً ساعت " +
                        "${faNum(hour)}:${"%02d".format(minute).map { if (it.isDigit()) faNum(it.digitToInt()) else it.toString() }.joinToString("")}"
                    else -> "هر روز ساعت ${faNum(hour)}:${"%02d".format(minute).map { if (it.isDigit()) faNum(it.digitToInt()) else it.toString() }.joinToString("")}"
                },
                kicker = "ساعت آفتابی",
                icon = R.drawable.clay_bell,
                onBack = onBack,
            )

            Spacer(Modifier.height(14.dp))
            ArchPanel {
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 22.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        KickerPill(if (enabled) "یادآور روشنه" else "یادآور خاموشه", onGold = true)
                        Spacer(Modifier.weight(1f))
                        ClayIcon(R.drawable.clay_clock, 40.dp)
                    }
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "%02d:%02d".format(effectiveHour, effectiveMinute)
                            .map { if (it.isDigit()) faNum(it.digitToInt()).toString() else it.toString() }
                            .joinToString(""),
                        fontFamily = Lalezar,
                        fontSize = 60.sp,
                        lineHeight = 66.sp,
                        color = OnGold,
                        textAlign = TextAlign.Center,
                    )
                    Text(
                        "ساعت یادآور روزانهٔ تو",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = OnGold.copy(alpha = 0.72f),
                    )
                    Spacer(Modifier.height(38.dp))
                }
            }

            // master switch sheet overlapping the arch
            StageSheet(Modifier.padding(horizontal = 10.dp).overlapUp(32.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier
                            .size(50.dp)
                            .background(GoldLight, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        ClayIcon(R.drawable.clay_bell, 38.dp)
                    }
                    Spacer(Modifier.width(13.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            "یادآور روزانه",
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Black,
                            color = Ink,
                        )
                        Text(
                            "یادت می‌ندازه بالاتر بری که امروز را تمام کنی",
                            fontSize = 11.5.sp,
                            color = Muted,
                        )
                    }
                    KiaraSwitch(on = enabled, onChange = {
                        enabled = it
                        persist()
                        if (it && !ReminderScheduler.canPost(context) &&
                            Build.VERSION.SDK_INT >= 33
                        ) {
                            enablePermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                        }
                    })
                }
            }

            StageSection("ساعت‌های سریع")
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Bottom,
            ) {
                TIME_CHIPS.forEachIndexed { i, (h, m) ->
                    val selected = h == hour && m == minute
                    val lift = listOf(18, 0, 0, 18)[i]
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.offset(y = lift.dp),
                    ) {
                        Box(
                            Modifier
                                .size(if (selected) 70.dp else 58.dp)
                                .shadow(
                                    if (selected) 9.dp else 5.dp, CircleShape,
                                    ambientColor = CardShadow, spotColor = CardShadow,
                                )
                                .background(if (selected) Gold else Cream, CircleShape)
                                .border(1.5.dp, if (selected) Gold else Line, CircleShape)
                                .selectable(selected = selected, role = Role.RadioButton) {
                                    hour = h; minute = m; persist()
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                ClayIcon(
                                    when (h) {
                                        8 -> R.drawable.clay_sun
                                        14 -> R.drawable.clay_cloud_sun
                                        20 -> R.drawable.clay_moon
                                        else -> R.drawable.clay_star
                                    },
                                    if (selected) 34.dp else 28.dp,
                                )
                                Text(
                                    faNum(h) + ":" + faNum(m) + "۰",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Black,
                                    color = if (selected) OnGold else Ink,
                                )
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                        Text(
                            when (h) {
                                8 -> "صبح"
                                14 -> "ظهر"
                                20 -> "شب"
                                else -> "آخر شب"
                            },
                            fontSize = 11.sp,
                            fontWeight = if (selected) FontWeight.Black else FontWeight.SemiBold,
                            color = if (selected) GoldDark else Muted,
                        )
                    }
                }
            }

            StageSection(
                "روزهای هفته",
                actionText = "${faNum(days.size)} روز فعال است",
            )
            StageSheet {
                WeekdayOrbs(days) { picked ->
                    days = picked
                    persist()
                }
            }

            Spacer(Modifier.height(16.dp))
            StageSheet {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier
                            .size(50.dp)
                            .background(GoldLight, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        ClayIcon(R.drawable.clay_bulb, 36.dp)
                    }
                    Spacer(Modifier.width(13.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            "زمان هوشمند",
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Black,
                            color = Ink,
                        )
                        Text(
                            "در ساعتی که بیشتر یاد می‌گیری خبرت می‌کنیم",
                            fontSize = 11.5.sp,
                            color = Muted,
                        )
                    }
                    KiaraSwitch(on = smart, onChange = {
                        smart = it
                        persist()
                    })
                }
            }

            Spacer(Modifier.height(22.dp))
            BigAction(
                text = "آزمایش یادآور",
                onClick = {
                    if (ReminderScheduler.canPost(context)) {
                        ReminderScheduler.postTest(context)
                    } else if (Build.VERSION.SDK_INT >= 33) {
                        notifPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                    }
                },
                icon = R.drawable.clay_bell,
                filled = false,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(30.dp))
        }
    }
}


/** Weekday orbs — Saturday first on the right (RTL), gold when active. */
@Composable
private fun WeekdayOrbs(selected: Set<String>, onChange: (Set<String>) -> Unit) {
    val labels = listOf(
        "ش" to DayOfWeek.SATURDAY, "ی" to DayOfWeek.SUNDAY, "د" to DayOfWeek.MONDAY,
        "س" to DayOfWeek.TUESDAY, "چ" to DayOfWeek.WEDNESDAY, "پ" to DayOfWeek.THURSDAY,
        "ج" to DayOfWeek.FRIDAY,
    )
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        labels.forEach { (label, day) ->
            val on = day.name in selected
            Box(
                Modifier
                    .size(44.dp)
                    .background(if (on) Gold else IceCream, CircleShape)
                    .border(1.5.dp, if (on) Gold else Line, CircleShape)
                    .toggleable(value = on, role = Role.Checkbox) {
                        onChange(if (on) selected - day.name else selected + day.name)
                    },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    label,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Black,
                    color = if (on) OnGold else Muted,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}
