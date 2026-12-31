package com.kiaraen.app.ui.home

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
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
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.core.TtsPlayer
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.common.rememberUserId
import com.kiaraen.app.ui.kiara.KiaraLogotype
import com.kiaraen.app.ui.kiara.faNum
import com.kiaraen.app.ui.theme.Baloo
import java.time.LocalDate
import java.util.Locale

/*
 * صفحه خانه — native mirror of the WebView home (web/kiara-home.js + .css),
 * Mohammad's middle mockup (2026-12-26): vivid yellow #FECE01 + white, clean
 * and spacious, soft 3D clay icons (no faces, drawable/clay_*.png — same
 * generated set as web/icons/clay-*.webp), Kiara mascot
 * (brown hair, yellow hoodie, reading) on the word-of-the-day card.
 * Layout, sizes, colours and copy follow the CSS 1:1 (px → dp); every number
 * is real (Room stats/due/learned/mistakes + AppPrefs daily goal), and the
 * word of the day is the same selected word the WebView shows today
 * (WOTD_SELECTED[dayOfYear % size], see WotdData.kt).
 */
private val Vivid = Color(0xFFFECE01)
private val InkHome = Color(0xFF1C1A17)
private val MutedHome = Color(0xFF8A8578)
private val Amber = Color(0xFFD99A00)
private val AmberDeep = Color(0xFF7A5B00)
private val MeanInk = Color(0xFF4A3706)
private val SoftYellow = Color(0xFFFFF3D6)
private val CardLine = Color(0xFFF3EEDF)
private val BarTrack = Color(0xFFF1EAD6)
private val ChevTint = Color(0xFFD8CFAF)

/** Light/dark surfaces, exactly the kiara-home.css palette (incl. html.kdark). */
private class HomePalette(dark: Boolean) {
    val bg = if (dark) Color(0xFF161411) else Color(0xFFFFFEF9)
    val ink = if (dark) Color(0xFFF5EFE2) else InkHome
    val muted = if (dark) Color(0xFFA79E8C) else MutedHome
    val card = if (dark) Color(0xFF232019) else Color.White
    val line = if (dark) Color(0xFF35301F) else CardLine
    val soft = if (dark) Color(0xFF33290E) else SoftYellow
    val softInk = if (dark) Color(0xFFFFD34D) else AmberDeep
    val track = if (dark) Color(0xFF35301F) else BarTrack
}

