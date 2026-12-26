package com.kiaraen.app.ui.profile

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.BuildConfig
import com.kiaraen.app.KiaraApplication
import com.kiaraen.app.R
import com.kiaraen.app.data.remote.SupabaseProvider
import com.kiaraen.app.ui.common.LOCAL_USER_ID
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.common.rememberUserId
import com.kiaraen.app.ui.kiara.ArchPanel
import com.kiaraen.app.ui.kiara.BigAction
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.KiaraLogotype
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
import com.kiaraen.app.ui.theme.Danger
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldDark
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold
import com.kiaraen.app.ui.words.currentCefr
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * تب «من» — from-scratch «پوستر هویت» (2026-12-26): avatar on a vivid
 * arch poster, name/level/edit on the overlapping sheet, a stats
 * ribbon, the badge strip, and the four destinations as a tile grid.
 * All account logic (sign-out, crash report, version) is untouched.
 */
@Composable
fun ProfileScreen(
    onGoAuth: () -> Unit,
    onSignedOut: () -> Unit,
    onOpenGoal: () -> Unit = {},
    onOpenRemind: () -> Unit = {},
    onOpenSettings: () -> Unit = {},
    onOpenHelp: () -> Unit = {},
    onOpenEdit: () -> Unit = {},
    onOpenAwards: () -> Unit = {},
) {
    val container = LocalAppContainer.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val context = LocalContext.current
    val userId = rememberUserId()
    val app = KiaraApplication.instance

    var email by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var crashReport by remember { mutableStateOf(app?.lastCrashReport()) }
    var dailyGoal by remember { mutableStateOf(10) }
    var displayName by remember { mutableStateOf("") }
    var avatarIndex by remember { mutableStateOf(0) }
    var remindTime by remember { mutableStateOf("۲۰:۰۰") }
    var remindOn by remember { mutableStateOf(false) }
    var statsSnapshot by remember { mutableStateOf<Pair<Int, Int>?>(null) } // learned, streak

    LaunchedEffect(userId) {
        if (SupabaseProvider.isConfigured && userId != LOCAL_USER_ID) {
            runCatching { container.authRepository.userEmail() }.getOrNull()?.let { email = it }
        }
        dailyGoal = runCatching { container.appPrefs.dailyGoal.first() }.getOrDefault(10)
        displayName = runCatching { container.appPrefs.displayName.first() }.getOrDefault("")
        avatarIndex = runCatching { container.appPrefs.avatarIndex.first() }.getOrDefault(0)
        if (userId != LOCAL_USER_ID) {
            // profiles row is the cross-device copy: a fresh phone showed the
            // email prefix + default goal until EditProfile was opened
            val goalPending = runCatching {
                container.appPrefs.isGoalPendingPush()
            }.getOrDefault(false)
            if (goalPending) {
                // newer offline goal choice: push it, never pull the stale
                // server goal over it (same fence as GoalScreen)
                if (container.authRepository.pushProfile(null, dailyGoal)) {
                    runCatching { container.appPrefs.setGoalPendingPush(false) }
                }
            }
            container.authRepository.pullProfile()?.let { remote ->
                if (displayName.isBlank() && !remote.displayName.isNullOrBlank()) {
                    displayName = remote.displayName
                    runCatching { container.appPrefs.setDisplayName(remote.displayName) }
                }
                if (!goalPending) {
                    remote.dailyGoal?.takeIf { it in 1..200 }?.let { g ->
                        dailyGoal = g
                        runCatching { container.appPrefs.setDailyGoal(g) }
                    }
                }
            }
        }
        remindOn = runCatching { container.appPrefs.remindEnabled.first() }.getOrDefault(false)
        val h = runCatching { container.appPrefs.remindHour.first() }.getOrDefault(20)
        val m = runCatching { container.appPrefs.remindMinute.first() }.getOrDefault(0)
        remindTime = "${faNum(h)}:${faNum(m).padStart(2, '۰')}"
        runCatching { container.progressRepository.refreshStats(userId) }
        val dao = container.database.progressDao()
        val s = runCatching { dao.statsOnce(userId) }.getOrNull()
        statsSnapshot = (s?.totalLearned ?: 0) to (s?.currentStreak ?: 0)
    }

    val learned = statsSnapshot?.first ?: 0
    val streak = statsSnapshot?.second ?: 0

    Column(
        Modifier.fillMaxSize().stageBackground().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = "من",
                subtitle = "پروفایل و مسیر یادگیری تو",
                kicker = "پوستر هویت",
                icon = R.drawable.clay_profile,
                trailing = { KiaraLogotype(size = 26.sp) },
            )

            Spacer(Modifier.height(14.dp))
            // identity poster
            ArchPanel {
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 22.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Box(
                        Modifier
                            .size(108.dp)
                            .background(Color.White, CircleShape)
                            .border(3.dp, Color.White.copy(alpha = 0.65f), CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Image(
                            painterResource(avatarRes(avatarIndex)),
                            contentDescription = null,
                            modifier = Modifier.size(92.dp),
                            contentScale = ContentScale.Fit,
                        )
                    }
                    Spacer(Modifier.height(14.dp))
                    Text(
                        displayName.ifBlank { email?.substringBefore('@') ?: "مهمان" },
                        fontSize = 21.sp,
                        fontWeight = FontWeight.Black,
                        color = OnGold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        KickerPill("سطح ${currentCefr(learned)}", onGold = true)
                        Row(
                            Modifier
                                .background(Color.White, CircleShape)
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                    role = Role.Button,
                                ) { onOpenEdit() }
                                .padding(horizontal = 14.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            ClayIcon(R.drawable.clay_pencil, 22.dp)
                            Spacer(Modifier.width(6.dp))
                            Text(
                                "ویرایش پروفایل",
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = Ink,
                            )
                        }
                    }
                    Spacer(Modifier.height(38.dp))
                }
            }

            // stats ribbon on the overlapping sheet
            StageSheet(Modifier.padding(horizontal = 10.dp).overlapUp(32.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                    RibbonStat(R.drawable.clay_book, faNum(learned), "واژه آموخته")
                    Box(Modifier.width(1.dp).height(52.dp).background(Line, RoundedCornerShape(1.dp)))
                    RibbonStat(R.drawable.clay_flame, faNum(streak), "روز پیوسته")
                    Box(Modifier.width(1.dp).height(52.dp).background(Line, RoundedCornerShape(1.dp)))
                    RibbonStat(R.drawable.clay_target, faNum(dailyGoal), "هدف روزانه")
                }
            }

            StageSection("نشان‌های من", actionText = "دیدن همه", onAction = onOpenAwards)
            BadgeStrip(learned = learned, streak = streak, onSeeAll = onOpenAwards)

            StageSection("مسیر تو")
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                MenuTile(
                    icon = R.drawable.clay_calendar,
                    title = "هدف روزانه",
                    value = "${faNum(dailyGoal)} واژه",
                    modifier = Modifier.weight(1f),
                    onClick = onOpenGoal,
                )
                MenuTile(
                    icon = R.drawable.clay_bell,
                    title = "یادآور یادگیری",
                    value = if (remindOn) remindTime else "خاموش",
                    modifier = Modifier.weight(1f),
                    onClick = onOpenRemind,
                )
            }
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                MenuTile(
                    icon = R.drawable.clay_gear,
                    title = "تنظیمات",
                    value = "شخصی‌سازی kiara",
                    modifier = Modifier.weight(1f),
                    onClick = onOpenSettings,
                )
                MenuTile(
                    icon = R.drawable.clay_help,
                    title = "راهنما و پشتیبانی",
                    value = "سوال داری؟",
                    modifier = Modifier.weight(1f),
                    onClick = onOpenHelp,
                )
            }

            Spacer(Modifier.height(22.dp))
            if (userId == LOCAL_USER_ID) {
                BigAction(
                    text = "ورود یا ثبت‌نام",
                    onClick = onGoAuth,
                    icon = R.drawable.clay_key,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    "با ساخت حساب، همین پیشرفت منتقل می‌شود",
                    fontSize = 11.5.sp,
                    color = Muted,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            } else {
                BigAction(
                    text = if (busy) "در حال خروج…" else "خروج از حساب کاربری",
                    onClick = {
                        if (!busy) {
                            busy = true
                            scope.launch {
                                try {
                                    container.authRepository.signOut()
                                    runCatching { container.appPrefs.setGuestMode(false) }
                                    runCatching { container.appPrefs.clearIdentityPrefs() }
                                } finally {
                                    busy = false
                                }
                                onSignedOut()
                            }
                        }
                    },
                    icon = R.drawable.clay_logout,
                    filled = false,
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            crashReport?.let { report ->
                Spacer(Modifier.height(14.dp))
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(22.dp))
                        .background(Danger.copy(alpha = 0.08f), RoundedCornerShape(22.dp))
                        .clickable(role = Role.Button) {
                            val share = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(android.content.Intent.EXTRA_SUBJECT, "Kiaraen crash report")
                                putExtra(android.content.Intent.EXTRA_TEXT, report.take(4000))
                            }
                            runCatching {
                                context.startActivity(
                                    android.content.Intent.createChooser(share, "گزارش خطا"),
                                )
                            }
                            app?.clearCrashReport()
                            crashReport = null
                        }
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ClayIcon(R.drawable.clay_warning, 38.dp)
                    Spacer(Modifier.width(11.dp))
                    Text(
                        "گزارش آخرین خطا — ارسال برای تیم",
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = Danger,
                    )
                }
            }

            Spacer(Modifier.height(18.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("وضعیت سرور", fontSize = 12.sp, color = Muted)
                Text(
                    if (SupabaseProvider.isConfigured) "متصل" else "تنظیم نشده (آفلاین)",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (SupabaseProvider.isConfigured) GoldDark else Muted,
                )
            }
            Spacer(Modifier.height(5.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("نسخه برنامه", fontSize = 12.sp, color = Muted)
                Text(BuildConfig.VERSION_NAME, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Muted)
            }
            Spacer(Modifier.height(28.dp))
        }
    }
}


