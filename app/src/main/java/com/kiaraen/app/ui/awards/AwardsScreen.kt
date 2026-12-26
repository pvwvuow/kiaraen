package com.kiaraen.app.ui.awards

import androidx.compose.foundation.Image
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.common.rememberUserId
import com.kiaraen.app.ui.kiara.ArchPanel
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.KickerPill
import com.kiaraen.app.ui.kiara.StageSheet
import com.kiaraen.app.ui.kiara.SunnyHeader
import com.kiaraen.app.ui.kiara.TubeProgress
import com.kiaraen.app.ui.kiara.faNum
import com.kiaraen.app.ui.kiara.overlapUp
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold

/**
 * دستاوردها — from-scratch «سکوی قهرمانی» (2026-12-26): a trophy arch
 * with the unlock count, then the medal wall — unlocked badges in full
 * colour on gold discs, locked ones grayscale with their condition
 * written underneath. Conditions are REAL stats from user_stats.
 */
private data class Badge(
    val res: Int,
    val label: String,
    val hint: String,
    val unlocked: (com.kiaraen.app.data.local.UserStatsEntity) -> Boolean,
)

@Composable
fun AwardsScreen(onBack: () -> Unit) {
    val container = LocalAppContainer.current
    val uid = rememberUserId()
    val progressDao = container.database.progressDao()

    var stats by remember { mutableStateOf<com.kiaraen.app.data.local.UserStatsEntity?>(null) }
    LaunchedEffect(uid) {
        runCatching { container.progressRepository.refreshStats(uid) }
        stats = runCatching { progressDao.statsOnce(uid) }.getOrNull()
            ?: com.kiaraen.app.data.local.UserStatsEntity(userId = uid)
    }

    val s = stats
    val badges = remember(s) {
        listOf(
            Badge(R.drawable.clay_trophy, "اولین مجموعه", "۱ واژه یاد بگیر") { it.totalLearned >= 1 },
            Badge(R.drawable.clay_books, "۱۰۰ واژه", "۱۰۰ واژه یاد بگیر") { it.totalLearned >= 100 },
            Badge(R.drawable.clay_flame, "۷ روز پیوسته", "۷ روز پشت سر هم تمرین کن") { it.currentStreak >= 7 },
            Badge(R.drawable.clay_stairs, "سطح A2", "۳۰۰ واژه یاد بگیر") { it.totalLearned >= 300 },
            Badge(R.drawable.clay_coin, "۱۰۰۰ امتیاز", "۱۰۰۰ امتیاز XP جمع کن") { it.totalXp >= 1000 },
            Badge(R.drawable.clay_crown, "هفتهٔ کامل", "رکورد استریک ۷ روز") { it.longestStreak >= 7 },
            Badge(R.drawable.clay_star, "شب امتحان", "۱۰۰ مرور انجام بده") { it.totalReviews >= 100 },
            Badge(R.drawable.clay_chest, "اولین آزمون", "۱ آزمون بده") { it.totalQuizAttempts >= 1 },
            Badge(R.drawable.clay_gift, "هفته‌ی kiara", "رکورد استریک ۳۰ روز") { it.longestStreak >= 30 },
            Badge(R.drawable.clay_quiz, "آزمون‌باز", "۱۰ آزمون بده") { it.totalQuizAttempts >= 10 },
            Badge(R.drawable.clay_heart, "بی‌نقص", "۲۰۰ پاسخ درست بده") { it.totalCorrect >= 200 },
            Badge(R.drawable.clay_eye, "خوانندهٔ فعال", "۱۰۰۰ مرور انجام بده") { it.totalReviews >= 1000 },
        )
    }
    val unlockedCount = badges.count { s != null && it.unlocked(s) }

    Column(
        Modifier.fillMaxSize().stageBackground().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = "دستاوردها",
                subtitle = "مدال‌هایی که تا امروز گرفتی",
                kicker = "سکوی قهرمانی",
                icon = R.drawable.clay_medal,
                onBack = onBack,
            )

            Spacer(Modifier.height(14.dp))
            ArchPanel {
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 18.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    ClayIcon(R.drawable.clay_trophy, 76.dp)
                    Spacer(Modifier.height(10.dp))
                    Text(
                        "${faNum(unlockedCount)} از ${faNum(badges.size)} نشان",
                        fontSize = 21.sp,
                        fontWeight = FontWeight.Black,
                        color = OnGold,
                    )
                    Text(
                        if (unlockedCount >= badges.size) {
                            "همهٔ نشان‌ها مال توئه!"
                        } else {
                            "نشان بعدی نزدیک‌تر از چیزیه که فکر می‌کنی"
                        },
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = OnGold.copy(alpha = 0.72f),
                    )
                    Spacer(Modifier.height(16.dp))
                    TubeProgress(
                        fraction = if (badges.isEmpty()) 0f else unlockedCount.toFloat() / badges.size,
                        height = 12.dp,
                        onGold = true,
                    )
                    Spacer(Modifier.height(32.dp))
                }
            }

            StageSheet(Modifier.padding(horizontal = 8.dp).overlapUp(28.dp)) {
                badges.chunked(3).forEachIndexed { rowIdx, row ->
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        row.forEach { badge ->
                            MedalCell(
                                badge = badge,
                                unlocked = s != null && badge.unlocked(s),
                                modifier = Modifier.weight(1f),
                            )
                        }
                        repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
                    }
                    if (rowIdx < badges.chunked(3).lastIndex) {
                        Spacer(Modifier.height(16.dp))
                    }
                }
            }

            Spacer(Modifier.height(2.dp))
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                ClayIcon(R.drawable.clay_gift, 34.dp)
                Spacer(Modifier.width(8.dp))
                Text(
                    "نشان‌های بیشتر به‌زودی اضافه می‌شود",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = Muted,
                )
            }
            Spacer(Modifier.height(28.dp))
        }
    }
}


/** One medal on the wall: gold disc when unlocked, gray + hint when not. */
@Composable
private fun MedalCell(badge: Badge, unlocked: Boolean, modifier: Modifier = Modifier) {
    Column(
        modifier
            .clip(RoundedCornerShape(22.dp))
            .background(if (unlocked) GoldLight else Cream, RoundedCornerShape(22.dp))
            .border(1.dp, if (unlocked) Gold else Line, RoundedCornerShape(22.dp))
            .padding(horizontal = 6.dp, vertical = 13.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier
                .size(56.dp)
                .background(if (unlocked) Gold else GoldLight, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                painterResource(badge.res),
                contentDescription = badge.label,
                modifier = Modifier
                    .size(44.dp)
                    .graphicsLayer { if (!unlocked) alpha = 0.5f },
                colorFilter = if (unlocked) {
                    null
                } else {
                    ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0f) })
                },
                contentScale = ContentScale.Fit,
            )
        }
        Spacer(Modifier.height(9.dp))
        Text(
            badge.label,
            fontSize = 12.sp,
            fontWeight = FontWeight.Black,
            color = if (unlocked) Ink else Muted,
            textAlign = TextAlign.Center,
            maxLines = 2,
        )
        Spacer(Modifier.height(3.dp))
        if (unlocked) {
            KickerPill("گرفتیش")
        } else {
            Text(
                badge.hint,
                fontSize = 10.sp,
                lineHeight = 15.sp,
                color = Muted,
                textAlign = TextAlign.Center,
                maxLines = 2,
            )
        }
    }
}