@Composable
fun HomeScreen(
    onOpenQuiz: (String) -> Unit,
    onOpenReview: () -> Unit,
    onOpenLearn: (String, String) -> Unit,
    onOpenCollection: (Long) -> Unit,
    onSeeAllCollections: () -> Unit,
    onOpenMistakes: () -> Unit,
    onOpenProgress: () -> Unit,
    onOpenGoal: () -> Unit,
    onOpenRemind: () -> Unit,
) {
    val container = LocalAppContainer.current
    val context = LocalContext.current
    val uid = rememberUserId()
    val progressDao = container.database.progressDao()
    val contentDao = container.database.contentDao()
    val pal = HomePalette(isSystemInDarkTheme())

    val stats by remember(uid) { progressDao.stats(uid) }.collectAsState(initial = null)
    val due by remember(uid) { progressDao.dueCount(uid, System.currentTimeMillis()) }
        .collectAsState(initial = 0)
    val learned by remember(uid) { progressDao.learnedCount(uid) }.collectAsState(initial = 0)
    val mistakes by remember(uid) { progressDao.mistakeCount(uid) }.collectAsState(initial = 0)
    val collectionProgress by remember(uid) { contentDao.collectionProgress(uid) }
        .collectAsState(initial = emptyList())
    val dailyGoal by remember { container.appPrefs.dailyGoal }.collectAsState(initial = 10)
    val speechRate by remember { container.appPrefs.speechRate }.collectAsState(initial = "normal")

    // today's completed words (review_log), same source as GoalScreen
    var todayDone by remember { mutableIntStateOf(0) }
    LaunchedEffect(uid) {
        // streak must decay when days were missed (stats flow re-emits)
        runCatching { container.progressRepository.refreshStats(uid) }
        val offset = java.util.TimeZone.getDefault().getOffset(System.currentTimeMillis()).toLong()
        val counts = runCatching { progressDao.goalCountsByDay(uid, offset) }.getOrDefault(emptyList())
        todayDone = counts.firstOrNull { it.day == LocalDate.now().toEpochDay() }?.cnt ?: 0
    }

    // «ادامه یادگیری» = the first collection not finished yet (real next
    // unit), not always the first collection; all finished → the first one.
    val folder = collectionProgress.firstOrNull { it.size > 0 && it.learned < it.size }
        ?: collectionProgress.firstOrNull()
    val folderLearned = folder?.learned ?: 0
    val folderSize = folder?.size ?: 0

    // same pick as kiara-home.js wotd(): day-of-year over the selected list
    val wotd = remember {
        WOTD_SELECTED[LocalDate.now().dayOfYear % WOTD_SELECTED.size]
    }
    val openLearn = {
        if (folder != null) onOpenLearn("collection:${folder.id}", "flash")
        else onOpenLearn("goal", "flash")
    }

    Box(Modifier.fillMaxSize().background(pal.bg)) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(
                Modifier.fillMaxWidth().widthIn(max = 520.dp)
                    .padding(horizontal = 18.dp)
                    .padding(top = 14.dp, bottom = 16.dp),
            ) {
                // ── top: brand (start) · streak + bell (end) ──
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            Modifier.size(38.dp).background(pal.soft, RoundedCornerShape(12.dp)),
                            contentAlignment = Alignment.Center,
                        ) {
                            ClayIcon(R.drawable.clay_book, 30.dp)
                        }
                        Spacer(Modifier.width(9.dp))
                        Column {
                            KiaraLogotype(size = 21.sp, color = pal.ink)
                            Text("انگلیسی آسان", fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, color = pal.muted)
                        }
                    }
                    Spacer(Modifier.weight(1f))
                    Row(
                        Modifier.background(pal.soft, CircleShape)
                            .clickable(role = Role.Button) { onOpenGoal() }
                            .padding(horizontal = 13.dp, vertical = 7.dp)
                            .testTag("home_streak"),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        ClayIcon(R.drawable.clay_flame, 23.dp)
                        Spacer(Modifier.width(5.dp))
                        Text(
                            faNum(stats?.currentStreak ?: 0),
                            fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = pal.ink,
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    Box(
                        Modifier.size(38.dp)
                            .background(pal.card, CircleShape)
                            .border(1.dp, if (pal.card == Color.White) Color(0xFFF0EAD8) else pal.line, CircleShape)
                            .clickable(role = Role.Button) { onOpenRemind() }
                            .testTag("home_bell"),
                        contentAlignment = Alignment.Center,
                    ) {
                        ClayIcon(R.drawable.clay_bell, 27.dp, "یادآور")
                    }
                }

                // ── head: کلمه امروز + date pill ──
                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.Bottom) {
                    Column(Modifier.weight(1f)) {
                        Text("کلمه امروز", fontSize = 23.sp, fontWeight = FontWeight.ExtraBold, color = pal.ink)
                        Text(
                            "یادگیری روزانه، فقط ۲ دقیقه",
                            fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = pal.muted,
                            modifier = Modifier.padding(top = 3.dp),
                        )
                    }
                    Row(
                        Modifier.background(pal.soft, CircleShape)
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        ClayIcon(R.drawable.clay_calendar, 21.dp)
                        Spacer(Modifier.width(6.dp))
                        Text(persianToday(), fontSize = 12.5.sp, fontWeight = FontWeight.ExtraBold, color = pal.softInk)
                    }
                }

                // ── word of the day ──
                Spacer(Modifier.height(9.dp))
                WotdCard(
                    wotd = wotd,
                    onSpeak = { TtsPlayer.speakWord(context, wotd.word, speechRate) },
                    onClick = openLearn,
                )

                // ── flashcard + daily goal ──
                Spacer(Modifier.height(11.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    HomeCard(pal, Modifier.weight(1f).testTag("home_review_cta"), onClick = onOpenReview) {
                        CardIcon(R.drawable.clay_cards)
                        Text("فلش‌کارت", fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, color = pal.ink)
                        Text(
                            if (due > 0) "${faNum(due)} کارت برای مرور" else "مرور به‌روز است",
                            fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = pal.muted,
                            modifier = Modifier.padding(top = 3.dp),
                        )
                        Spacer(Modifier.height(14.dp))
                        ChevronIcon(
                            modifier = Modifier.size(14.dp).align(Alignment.End),
                            color = ChevTint,
                        )
                    }
                    HomeCard(pal, Modifier.weight(1f).testTag("home_goal"), onClick = onOpenGoal) {
                        CardIcon(R.drawable.clay_trophy)
                        Text("هدف روزانه", fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, color = pal.ink)
                        Text(
                            "${faNum(todayDone)} از ${faNum(dailyGoal)} کلمه",
                            fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = pal.muted,
                            modifier = Modifier.padding(top = 3.dp),
                        )
                        Spacer(Modifier.height(10.dp))
                        ProgressBar(pal, if (dailyGoal > 0) todayDone.toFloat() / dailyGoal else 0f)
                        Spacer(Modifier.height(8.dp))
                    }
                }

                // ── continue learning ──
                Spacer(Modifier.height(13.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("ادامه یادگیری", fontSize = 17.sp, fontWeight = FontWeight.ExtraBold, color = pal.ink)
                    Spacer(Modifier.weight(1f))
                    Text(
                        "مشاهده همه ‹",
                        fontSize = 12.5.sp, fontWeight = FontWeight.ExtraBold, color = Amber,
                        modifier = Modifier.clickable(role = Role.Button) { onSeeAllCollections() }
                            .padding(vertical = 14.dp, horizontal = 6.dp).testTag("home_see_all"),
                    )
                }
                Spacer(Modifier.height(8.dp))

                val lessonTotal = folderSize.coerceAtLeast(1)
                val lessonFrac = (folderLearned.toFloat() / lessonTotal).coerceIn(0f, 1f)
                ContinueRow(
                    pal = pal,
                    icon = R.drawable.clay_book,
                    title = folder?.title ?: "درس امروز",
                    subtitle = if (folder != null) {
                        "${faNum(folderLearned)} از ${faNum(folderSize)} واژه"
                    } else {
                        "شروع یادگیری روزانه"
                    },
                    fraction = lessonFrac,
                    modifier = Modifier.testTag("home_lesson"),
                    onClick = openLearn,
                )
                Spacer(Modifier.height(10.dp))

                val reviewFrac = if (learned > 0) {
                    ((learned - mistakes).toFloat() / learned).coerceIn(0f, 1f)
                } else {
                    0f
                }
                ContinueRow(
                    pal = pal,
                    icon = R.drawable.clay_headphones,
                    title = "مرور و اشتباهات",
                    subtitle = when {
                        mistakes > 0 -> "${faNum(mistakes)} اشتباه برای مرور"
                        due > 0 -> "${faNum(due)} واژه منتظر مرور"
                        else -> "اشتباهی ثبت نشده"
                    },
                    fraction = reviewFrac,
                    modifier = Modifier.testTag("home_mistakes"),
                    onClick = { if (mistakes > 0) onOpenMistakes() else onOpenReview() },
                )
            }
        }
    }
}

