package com.kiaraen.app.ui.goal

import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.common.awardGoalCoinsIfReached
import com.kiaraen.app.ui.common.rememberUserId
import com.kiaraen.app.ui.kiara.ArchPanel
import com.kiaraen.app.ui.kiara.BigAction
import com.kiaraen.app.ui.kiara.ClayIcon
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
import java.time.LocalDate
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * هدف روزانه — from-scratch «شماره‌گیر هدف» (2026-12-26): today's
 * progress as a big dial on a yellow arch, the real 7-day week strip
 * (activity from review_log), goal orbs to pick from with a live
 * minutes estimate, and the save dock writing into AppPrefs.
 */
private val GOAL_OPTIONS = listOf(5, 10, 15, 20, 30)
private val GOAL_LABELS = listOf("آرام", "متوسط", "جدی", "پرتلاش", "حرفه‌ای")

@Composable
fun GoalScreen(onBack: () -> Unit) {
    val container = LocalAppContainer.current
    val uid = rememberUserId()
    val progressDao = container.database.progressDao()

    var goal by remember { mutableIntStateOf(10) }
    var streak by remember { mutableIntStateOf(0) }
    var todayDone by remember { mutableIntStateOf(0) }
    var week by remember { mutableStateOf(List(7) { 0 }) }
    var saved by remember { mutableStateOf(false) }

    LaunchedEffect(uid) {
        goal = runCatching { container.appPrefs.dailyGoal.first() }.getOrDefault(10)
        if (uid != com.kiaraen.app.ui.common.LOCAL_USER_ID) {
            if (runCatching { container.appPrefs.isGoalPendingPush() }.getOrDefault(false)) {
                // Newer local choice whose push never landed (offline save):
                // push it now instead of pulling the stale server goal over it
                if (container.authRepository.pushProfile(null, goal)) {
                    runCatching { container.appPrefs.setGoalPendingPush(false) }
                }
            } else {
                // cross-device goal lives in profiles.daily_goal (web syncs
                // it); a fresh phone otherwise kept the default 10 forever
                container.authRepository.pullProfile()?.dailyGoal
                    ?.takeIf { it in 1..200 }
                    ?.let { g ->
                        goal = g
                        runCatching { container.appPrefs.setDailyGoal(g) }
                        // a pulled lower goal may already be reached today
                        runCatching { awardGoalCoinsIfReached(container, progressDao, uid) }
                    }
            }
        }
        runCatching { container.progressRepository.refreshStats(uid) }
        streak = runCatching { progressDao.statsOnce(uid)?.currentStreak ?: 0 }.getOrDefault(0)
        val offset = java.util.TimeZone.getDefault().getOffset(System.currentTimeMillis()).toLong()
        val counts = runCatching { progressDao.goalCountsByDay(uid, offset) }.getOrDefault(emptyList())
        val byDay = counts.associate { it.day to it.cnt }
        val today = LocalDate.now()
        val todayIdx = (today.dayOfWeek.value + 1) % 7 // Sat=0..Fri=6
        val start = today.toEpochDay() - todayIdx
        week = (0..6).map { i -> byDay[start + i] ?: 0 }
        todayDone = week[todayIdx]
    }

    val minutes = ((goal + 1) / 2).coerceIn(3, 30) // ~2 words/min feel

    Column(
        Modifier.fillMaxSize().stageBackground().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = "هدف روزانه",
                subtitle = "${faNum(goal)} واژه در روز",
                kicker = "شماره‌گیر هدف",
                icon = R.drawable.clay_target,
                onBack = onBack,
            )

            Spacer(Modifier.height(14.dp))
            // dial arch
            ArchPanel {
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 22.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        KickerPill("امروز", onGold = true)
                        Spacer(Modifier.weight(1f))
                        Row(
                            Modifier
                                .background(Color.White.copy(alpha = 0.55f), CircleShape)
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            ClayIcon(R.drawable.clay_flame, 26.dp)
                            Spacer(Modifier.width(6.dp))
                            Text(
                                "${faNum(streak)} روز پیوسته",
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = OnGold,
                            )
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    Box(contentAlignment = Alignment.Center) {
                        GoalDial(
                            fraction = (todayDone.toFloat() / goal.coerceAtLeast(1)).coerceIn(0f, 1f),
                            modifier = Modifier.size(156.dp),
                        )
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(
                                faNum(todayDone),
                                fontFamily = Lalezar,
                                fontSize = 44.sp,
                                lineHeight = 46.sp,
                                color = OnGold,
                            )
                            Text(
                                "از ${faNum(goal)} واژهٔ امروز",
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = OnGold.copy(alpha = 0.72f),
                            )
                        }
                    }
                    Spacer(Modifier.height(36.dp))
                }
            }

            // week strip on the overlapping sheet
            StageSheet(Modifier.padding(horizontal = 10.dp).overlapUp(30.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("هدف این هفته", fontSize = 15.sp, fontWeight = FontWeight.Black, color = Ink)
                    Spacer(Modifier.weight(1f))
                    KickerPill("${faNum(week.count { it >= goal })} از ۷ روز کامل")
                }
                Spacer(Modifier.height(15.dp))
                WeekActivity(week, goal)
                Spacer(Modifier.height(13.dp))
                Text(
                    "تا یادگیری امروز می‌شود ${faNum(streak + 1)} روز پیوسته!",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = Muted,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            StageSection("هدفِ روزانه‌ات چند واژه باشه؟")
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Bottom,
            ) {
                GOAL_OPTIONS.forEachIndexed { i, g ->
                    val selected = g == goal
                    val orb = if (selected) 64.dp else 52.dp
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(
                            Modifier
                                .size(orb)
                                .shadow(
                                    if (selected) 9.dp else 5.dp, CircleShape,
                                    ambientColor = CardShadow, spotColor = CardShadow,
                                )
                                .background(if (selected) Gold else Cream, CircleShape)
                                .border(1.5.dp, if (selected) Gold else Line, CircleShape)
                                .selectable(selected = selected, role = Role.RadioButton) { goal = g; saved = false },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                faNum(g),
                                fontSize = if (selected) 20.sp else 17.sp,
                                fontWeight = FontWeight.Black,
                                color = if (selected) OnGold else Ink,
                            )
                        }
                        Spacer(Modifier.height(8.dp))
                        Text(
                            GOAL_LABELS[i],
                            fontSize = 11.sp,
                            fontWeight = if (selected) FontWeight.Black else FontWeight.SemiBold,
                            color = if (selected) GoldDark else Muted,
                            maxLines = 1,
                        )
                    }
                }
            }

            Spacer(Modifier.height(20.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                InfoTile(
                    icon = R.drawable.clay_clock,
                    text = "حدود ${faNum(minutes)} دقیقه در روز",
                    modifier = Modifier.weight(1f),
                )
                InfoTile(
                    icon = R.drawable.clay_coin,
                    // web goalCheck(): completing the daily goal pays a flat 12
                    text = "کامل‌کردن هدف: ${faNum(12)} سکه",
                    modifier = Modifier.weight(1f),
                )
            }

            Spacer(Modifier.height(22.dp))
            BigAction(
                text = "ذخیرهٔ هدف روزانه",
                onClick = {
                    // writeScope: leaving right after the tap cancelled the
                    // composition-scope save/push; saved only on local success
                    val chosen = goal
                    container.writeScope.launch {
                        val ok = runCatching {
                            container.appPrefs.setDailyGoal(chosen)
                            container.appPrefs.setGoalPendingPush(true)
                        }.isSuccess
                        // lowering the goal to an already-reached number
                        // pays the 12 goal coins now (web goalCheck on
                        // save); the once-per-day fence prevents doubles
                        if (ok) runCatching {
                            awardGoalCoinsIfReached(container, progressDao, uid)
                        }
                        // profiles.daily_goal — same row the WebView syncs
                        if (ok && container.authRepository.pushProfile(null, chosen)) {
                            runCatching { container.appPrefs.setGoalPendingPush(false) }
                        }
                        saved = ok
                    }
                },
                icon = R.drawable.clay_check,
                modifier = Modifier.fillMaxWidth(),
            )
            if (saved) {
                Spacer(Modifier.height(12.dp))
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ClayIcon(R.drawable.clay_check, 26.dp)
                    Spacer(Modifier.width(7.dp))
                    Text(
                        "ذخیره شد",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Black,
                        color = GoldDark,
                    )
                }
            }
            Spacer(Modifier.height(30.dp))
        }
    }
}


