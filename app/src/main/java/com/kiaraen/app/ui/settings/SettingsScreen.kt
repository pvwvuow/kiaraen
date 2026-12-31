package com.kiaraen.app.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.BuildConfig
import com.kiaraen.app.R
import com.kiaraen.app.ui.common.LOCAL_USER_ID
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.common.rememberUserId
import com.kiaraen.app.ui.kiara.BigAction
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.KiaraSwitch
import com.kiaraen.app.ui.kiara.StageSection
import com.kiaraen.app.ui.kiara.StageSheet
import com.kiaraen.app.ui.kiara.SunnyHeader
import com.kiaraen.app.ui.kiara.faNum
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.CardShadow
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldDark
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.core.AppUpdater
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * تنظیمات — from-scratch «اتاق کنترل» (2026-12-26): learning panel with
 * real switches and speed orbs, account tiles, about rows, and the
 * sign-out dock. Every control writes the same AppPrefs as before.
 */
@Composable
fun SettingsScreen(
    onBack: () -> Unit,
    onOpenEditProfile: () -> Unit,
    onOpenSavedWords: () -> Unit,
    onSignOut: () -> Unit,
    onGoAuth: () -> Unit,
) {
    val container = LocalAppContainer.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val userId = rememberUserId()

    var sounds by remember { mutableStateOf(true) }
    var rate by remember { mutableStateOf(1) }       // 0=slow 1=normal 2=fast
    var meaningFirst by remember { mutableStateOf(false) }
    var savedCount by remember { mutableStateOf(0) }
    var signingOut by remember { mutableStateOf(false) }
    var showPrivacy by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    var deleteFailed by remember { mutableStateOf(false) }
    var telegramName by remember { mutableStateOf<String?>(null) }
    var telegramLinked by remember { mutableStateOf(false) }
    var telegramBusy by remember { mutableStateOf(false) }
    var telegramStatus by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(userId) {
        sounds = container.appPrefs.soundsOn.first()
        rate = when (container.appPrefs.speechRate.first()) {
            "slow" -> 0
            "fast" -> 2
            else -> 1
        }
        meaningFirst = container.appPrefs.showMeaningFirst.first()
        savedCount = runCatching {
            container.database.progressDao().bookmarkedWords(userId).size
        }.getOrDefault(0)
        if (userId != LOCAL_USER_ID) {
            container.authRepository.telegramLink()?.let { link ->
                telegramLinked = true
                telegramName = link.telegramUsername?.let { "@$it" }
            }
        }
    }

    /* Telegram linking (signed-in): same Worker deep-link flow as web.
       Login-with-Telegram stays WebView-only (docs/10 token_hash blocker),
       but linking an existing account needs no session conversion. */
    var unlinkArmedAt by remember { mutableStateOf(0L) }
    fun connectTelegram() {
        if (telegramBusy) return
        if (telegramLinked) {
            // two-step: first tap arms + explains, second within 6s unlinks
            val now = System.currentTimeMillis()
            if (now - unlinkArmedAt > 6000) {
                unlinkArmedAt = now
                telegramStatus = "برای جدا کردن تلگرام دوباره بزن؛ پیشرفت هر دو طرف می‌مونه"
                return
            }
            unlinkArmedAt = 0L
            telegramBusy = true
            scope.launch {
                container.authRepository.unlinkTelegram()
                    .onSuccess {
                        telegramLinked = false
                        telegramName = null
                        telegramStatus = "تلگرام از حسابت جدا شد"
                    }
                    .onFailure { t ->
                        telegramStatus = when {
                            (t as? com.kiaraen.app.data.remote.TelegramLinkException)?.status == 409 ->
                                "این حساب فقط با تلگرام ساخته شده؛ اول ایمیل و رمز اضافه کن"
                            (t as? com.kiaraen.app.data.remote.TelegramLinkException)?.status == 503 ->
                                "جدا کردن تلگرام هنوز روی سرور فعال نشده"
                            else -> "جدا کردن تلگرام نشد؛ اینترنت رو چک کن"
                        }
                    }
                telegramBusy = false
            }
            return
        }
        telegramBusy = true
        telegramStatus = null
        scope.launch {
            val start = container.authRepository.startTelegramLink()
            start.onFailure { t ->
                telegramBusy = false
                telegramStatus = when {
                    t is com.kiaraen.app.data.repository.NotConfiguredException ->
                        "اتصال به سرور هنوز تنظیم نشده"
                    (t as? com.kiaraen.app.data.remote.TelegramLinkException)?.status == 503 ->
                        "اتصال تلگرام هنوز روی سرور فعال نشده"
                    else -> "اتصال به ربات تلگرام نشد؛ اینترنت رو چک کن"
                }
            }
            start.onSuccess { flow ->
                telegramStatus = "تلگرام باز شد؛ توی ربات «تأیید» رو بزن. " +
                    "کد تطبیق: ${flow.fingerprint} — باید با کد ربات یکی باشه"
                runCatching {
                    context.startActivity(
                        android.content.Intent(
                            android.content.Intent.ACTION_VIEW,
                            android.net.Uri.parse(flow.deepLink),
                        ),
                    )
                }
                val deadline = System.currentTimeMillis() + flow.expiresInSeconds * 1000
                var done = false
                while (!done && System.currentTimeMillis() < deadline) {
                    kotlinx.coroutines.delay(2500)
                    val status = container.authRepository.pollTelegramLink(flow.code)
                        .getOrNull() ?: continue   // transient network: keep polling
                    when (status) {
                        "pending", "await_confirm" -> Unit
                        "linked" -> {
                            done = true
                            telegramLinked = true
                            telegramStatus = "تلگرامت به حسابت وصل شد ✅"
                            container.authRepository.telegramLink()?.let { link ->
                                telegramName = link.telegramUsername?.let { "@$it" }
                            }
                            runCatching { com.kiaraen.app.data.sync.SyncWorker.enqueueOneShot(context, pull = true) }
                        }
                        "conflict" -> {
                            done = true
                            telegramStatus = "این تلگرام قبلاً به یه حساب دیگه وصله؛ اول از اونجا جداش کن"
                        }
                        else -> {
                            done = true
                            telegramStatus = "کد تلگرام منقضی یا لغو شد؛ دوباره تلاش کن"
                        }
                    }
                }
                if (!done) telegramStatus = "کد تلگرام منقضی شد؛ دوباره تلاش کن"
                telegramBusy = false
            }
        }
    }

    Column(
        Modifier.fillMaxSize().stageBackground().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = "تنظیمات",
                subtitle = "شخصی‌سازی kiara",
                kicker = "اتاق کنترل",
                icon = R.drawable.clay_gear,
                onBack = onBack,
            )

            StageSection("یادگیری")
            StageSheet {
                SwitchRow(R.drawable.clay_speaker, "صداها", "افکت و لرزش پاسخ درست و غلط", sounds) {
                    sounds = it
                    container.writeScope.launch { runCatching { container.appPrefs.setSoundsOn(it) } }
                }
                PanelDivider()
                Column(Modifier.padding(vertical = 6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconBadge(R.drawable.clay_headphones)
                        Spacer(Modifier.width(13.dp))
                        Column(Modifier.weight(1f)) {
                            Text(
                                "سرعت تلفظ",
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Black,
                                color = Ink,
                            )
                            Text("صدای واژه‌ها چقدر تند باشه؟", fontSize = 11.5.sp, color = Muted)
                        }
                    }
                    Spacer(Modifier.height(14.dp))
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceEvenly,
                    ) {
                        listOf("کند", "معمولی", "سریع").forEachIndexed { i, label ->
                            val selected = i == rate
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Box(
                                    Modifier
                                        .size(if (selected) 62.dp else 52.dp)
                                        .background(if (selected) Gold else GoldLight, CircleShape)
                                        .border(1.5.dp, if (selected) Gold else Line, CircleShape)
                                        .selectable(selected = selected, role = Role.RadioButton) {
                                            rate = i
                                            container.writeScope.launch {
                                                runCatching {
                                                    container.appPrefs.setSpeechRate(
                                                        listOf("slow", "normal", "fast")[i],
                                                    )
                                                }
                                            }
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    ClayIcon(
                                        when (i) {
                                            0 -> R.drawable.clay_cloud_sun
                                            1 -> R.drawable.clay_speaker
                                            else -> R.drawable.clay_rocket
                                        },
                                        if (selected) 44.dp else 36.dp,
                                    )
                                }
                                Spacer(Modifier.height(7.dp))
                                Text(
                                    label,
                                    fontSize = 12.sp,
                                    fontWeight = if (selected) FontWeight.Black else FontWeight.SemiBold,
                                    color = if (selected) Ink else Muted,
                                )
                            }
                        }
                    }
                }
                PanelDivider()
                SwitchRow(
                    R.drawable.clay_eye,
                    "نمایش خودکار معنی",
                    "معنی کارت بعد از چند ثانیه خودش باز شود",
                    meaningFirst,
                ) {
                    meaningFirst = it
                    container.writeScope.launch { runCatching { container.appPrefs.setShowMeaningFirst(it) } }
                }
            }

            StageSection("حساب کاربری")
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                AccountTile(
                    icon = R.drawable.clay_pencil,
                    title = "ویرایش پروفایل",
                    value = "نام و آواتار تو",
                    modifier = Modifier.weight(1f),
                    onClick = onOpenEditProfile,
                )
                AccountTile(
                    icon = R.drawable.clay_bookmark,
                    title = "واژه‌های ذخیره‌شده",
                    value = "${faNum(savedCount)} واژه",
                    modifier = Modifier.weight(1f),
                    onClick = onOpenSavedWords,
                )
            }

            if (userId != LOCAL_USER_ID) {
                StageSection("اتصال تلگرام")
                StageSheet {
                    NavRow(
                        R.drawable.clay_globe,
                        if (telegramLinked) "تلگرام وصله" else "وصل‌کردن تلگرام",
                        telegramName
                            ?: if (telegramLinked) "پیشرفت ربات و اپ همگام است"
                            else "پیشرفتت با ربات @kiaraENbot یکی بشه",
                    ) { connectTelegram() }
                    telegramStatus?.let { status ->
                        Spacer(Modifier.height(8.dp))
                        Text(
                            status,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Bold,
                            color = GoldDark,
                        )
                    }
                    if (telegramBusy) {
                        Spacer(Modifier.height(8.dp))
                        Text(
                            "منتظر تأیید توی تلگرام…",
                            fontSize = 12.sp,
                            color = Muted,
                        )
                    }
                }
            }

            StageSection("آپدیت برنامه")
            StageSheet {
                UpdateRow()
            }

            StageSection("دربارهٔ kiara")
            StageSheet {
                NavRow(R.drawable.clay_star, "امتیاز به kiara", "اگر لذت بردی به ما ستاره بده") {
                    runCatching {
                        val i = android.content.Intent(
                            android.content.Intent.ACTION_VIEW,
                            android.net.Uri.parse("https://github.com/pvwvuow/kiaraen"),
                        )
                        context.startActivity(i)
                    }
                }
                PanelDivider()
                NavRow(R.drawable.clay_share, "اشتراک‌گذاری اپ", "معرفی kiara به دوستات") {
                    runCatching {
                        val i = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(
                                android.content.Intent.EXTRA_TEXT,
                                "کیارا — یادگیری انگلیسی با روش تکرار فاصله‌دار:\nhttps://github.com/pvwvuow/kiaraen/releases",
                            )
                        }
                        context.startActivity(android.content.Intent.createChooser(i, "اشتراک‌گذاری kiara"))
                    }
                }
                PanelDivider()
                NavRow(R.drawable.clay_lock, "حریم خصوصی", "چه داده‌ای داریم و چطور حذفش کنی") {
                    showPrivacy = true
                }
                PanelDivider()
                Row(
                    Modifier.fillMaxWidth().padding(vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconBadge(R.drawable.clay_calendar)
                    Spacer(Modifier.width(13.dp))
                    Text(
                        "نسخهٔ برنامه",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Black,
                        color = Ink,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        BuildConfig.VERSION_NAME,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = Muted,
                    )
                }
            }

            Spacer(Modifier.height(24.dp))
            if (userId == LOCAL_USER_ID) {
                BigAction(
                    text = "ورود یا ثبت‌نام",
                    onClick = onGoAuth,
                    icon = R.drawable.clay_key,
                    modifier = Modifier.fillMaxWidth(),
                )
            } else {
                BigAction(
                    text = if (signingOut) "در حال خروج…" else "خروج از حساب کاربری",
                    onClick = {
                        if (!signingOut) {
                            signingOut = true
                            scope.launch {
                                runCatching { container.authRepository.signOut() }
                                runCatching { container.appPrefs.setGuestMode(false) }
                                runCatching { container.appPrefs.clearIdentityPrefs() }
                                onSignOut()
                            }
                        }
                    },
                    icon = R.drawable.clay_logout,
                    filled = false,
                    enabled = !signingOut,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (userId != LOCAL_USER_ID) {
                Spacer(Modifier.height(12.dp))
                BigAction(
                    text = if (deleting) "در حال حذف…" else "حذف حساب کاربری",
                    onClick = { if (!deleting) confirmDelete = true },
                    icon = R.drawable.clay_lock,
                    filled = false,
                    enabled = !deleting,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Spacer(Modifier.height(30.dp))
        }
    }

    if (showPrivacy) {
        AlertDialog(
            onDismissRequest = { showPrivacy = false },
            title = { Text("حریم خصوصی کیارا", fontWeight = FontWeight.Black) },
            text = {
                Text(
                    "چه داده‌ای داریم؟ ایمیل و نام نمایشی حساب (با ورود گوگل: نام، ایمیل و عکس پروفایل)، " +
                        "پیشرفت یادگیری، و فقط اگر خودت وصل کنی شناسه و نام کاربری تلگرام. " +
                        "بدون حساب، پیشرفت فقط روی گوشی خودت می‌ماند.\n\n" +
                        "حساب و پیشرفت ابری روی Supabase و ربات تلگرام روی Cloudflare است. " +
                        "داده‌ات را نمی‌فروشیم و تبلیغ و ردیاب تبلیغاتی نداریم.\n\n" +
                        "حذف حساب از همین صفحه حساب، پیشرفت ابری و اتصال تلگرام را برای همیشه پاک می‌کند. " +
                        "داده ربات جداست و از داخل ربات با «حذف همه دیتای من» پاک می‌شود.",
                )
            },
            confirmButton = {
                TextButton(onClick = { showPrivacy = false }) { Text("فهمیدم") }
            },
        )
    }
    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { if (!deleting) confirmDelete = false },
            title = { Text("حسابت حذف شود؟", fontWeight = FontWeight.Black) },
            text = {
                Text(
                    if (deleteFailed) {
                        "حذف انجام نشد؛ اینترنت را چک کن و دوباره تلاش کن."
                    } else {
                        "حساب، پیشرفت ابری و اتصال تلگرام برای همیشه پاک می‌شود و برگشتی ندارد. " +
                            "داده ربات تلگرام جداست و از داخل ربات پاک می‌شود."
                    },
                )
            },
            confirmButton = {
                TextButton(
                    enabled = !deleting,
                    onClick = {
                        deleting = true
                        deleteFailed = false
                        scope.launch {
                            val result = container.authRepository.deleteAccount()
                            deleting = false
                            if (result.isSuccess) {
                                // local Room rows of the deleted account go too,
                                // or they would merge into the next account
                                runCatching {
                                    // through the single write queue: a direct
                                    // DAO clear could interleave with an
                                    // in-flight grade/quiz write for this
                                    // account and resurrect deleted rows
                                    container.progressRepository.clearUserData(userId)
                                }
                                // The WebView backup mirror holds the same
                                // progress; leaving it resurrects the deleted
                                // account's state on the next web load.
                                runCatching {
                                    File(context.filesDir, "kiara-web-state.json").delete()
                                    File(context.filesDir, "kiara-web-state.json.tmp").delete()
                                }
                                confirmDelete = false
                                runCatching { container.appPrefs.setGuestMode(false) }
                                runCatching { container.appPrefs.clearIdentityPrefs() }
                                onSignOut()
                            } else {
                                deleteFailed = true
                            }
                        }
                    },
                ) { Text(if (deleting) "در حال حذف…" else "آره، حذف کن") }
            },
            dismissButton = {
                TextButton(
                    enabled = !deleting,
                    onClick = { confirmDelete = false },
                ) { Text("نه، نگهش دار") }
            },
        )
    }
}


