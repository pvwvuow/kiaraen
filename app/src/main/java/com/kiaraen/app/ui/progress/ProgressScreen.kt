package com.kiaraen.app.ui.progress

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.data.local.ReviewDayCount
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.common.rememberUserId
import com.kiaraen.app.ui.kiara.ArchPanel
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.KickerPill
import com.kiaraen.app.ui.kiara.StageSection
import com.kiaraen.app.ui.kiara.StageSheet
import com.kiaraen.app.ui.kiara.StatBlock
import com.kiaraen.app.ui.kiara.SunnyHeader
import com.kiaraen.app.ui.kiara.TubeProgress
import com.kiaraen.app.ui.kiara.faNum
import com.kiaraen.app.ui.kiara.overlapUp
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.CapsuleGradient
import com.kiaraen.app.ui.theme.CardShadow
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldDark
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.IceCream
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold
import java.time.LocalDate
import kotlinx.coroutines.flow.first

/**
 * تب «پیشرفت» — from-scratch «پوستر پیشرفت» (2026-12-26): mastery ring
 * on a vivid arch with the current level, asymmetric stat bento, the
 * week as a skyline of clay bars, a rocket quick-quiz banner and an
 * icon ledger of the long-term numbers. All values are real local data.
 */
@Composable
fun ProgressScreen(onOpenQuiz: (String) -> Unit = {}) {
    val container = LocalAppContainer.current
    val uid = rememberUserId()
    val progressDao = container.database.progressDao()
    val contentDao = container.database.contentDao()

    val statsFlow = remember(uid) { progressDao.stats(uid) }
    val learnedFlow = remember(uid) { progressDao.learnedCount(uid) }
    val stats by statsFlow.collectAsState(initial = null)
    val learned by learnedFlow.collectAsState(initial = 0)

    var week by remember { mutableStateOf<List<Int>>(List(7) { 0 }) }
    /* Per-level word counts, loaded once; levelInfo below is DERIVED from
       them + the live stats/learned flows. It used to be computed inside
       LaunchedEffect(uid) from the initial stats=null/learned=0 snapshot
       and never recomputed, so the poster stuck on the first level. */
    var levelCounts by remember { mutableStateOf<List<Pair<String, Int>>>(emptyList()) }

    var coins by remember { mutableIntStateOf(0) }
    LaunchedEffect(uid) {
        runCatching { container.progressRepository.refreshStats(uid) }
        coins = runCatching { container.appPrefs.coinBalanceOnce() }.getOrDefault(0)
        val offset = java.util.TimeZone.getDefault().getOffset(System.currentTimeMillis()).toLong()
        val counts: List<ReviewDayCount> =
            runCatching { progressDao.reviewCountsByDay(uid, offset) }.getOrDefault(emptyList())
        val byDay = counts.associate { it.day to it.cnt }
        val today = LocalDate.now()
        val todayIdx = (today.dayOfWeek.value + 1) % 7 // Sat=0..Fri=6
        val start = today.toEpochDay() - todayIdx
        week = (0..6).map { i -> byDay[start + i] ?: 0 }

        levelCounts = runCatching {
            contentDao.levels().first()
                .map { lv -> lv.id to contentDao.wordCountOf(lv.id).first() }
        }.getOrDefault(emptyList())
    }

    val reviews = stats?.totalReviews ?: 0
    val correct = stats?.totalCorrect ?: 0
    val accuracy = if (reviews == 0) 0 else (correct * 100) / reviews
    val mastered = stats?.totalMastered ?: 0
    val totalLearnedVal = maxOf(stats?.totalLearned ?: 0, learned)
    val masteryFraction = if (totalLearnedVal == 0) 0f else mastered.toFloat() / totalLearnedVal

    // current CEFR level by cumulative learned words — reactive to
    // stats/learned, so refreshStats/pull updates move the poster too
    val levelInfo = remember(levelCounts, totalLearnedVal) {
        if (levelCounts.isEmpty()) null
        else {
            var cum = 0
            var current = levelCounts.first().first
            var toNext = 0
            var fraction = 1f
            for ((levelId, cnt) in levelCounts) {
                if (totalLearnedVal < cum + cnt) {
                    current = levelId
                    toNext = cum + cnt - totalLearnedVal
                    fraction = if (cnt > 0) (totalLearnedVal - cum).toFloat() / cnt else 1f
                    break
                }
                cum += cnt
                current = levelId
                toNext = 0
                fraction = 1f
            }
            Triple(current, toNext, fraction.coerceIn(0.05f, 1f))
        }
    }

    Column(
        Modifier.fillMaxSize().stageBackground().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = "پیشرفت تو",
                subtitle = "هر روز بهتر از دیروز",
                kicker = "پوستر پیشرفت",
                icon = R.drawable.clay_chart,
            )

            Spacer(Modifier.height(14.dp))
            // arch poster: mastery ring + level
            ArchPanel {
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 22.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        KickerPill("سطح فعلی: ${levelInfo?.first ?: "A1"}", onGold = true)
                        Spacer(Modifier.weight(1f))
                        ClayIcon(R.drawable.clay_medal, 38.dp)
                    }
                    Spacer(Modifier.height(10.dp))
                    Box(contentAlignment = Alignment.Center) {
                        MasteryRing(masteryFraction, Modifier.size(144.dp))
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(
                                faNum((masteryFraction * 100).toInt()) + "٪",
                                fontSize = 30.sp,
                                fontWeight = FontWeight.Black,
                                color = OnGold,
                            )
                            Text(
                                "تسلط واژه‌ها",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = OnGold.copy(alpha = 0.72f),
                            )
                        }
                    }
                    Spacer(Modifier.height(14.dp))
                    TubeProgress(
                        fraction = levelInfo?.third ?: 0.05f,
                        height = 12.dp,
                        onGold = true,
                    )
                    Spacer(Modifier.height(9.dp))
                    Text(
                        if ((levelInfo?.second ?: 0) > 0) {
                            "${faNum(levelInfo?.second ?: 0)} واژه تا سطح بعد"
                        } else {
                            "همه واژه‌های این سطح رو گرفتی"
                        },
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = OnGold,
                    )
                    Spacer(Modifier.height(30.dp))
                }
            }

            // stat bento overlapping the arch
            Column(Modifier.padding(horizontal = 8.dp).overlapUp(26.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    StatBlock(
                        icon = R.drawable.clay_book,
                        value = faNum(totalLearnedVal),
                        label = "واژه آموخته",
                        modifier = Modifier.weight(1.2f),
                    )
                    StatBlock(
                        icon = R.drawable.clay_flame,
                        value = faNum(stats?.currentStreak ?: 0),
                        label = "روز پیوسته",
                        modifier = Modifier.weight(1f),
                        filled = true,
                    )
                }
                Spacer(Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    StatBlock(
                        icon = R.drawable.clay_coin,
                        value = faNum(stats?.totalXp ?: 0),
                        label = "امتیاز XP",
                        modifier = Modifier.weight(1f),
                    )
                    StatBlock(
                        icon = R.drawable.clay_target,
                        value = "$accuracy٪",
                        label = "دقت تمرین‌ها",
                        modifier = Modifier.weight(1.2f),
                    )
                }
            }

            StageSection("فعالیت این هفته")
            WeekSkyline(week)

            Spacer(Modifier.height(18.dp))
            // quick-quiz rocket banner
            Row(
                Modifier
                    .fillMaxWidth()
                    .shadow(9.dp, RoundedCornerShape(28.dp), ambientColor = CardShadow, spotColor = CardShadow)
                    .clip(RoundedCornerShape(28.dp))
                    .background(Gold, RoundedCornerShape(28.dp))
                    .clickable(role = Role.Button) { onOpenQuiz("review") }
                    .padding(horizontal = 18.dp, vertical = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                ClayIcon(R.drawable.clay_rocket, 46.dp)
                Spacer(Modifier.width(13.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        "آزمون سریع",
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Black,
                        color = OnGold,
                    )
                    Text(
                        "چند سوال جواب بده و امتیاز جمع کن",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = OnGold.copy(alpha = 0.72f),
                    )
                }
                Box(
                    Modifier
                        .size(46.dp)
                        .background(Color.White.copy(alpha = 0.55f), CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    ClayIcon(R.drawable.clay_arrow_back, 26.dp)
                }
            }

            StageSection("دفتر رکوردها")
            StageSheet {
                LedgerRow(R.drawable.clay_graduation, "تسلط کامل", faNum(mastered))
                LedgerDivider()
                LedgerRow(
                    R.drawable.clay_flame,
                    "رکورد استریک",
                    "${faNum(stats?.longestStreak ?: 0)} روز",
                )
                LedgerDivider()
                LedgerRow(R.drawable.clay_refresh, "کل مرورها", faNum(reviews))
                LedgerDivider()
                LedgerRow(R.drawable.clay_coin, "امتیاز XP", faNum(stats?.totalXp ?: 0))
                LedgerDivider()
                LedgerRow(R.drawable.clay_coin, "سکه‌ها", faNum(coins))
            }
            Text(
                "این آمار آفلاین از داده‌های محلی ساخته می‌شود و با ورود به حساب بین دستگاه‌ها همگام می‌شود.",
                fontSize = 11.sp,
                lineHeight = 18.sp,
                color = Muted,
                modifier = Modifier.padding(top = 12.dp, bottom = 28.dp),
            )
        }
    }
}