/** Today's dial — white arc over a translucent track, round caps. */
@Composable
private fun GoalDial(fraction: Float, modifier: Modifier = Modifier) {
    val f = fraction.coerceIn(0f, 1f)
    Canvas(modifier) {
        val stroke = size.width * 0.085f
        val inset = stroke / 2
        val arcSize = Size(size.width - stroke, size.height - stroke)
        drawArc(
            color = Color.White.copy(alpha = 0.45f),
            startAngle = -90f,
            sweepAngle = 360f,
            useCenter = false,
            topLeft = Offset(inset, inset),
            size = arcSize,
            style = Stroke(width = stroke, cap = StrokeCap.Round),
        )
        if (f > 0f) {
            drawArc(
                color = Color.White,
                startAngle = -90f,
                sweepAngle = 360f * f,
                useCenter = false,
                topLeft = Offset(inset, inset),
                size = arcSize,
                style = Stroke(width = stroke, cap = StrokeCap.Round),
            )
        }
    }
}

@Composable
private fun InfoTile(icon: Int, text: String, modifier: Modifier = Modifier) {
    Row(
        modifier
            .shadow(6.dp, RoundedCornerShape(22.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .clip(RoundedCornerShape(22.dp))
            .background(Cream, RoundedCornerShape(22.dp))
            .border(1.dp, Line, RoundedCornerShape(22.dp))
            .padding(horizontal = 13.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ClayIcon(icon, 38.dp)
        Spacer(Modifier.width(9.dp))
        Text(
            text,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.Bold,
            color = Ink,
            lineHeight = 19.sp,
        )
    }
}

/** Week strip — flame discs for complete days, counts for partial ones. */
@Composable
private fun WeekActivity(week: List<Int>, goal: Int) {
    val labels = listOf("ش", "ی", "د", "س", "چ", "پ", "ج")
    val todayIdx = (LocalDate.now().dayOfWeek.value + 1) % 7
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        week.forEachIndexed { i, count ->
            val complete = count >= goal
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Box(
                    Modifier
                        .size(42.dp)
                        .background(
                            when {
                                complete -> Gold
                                count > 0 -> GoldLight
                                else -> IceCream
                            },
                            CircleShape,
                        )
                        .border(
                            if (i == todayIdx) 2.dp else 0.dp,
                            if (i == todayIdx) Gold else Color.Transparent,
                            CircleShape,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    if (complete) {
                        ClayIcon(R.drawable.clay_flame, 30.dp)
                    } else if (count > 0) {
                        Text(
                            faNum(count),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Black,
                            color = Ink,
                        )
                    }
                }
                Spacer(Modifier.height(6.dp))
                Text(
                    labels[i],
                    fontSize = 11.5.sp,
                    fontWeight = if (i == todayIdx) FontWeight.Black else FontWeight.SemiBold,
                    color = if (i == todayIdx) Ink else Muted,
                )
            }
        }
    }
}