@Composable
private fun IconBadge(icon: Int) {
    Box(
        Modifier
            .size(46.dp)
            .background(GoldLight, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        ClayIcon(icon, 36.dp)
    }
}

@Composable
private fun PanelDivider() {
    Box(
        Modifier
            .fillMaxWidth()
            .padding(start = 67.dp, top = 6.dp, bottom = 6.dp)
            .height(1.dp)
            .background(Line),
    )
}

@Composable
private fun SwitchRow(
    icon: Int,
    title: String,
    subtitle: String,
    checked: Boolean,
    onChange: (Boolean) -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconBadge(icon)
        Spacer(Modifier.width(13.dp))
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 15.sp, fontWeight = FontWeight.Black, color = Ink)
            Text(subtitle, fontSize = 11.5.sp, color = Muted)
        }
        KiaraSwitch(on = checked, onChange = onChange)
    }
}

@Composable
private fun AccountTile(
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
        Text(title, fontSize = 15.sp, fontWeight = FontWeight.Black, color = Ink, maxLines = 1)
        Text(value, fontSize = 12.sp, color = Muted, maxLines = 1)
    }
}

@Composable
private fun NavRow(icon: Int, title: String, value: String, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button) { onClick() }
            .padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconBadge(icon)
        Spacer(Modifier.width(13.dp))
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 15.sp, fontWeight = FontWeight.Black, color = Ink)
            Text(value, fontSize = 11.5.sp, color = Muted)
        }
        ClayIcon(R.drawable.clay_arrow_back, 24.dp)
    }
}