/** Vivid-yellow WOTD card: label/word on the left, meaning + example bubble
 *  on the right, mascot sitting bottom-left (her baked #FECE01 background
 *  blends into the card, exactly as on the WebView). */
@Composable
private fun WotdCard(wotd: Wotd, onSpeak: () -> Unit, onClick: () -> Unit) {
    Box(
        Modifier.fillMaxWidth()
            .heightIn(min = 188.dp)
            .clip(RoundedCornerShape(26.dp))
            .background(Vivid)
            .clickable(role = Role.Button) { onClick() }
            .testTag("home_wotd"),
    ) {
        // soft white disc, top-left (CSS ::before)
        Box(
            Modifier.size(210.dp)
                .offset(x = (-60).dp, y = (-110).dp)
                .background(Color.White.copy(alpha = 0.20f), CircleShape)
                .align(Alignment.TopEnd),
        )
        // mascot — bottom-left, behind the bubble
        Image(
            painterResource(R.drawable.ki_mascot_home),
            contentDescription = null,
            modifier = Modifier.align(Alignment.BottomEnd).height(118.dp),
            contentScale = ContentScale.FillHeight,
        )
        Column(Modifier.fillMaxSize().padding(horizontal = 20.dp, vertical = 14.dp)) {
            Text(
                "WORD OF THE DAY",
                fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, color = AmberDeep,
                letterSpacing = 1.6.sp, textAlign = TextAlign.Left,
                modifier = Modifier.align(Alignment.End),
            )
            Row(
                Modifier.align(Alignment.End).padding(top = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    wotd.word,
                    fontFamily = Baloo, fontWeight = FontWeight.Black,
                    fontSize = 32.sp, color = Color.White, maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.width(10.dp))
                Box(
                    Modifier.size(42.dp)
                        .background(Color.White.copy(alpha = 0.45f), CircleShape)
                        .clickable(role = Role.Button) { onSpeak() }
                        .testTag("home_wotd_speak"),
                    contentAlignment = Alignment.Center,
                ) {
                    ClayIcon(R.drawable.clay_speaker, 33.dp, "تلفظ")
                }
            }
            Text(
                wotd.meaningFa + if (wotd.level.isNotBlank()) " · ${wotd.level}" else "",
                fontSize = 16.sp, fontWeight = FontWeight.Bold, color = MeanInk,
                modifier = Modifier.padding(top = 2.dp),
            )
            Spacer(Modifier.height(9.dp))
            Row(
                Modifier.background(Color.White, CircleShape)
                    .padding(horizontal = 14.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("مثال", fontSize = 12.5.sp, fontWeight = FontWeight.ExtraBold, color = InkHome)
                Spacer(Modifier.width(6.dp))
                ClayIcon(R.drawable.clay_play, 19.dp)
            }
            Spacer(Modifier.height(9.dp))
            Column(
                Modifier.fillMaxWidth(0.62f)
                    .shadow(6.dp, RoundedCornerShape(16.dp), spotColor = Color(0x24A06E00))
                    .background(Color.White, RoundedCornerShape(16.dp))
                    .padding(horizontal = 14.dp, vertical = 9.dp),
            ) {
                Text(
                    exampleAnnotated(wotd),
                    fontSize = 14.5.sp, fontWeight = FontWeight.Bold, color = InkHome,
                    textAlign = TextAlign.Left,
                    modifier = Modifier.fillMaxWidth(),
                )
                if (wotd.exampleFa.isNotBlank()) {
                    Text(
                        wotd.exampleFa,
                        fontSize = 12.sp, fontWeight = FontWeight.SemiBold,
                        color = Color(0xFF6E675A),
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }
            }
        }
    }
}

/** Example sentence with the word itself underlined in vivid yellow. */
private fun exampleAnnotated(wotd: Wotd) = buildAnnotatedString {
    val ex = wotd.exampleEn
    val m = Regex("\\b" + Regex.escape(wotd.word) + "\\w*", RegexOption.IGNORE_CASE).find(ex)
    if (m == null) {
        append(ex)
    } else {
        append(ex.substring(0, m.range.first))
        withStyle(
            SpanStyle(
                textDecoration = TextDecoration.Underline,
                color = InkHome,
            ),
        ) { append(m.value) }
        append(ex.substring(m.range.last + 1))
    }
}

@Composable
private fun HomeCard(
    pal: HomePalette,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
    content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit,
) {
    Column(
        modifier
            .shadow(8.dp, RoundedCornerShape(20.dp), spotColor = Color(0x12786946))
            .background(pal.card, RoundedCornerShape(20.dp))
            .border(1.dp, pal.line, RoundedCornerShape(20.dp))
            .clickable(role = Role.Button) { onClick() }
            .padding(horizontal = 15.dp, vertical = 12.dp),
        content = content,
    )
}

/** Soft 3D clay icon (generated set, no faces) at an exact dp size. */
@Composable
private fun ClayIcon(res: Int, size: androidx.compose.ui.unit.Dp, desc: String? = null) {
    Image(
        painterResource(res), contentDescription = desc,
        modifier = Modifier.size(size), contentScale = ContentScale.Fit,
    )
}

@Composable
private fun CardIcon(res: Int) {
    // clay stands on its own — no yellow disc behind a yellow icon
    ClayIcon(res, 40.dp)
    Spacer(Modifier.height(4.dp))
}

@Composable
private fun ProgressBar(pal: HomePalette, fraction: Float) {
    Box(
        Modifier.fillMaxWidth().height(6.dp)
            .clip(CircleShape)
            .background(pal.track),
    ) {
        Box(
            Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).fillMaxHeight()
                .clip(CircleShape)
                .background(Vivid),
        )
    }
}

@Composable
private fun ContinueRow(
    pal: HomePalette,
    icon: Int,
    title: String,
    subtitle: String,
    fraction: Float,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Row(
        modifier.fillMaxWidth()
            .shadow(8.dp, RoundedCornerShape(20.dp), spotColor = Color(0x12786946))
            .background(pal.card, RoundedCornerShape(20.dp))
            .border(1.dp, pal.line, RoundedCornerShape(20.dp))
            .clickable(role = Role.Button) { onClick() }
            .padding(horizontal = 15.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ClayIcon(icon, 42.dp)
        Spacer(Modifier.width(13.dp))
        Column(Modifier.weight(1f)) {
            Text(
                title, fontSize = 15.5.sp, fontWeight = FontWeight.ExtraBold, color = pal.ink,
                maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
            Text(
                subtitle, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = pal.muted,
                modifier = Modifier.padding(top = 1.dp),
            )
            Spacer(Modifier.height(6.dp))
            ProgressBar(pal, fraction)
            Spacer(Modifier.height(3.dp))
        }
        Spacer(Modifier.width(10.dp))
        Text(
            "${faNum((fraction * 100).toInt())}٪",
            fontSize = 12.sp, fontWeight = FontWeight.ExtraBold, color = pal.muted,
        )
        Spacer(Modifier.width(4.dp))
        ChevronIcon(modifier = Modifier.size(15.dp), color = ChevTint)
    }
}

/** «۵ دی» — Persian-calendar day + month, Persian digits (web Intl fa-IR). */
private fun persianToday(): String {
    val raw = runCatching {
        android.icu.text.SimpleDateFormat("d MMMM", Locale.forLanguageTag("fa-IR"))
            .format(java.util.Date())
    }.getOrDefault("")
    val digits = charArrayOf('۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹')
    return raw.map { c -> when (c) { in '0'..'9' -> digits[c - '0']; in '٠'..'٩' -> digits[c - '٠']; else -> c } }.joinToString("")
}

/** ‹ chevron (RTL «next») — kept for Mistakes/Words screens. */
@Composable
fun ChevronIcon(modifier: Modifier = Modifier, color: Color) {
    Canvas(modifier) {
        val w = size.width
        val h = size.height
        val p = androidx.compose.ui.graphics.Path().apply {
            moveTo(w * 0.72f, h * 0.18f)
            lineTo(w * 0.28f, h * 0.5f)
            lineTo(w * 0.72f, h * 0.82f)
        }
        drawPath(
            p,
            color = color,
            style = Stroke(width = w * 0.34f, cap = StrokeCap.Round, join = StrokeJoin.Round),
        )
    }
}