/** Faceless clay avatars (back view) — index preserved from AppPrefs. */
private fun avatarRes(index: Int): Int = when (index) {
    1 -> R.drawable.clay_avatar_2
    2 -> R.drawable.clay_avatar_3
    else -> R.drawable.clay_avatar_1
}

@Composable
private fun RibbonStat(icon: Int, value: String, label: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        ClayIcon(icon, 36.dp)
        Spacer(Modifier.height(5.dp))
        Text(value, fontSize = 17.sp, fontWeight = FontWeight.Black, color = Ink)
        Text(label, fontSize = 11.sp, color = Muted)
    }
}

/** Badge strip — three clay medals, locked ones faded. */
@Composable
private fun BadgeStrip(learned: Int, streak: Int, onSeeAll: () -> Unit = {}) {
    val badges = listOf(
        Triple(R.drawable.clay_trophy, "اولین مجموعه", learned >= 1),
        Triple(R.drawable.clay_books, "۱۰۰ واژه", learned >= 100),
        Triple(R.drawable.clay_flame, "۷ روز پیوسته", streak >= 7),
    )
    Row(
        Modifier
            .fillMaxWidth()
            .shadow(7.dp, RoundedCornerShape(26.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .clip(RoundedCornerShape(26.dp))
            .background(Cream, RoundedCornerShape(26.dp))
            .border(1.dp, Line, RoundedCornerShape(26.dp))
            .clickable(role = Role.Button) { onSeeAll() }
            .padding(horizontal = 12.dp, vertical = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        badges.forEach { (res, label, unlocked) ->
            Column(
                Modifier.weight(1f),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Box(
                    Modifier
                        .size(62.dp)
                        .background(if (unlocked) Gold else GoldLight, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    ClayIcon(
                        res,
                        56.dp,
                        modifier = Modifier.graphicsLayer { if (!unlocked) alpha = 0.4f },
                    )
                }
                Spacer(Modifier.height(9.dp))
                Text(
                    label,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = if (unlocked) Ink else Muted,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                )
            }
        }
    }
}

/** Destination tile of the profile grid. */
@Composable
private fun MenuTile(
    icon: Int,
    title: String,
    value: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Column(
        modifier
            .shadow(7.dp, RoundedCornerShape(26.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .clip(RoundedCornerShape(26.dp))
            .background(Cream, RoundedCornerShape(26.dp))
            .border(1.dp, Line, RoundedCornerShape(26.dp))
            .clickable(role = Role.Button) { onClick() }
            .padding(15.dp),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            ClayIcon(icon, 40.dp)
            Spacer(Modifier.weight(1f))
            ClayIcon(R.drawable.clay_arrow_back, 22.dp)
        }
        Spacer(Modifier.height(11.dp))
        Text(
            title,
            fontSize = 15.sp,
            fontWeight = FontWeight.Black,
            color = Ink,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Text(value, fontSize = 12.sp, color = Muted, maxLines = 1)
    }
}