/**
 * بررسی آپدیت — GitHub Releases, downloaded + installed in-app
 * (AppUpdater). Same flow/copy as the WebView settings card.
 */
@Composable
private fun UpdateRow() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var status by remember {
        mutableStateOf("آپدیت‌ها از GitHub Releases میان و همین‌جا دانلود و نصب می‌شن.")
    }
    var pending by remember { mutableStateOf<AppUpdater.ReleaseInfo?>(null) }
    var busy by remember { mutableStateOf(false) }
    var progress by remember { mutableStateOf<Int?>(null) }

    Row(
        Modifier.fillMaxWidth().padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconBadge(R.drawable.clay_sparkles)
        Spacer(Modifier.width(13.dp))
        Column(Modifier.weight(1f)) {
            Text("بررسی آپدیت", fontSize = 15.sp, fontWeight = FontWeight.Black, color = Ink)
            Text(
                "نسخهٔ فعلی: ${faNum(BuildConfig.VERSION_NAME)}",
                fontSize = 11.5.sp,
                color = Muted,
            )
        }
    }
    Text(status, fontSize = 12.5.sp, fontWeight = FontWeight.Bold, color = GoldDark)
    pending?.let { rel ->
        val notes = rel.notes.replace(Regex("""versionCode\s*[:=]\s*\d+"""), "").trim()
        if (notes.isNotBlank()) {
            Spacer(Modifier.height(8.dp))
            Text(notes, fontSize = 12.sp, color = Muted)
        }
    }
    progress?.let { pct ->
        Spacer(Modifier.height(10.dp))
        Box(
            Modifier.fillMaxWidth().height(9.dp)
                .clip(RoundedCornerShape(99.dp)).background(Line),
        ) {
            Box(
                Modifier.fillMaxWidth(if (pct < 0) 0.12f else pct / 100f)
                    .height(9.dp).clip(RoundedCornerShape(99.dp)).background(Gold),
            )
        }
    }
    Spacer(Modifier.height(12.dp))
    if (pending == null) {
        BigAction(
            text = if (busy) "در حال بررسی…" else "بررسی آپدیت",
            icon = R.drawable.clay_sparkles,
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
            onClick = {
                if (busy) return@BigAction
                busy = true
                status = "در حال بررسی آپدیت از گیت‌هاب…"
                scope.launch {
                    val result = withContext(Dispatchers.IO) { AppUpdater.check() }
                    busy = false
                    when (result) {
                        is AppUpdater.CheckResult.Found -> {
                            val rel = result.release
                            if (rel.isNewer) {
                                pending = rel
                                val size = if (rel.apkSize > 0) {
                                    " · ${faNum("%.1f".format(rel.apkSize / 1048576.0))} مگابایت"
                                } else ""
                                status = "نسخهٔ جدید ${faNum(rel.versionName)} آماده‌ست$size" +
                                    " (نسخهٔ فعلی تو: ${faNum(BuildConfig.VERSION_NAME)})"
                            } else {
                                status = "آخرین نسخه را داری ✅ نسخهٔ " +
                                    faNum(BuildConfig.VERSION_NAME)
                            }
                        }
                        AppUpdater.CheckResult.NoRelease ->
                            status = "هنوز نسخه‌ای برای دانلود منتشر نشده؛ نسخهٔ فعلی تو " +
                                faNum(BuildConfig.VERSION_NAME) + " است."
                        is AppUpdater.CheckResult.Failed -> status = result.messageFa
                    }
                }
            },
        )
    } else {
        val rel = pending!!
        BigAction(
            text = if (busy) "در حال دانلود…" else "دانلود و نصب نسخهٔ ${faNum(rel.versionName)}",
            icon = R.drawable.clay_sparkles,
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
            onClick = {
                if (busy) return@BigAction
                busy = true
                progress = 0
                status = "در حال دانلود آپدیت…"
                scope.launch {
                    val file = withContext(Dispatchers.IO) {
                        AppUpdater.download(context.applicationContext, rel) { pct ->
                            scope.launch {
                                progress = pct
                                status = if (pct < 0) "در حال دانلود آپدیت…"
                                else "در حال دانلود آپدیت… ${faNum(pct)}٪"
                            }
                        }
                    }
                    busy = false
                    if (file == null) {
                        progress = null
                        status = "دانلود آپدیت نشد؛ اینترنت را چک کن و دوباره تلاش کن"
                    } else {
                        progress = 100
                        when (val r = AppUpdater.install(context.applicationContext, file)) {
                            AppUpdater.InstallResult.InstallerOpened ->
                                status = "دانلود تمام شد؛ نصب را در پنجرهٔ اندروید تأیید کن ✅"
                            AppUpdater.InstallResult.NeedsInstallPermission ->
                                status = "دانلود تمام شد؛ اجازهٔ نصب از کیارا را روشن کن و " +
                                    "دوباره «دانلود و نصب» را بزن"
                            is AppUpdater.InstallResult.Failed -> status = r.messageFa
                        }
                    }
                }
            },
        )
    }
}