/** Mastery ring on the gold arch — white arc over a translucent track. */
@Composable
private fun MasteryRing(fraction: Float, modifier: Modifier = Modifier) {
    val f = fraction.coerceIn(0f, 1f)
    Canvas(modifier) {
        val stroke = size.width * 0.105f
        val inset = stroke / 2
        val arcSize = Size(size.width - stroke, size.height - stroke)
        drawArc(
            color = Color.White.copy(alpha = 0.45f),
            startAngle = -90f,
            sweepAngle = 360f,
            useCenter = false,
            topLeft = Offset(inset, inset),
            size = arcSize,
            style = Stroke(width = stroke),
        )
        if (f > 0f) {
            drawArc(
                color = Color.White,
                startAngle = -90f,
                sweepAngle = 360f * f,
                useCenter = false,
                topLeft = Offset(inset, inset),
                size = arcSize,
                style = Stroke(width = stroke),
            )
        }
    }
}

/** The week as a skyline: clay bars, today vivid with its count on top. */
@Composable
private fun WeekSkyline(week: List<Int>) {
    val labels = listOf("ش", "ی", "د", "س", "چ", "پ", "ج")
    val todayIdx = (LocalDate.now().dayOfWeek.value + 1) % 7
    StageSheet {
        val maxV = maxOf(week.maxOrNull() ?: 0, 1)
        Row(
            Modifier.fillMaxWidth().height(128.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            week.forEachIndexed { i, v ->
                Column(
                    Modifier.weight(1f).fillMaxHeight(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Bottom,
                ) {
                    if (v > 0) {
                        Text(
                            faNum(v),
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Black,
                            color = if (i == todayIdx) GoldDark else Muted,
                        )
                        Spacer(Modifier.height(5.dp))
                    }
                    val hFrac = (v.toFloat() / maxV).coerceIn(if (v > 0) 0.10f else 0.035f, 1f)
                    Box(
                        Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                        contentAlignment = Alignment.BottomCenter,
                    ) {
                        Canvas(
                            Modifier
                                .fillMaxWidth(0.66f)
                                .fillMaxHeight(hFrac),
                        ) {
                            val r = size.width / 2
                            if (i == todayIdx) {
                                drawRoundRect(
                                    brush = CapsuleGradient,
                                    cornerRadius = CornerRadius(r, r),
                                )
                            } else {
                                drawRoundRect(
                                    color = IceCream,
                                    cornerRadius = CornerRadius(r, r),
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(9.dp))
                    Box(
                        Modifier
                            .size(30.dp)
                            .background(if (i == todayIdx) Gold else GoldLight, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            labels[i],
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Black,
                            color = if (i == todayIdx) OnGold else Muted,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun LedgerRow(icon: Int, label: String, value: String) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ClayIcon(icon, 34.dp)
        Spacer(Modifier.width(12.dp))
        Text(
            label,
            fontSize = 14.5.sp,
            fontWeight = FontWeight.Bold,
            color = Ink,
            modifier = Modifier.weight(1f),
        )
        Text(value, fontSize = 15.sp, fontWeight = FontWeight.Black, color = GoldDark)
    }
}

@Composable
private fun LedgerDivider() {
    Box(
        Modifier
            .fillMaxWidth()
            .padding(start = 52.dp)
            .height(1.dp)
            .background(Line),
    )
}
