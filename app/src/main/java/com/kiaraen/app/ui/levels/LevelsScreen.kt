package com.kiaraen.app.ui.levels

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeOut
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.common.rememberUserId
import com.kiaraen.app.domain.isLessonId
import com.kiaraen.app.domain.lessonTickMark
import com.kiaraen.app.ui.kiara.ArchPanel
import com.kiaraen.app.ui.kiara.BigAction
import com.kiaraen.app.ui.kiara.ClayBack
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.KickerPill
import com.kiaraen.app.ui.kiara.StageSection
import com.kiaraen.app.ui.kiara.StageSheet
import com.kiaraen.app.ui.kiara.SunnyHeader
import com.kiaraen.app.ui.kiara.TubeProgress
import com.kiaraen.app.ui.kiara.faNum
import com.kiaraen.app.ui.kiara.overlapUp
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.CardShadow
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldDark
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Lalezar
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold
import kotlinx.coroutines.delay

/**
 * پکیج سطح — from-scratch «مسیر کوهستان» (2026-12-26): the picker is a
 * winding trail of level nodes; a level opens on a stairs poster with
 * real progress, «ادامه یادگیری» + «آزمون سطح» in the sheet, then the
 * categories as alternating trail stops with per-category progress.
 * [directLevel] opens straight into a level behind the loader.
 */
@Composable
fun LevelsScreen(
    onOpenQuiz: (String) -> Unit,
    onOpenLearn: (String, String) -> Unit = { _, _ -> },
    directLevel: String? = null,
    onBack: () -> Unit = {},
) {
    val contentDao = LocalAppContainer.current.database.contentDao()

    var selectedLevel by rememberSaveable { mutableStateOf(directLevel) }
    LaunchedEffect(directLevel) { if (directLevel != null) selectedLevel = directLevel }
    val levelsFlow = remember { contentDao.levels() }
    val levels by levelsFlow.collectAsState(initial = emptyList())

    /* Detail back (system gesture AND the header ClayBack) returns to the
       picker when the level was picked here; only a direct entry exits. */
    val detailBack: () -> Unit = { if (directLevel == null) selectedLevel = null else onBack() }
    BackHandler(enabled = selectedLevel != null) { detailBack() }

    val levelId = selectedLevel
    if (levelId == null) {
        // winding trail picker
        LazyColumn(
            modifier = Modifier.fillMaxSize().stageBackground(),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            item {
                Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
                    SunnyHeader(
                        title = "سطح‌ها",
                        subtitle = "مسیر رو قدم‌به‌قدم بالا برو",
                        kicker = "مسیر کوهستان",
                        icon = R.drawable.clay_stairs,
                        onBack = onBack,
                    )
                    Spacer(Modifier.height(14.dp))
                }
            }
            items(levels.size) { i ->
                val lv = levels[i]
                Box(
                    Modifier.stageColumn().padding(horizontal = 20.dp),
                    contentAlignment = if (i % 2 == 0) Alignment.CenterStart else Alignment.CenterEnd,
                ) {
                    Row(
                        Modifier
                            .fillMaxWidth(0.86f)
                            .shadow(7.dp, RoundedCornerShape(28.dp), ambientColor = CardShadow, spotColor = CardShadow)
                            .clip(RoundedCornerShape(28.dp))
                            .background(if (i % 2 == 0) Gold else Cream, RoundedCornerShape(28.dp))
                            .then(
                                if (i % 2 == 0) Modifier
                                else Modifier.border(1.dp, Line, RoundedCornerShape(28.dp)),
                            )
                            .selectable(selected = lv.id == selectedLevel, role = Role.RadioButton) {
                                selectedLevel = lv.id
                            }
                            .padding(horizontal = 16.dp, vertical = 13.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            Modifier
                                .size(52.dp)
                                .background(
                                    if (i % 2 == 0) Color.White.copy(alpha = 0.55f) else GoldLight,
                                    CircleShape,
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                lv.id,
                                fontSize = 19.sp,
                                fontWeight = FontWeight.Black,
                                color = if (i % 2 == 0) OnGold else GoldDark,
                            )
                        }
                        Spacer(Modifier.width(14.dp))
                        Column(Modifier.weight(1f)) {
                            Text(
                                lv.title,
                                fontSize = 17.sp,
                                fontWeight = FontWeight.Black,
                                color = if (i % 2 == 0) OnGold else Ink,
                            )
                            Text(
                                "ایستگاه ${faNum(i + 1)} مسیر",
                                fontSize = 12.sp,
                                color = if (i % 2 == 0) OnGold.copy(alpha = 0.72f) else Muted,
                            )
                        }
                        ClayIcon(R.drawable.clay_arrow_back, 26.dp)
                    }
                }
                Spacer(Modifier.height(14.dp))
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    } else {
        LevelDetail(
            levelId = levelId,
            onBack = detailBack,
            onOpenQuiz = onOpenQuiz,
            onOpenLearn = onOpenLearn,
        )
    }
}

@Composable
private fun LevelDetail(
    levelId: String,
    onBack: () -> Unit,
    onOpenQuiz: (String) -> Unit,
    onOpenLearn: (String, String) -> Unit,
) {
    val container = LocalAppContainer.current
    val uid = rememberUserId()
    val contentDao = container.database.contentDao()
    val progressDao = container.database.progressDao()

    val catsFlow = remember(levelId) { contentDao.categoriesOf(levelId) }
    val cats by catsFlow.collectAsState(initial = emptyList())
    val wordCount by remember(levelId) { contentDao.wordCountOf(levelId) }.collectAsState(initial = 0)
    val learnedInLv by remember(levelId, uid) { progressDao.learnedInLevel(levelId, uid) }
        .collectAsState(initial = 0)
    val perCat by remember(uid) { progressDao.learnedPerCategory(uid) }
        .collectAsState(initial = emptyList())
    val perCatMap = remember(perCat) { perCat.associate { it.catId to it.cnt } }
    val ticks by remember(uid) { progressDao.lessonTicks(uid) }.collectAsState(initial = emptyList())
    val tickMap = remember(ticks) {
        ticks.associate { row ->
            row.catId to lessonTickMark(
                row.totalWords, row.readWords, row.mistakeWords,
                row.passed == 1, row.failed == 1,
            )
        }
    }
    val passedLessons = remember(ticks) {
        ticks.filter { it.passed == 1 }.map { it.lessonId }.toSet()
    }

    val levelTag = remember(levelId) {
        mapOf(
            "A1" to "مبتدی", "A2" to "پایه", "B1" to "میانی",
            "B2" to "متوسط رو به بالا", "C1" to "پیشرفته", "C2" to "تسلط کامل",
        )[levelId] ?: ""
    }
    val progress = if (wordCount > 0) learnedInLv.toFloat() / wordCount else 0f

    Box(Modifier.fillMaxSize().stageBackground(), contentAlignment = Alignment.TopCenter) {
        LazyColumn(Modifier.fillMaxSize().stageColumn().padding(horizontal = 20.dp)) {
            item {
                Spacer(Modifier.height(16.dp))
                ArchPanel {
                    Column(
                        Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 18.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            KickerPill(
                                "${faNum(wordCount)} واژه · $levelTag",
                                onGold = true,
                            )
                            Spacer(Modifier.weight(1f))
                            ClayBack(onBack, size = 44.dp)
                        }
                        Spacer(Modifier.height(8.dp))
                        ClayIcon(R.drawable.clay_stairs, 76.dp)
                        Spacer(Modifier.height(8.dp))
                        Text(
                            when {
                                levelId.startsWith("book") -> "جلد ${faNum(levelId.removePrefix("book").toIntOrNull() ?: 0)}"
                                levelId == "extra" -> "واژه‌های اضافه"
                                else -> "پکیج واژگان $levelId"
                            },
                            fontFamily = Lalezar,
                            fontSize = 26.sp,
                            lineHeight = 32.sp,
                            color = OnGold,
                            textAlign = TextAlign.Center,
                        )
                        Text(
                            "یونیت‌های این جلد، به همان ترتیب ربات.",
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Bold,
                            color = OnGold.copy(alpha = 0.72f),
                            textAlign = TextAlign.Center,
                        )
                        Spacer(Modifier.height(18.dp))
                        TubeProgress(fraction = progress, height = 12.dp, onGold = true)
                        Spacer(Modifier.height(9.dp))
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                "${faNum(learnedInLv)} از ${faNum(wordCount)} واژه مرور شده",
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = OnGold,
                            )
                            Text(
                                "${faNum((progress * 100).toInt())}٪ مسیر",
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.Bold,
                                color = OnGold.copy(alpha = 0.72f),
                            )
                        }
                        Spacer(Modifier.height(36.dp))
                    }
                }
                StageSheet(Modifier.padding(horizontal = 10.dp).overlapUp(30.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        BigAction(
                            text = "ادامه یادگیری",
                            onClick = {
                                /* Book levels continue at the first not-yet-passed
                                   unit (web currentPos), never a random level sample. */
                                val nextUnit = cats.firstOrNull {
                                    isLessonId(it.key) && it.key !in passedLessons
                                } ?: cats.lastOrNull { isLessonId(it.key) }
                                if (nextUnit != null) onOpenLearn("category:${nextUnit.id}", "flash")
                                else onOpenLearn("level:$levelId", "flash")
                            },
                            icon = R.drawable.clay_play,
                            modifier = Modifier.weight(1f),
                        )
                        BigAction(
                            text = "🎯 آزمون یونیت",
                            onClick = { onOpenQuiz("level:$levelId") },
                            icon = R.drawable.clay_quiz,
                            filled = false,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                StageSection(
                    "یونیت‌ها",
                    actionText = "${faNum(cats.size)} یونیت",
                )
            }

            items(cats.size) { i ->
                val cat = cats[i]
                CategoryStop(
                    title = cat.title,
                    catId = cat.id,
                    iconRes = catCoverRes(i),
                    learned = perCatMap[cat.id] ?: 0,
                    tick = tickMap[cat.id].orEmpty(),
                    flip = i % 2 == 1,
                ) { onOpenLearn("category:${cat.id}", "flash") }
                Spacer(Modifier.height(12.dp))
            }
            item { Spacer(Modifier.height(26.dp)) }
        }
        LevelLoader()
    }
}


/** One trail stop: cover disc, title, real per-category progress. */
@Composable
private fun CategoryStop(
    title: String,
    catId: Long,
    iconRes: Int,
    learned: Int,
    tick: String = "",
    flip: Boolean,
    onClick: () -> Unit,
) {
    val container = LocalAppContainer.current
    val total by remember(catId) { container.database.contentDao().wordCountOfCategory(catId) }
        .collectAsState(initial = 0)
    val fraction = if (total > 0) (learned.toFloat() / total).coerceIn(0f, 1f) else 0f
    Box(
        Modifier.fillMaxWidth(),
        contentAlignment = if (flip) Alignment.CenterEnd else Alignment.CenterStart,
    ) {
        Row(
            Modifier
                .fillMaxWidth(0.92f)
                .shadow(7.dp, RoundedCornerShape(26.dp), ambientColor = CardShadow, spotColor = CardShadow)
                .clip(RoundedCornerShape(26.dp))
                .background(Cream, RoundedCornerShape(26.dp))
                .border(1.dp, Line, RoundedCornerShape(26.dp))
                .clickable(role = Role.Button) { onClick() }
                .padding(horizontal = 15.dp, vertical = 13.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier
                    .size(58.dp)
                    .background(GoldLight, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Image(
                    painterResource(iconRes),
                    contentDescription = null,
                    modifier = Modifier.size(58.dp),
                    contentScale = ContentScale.Fit,
                )
            }
            Spacer(Modifier.width(13.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    title,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Black,
                    color = Ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(7.dp))
                TubeProgress(fraction = fraction, height = 8.dp)
                Spacer(Modifier.height(6.dp))
                Text(
                    "${faNum(learned)} از ${faNum(total)} واژه" +
                        if (tick.isNotEmpty()) " · $tick" else "",
                    fontSize = 11.5.sp,
                    color = Muted,
                )
            }
            Spacer(Modifier.width(8.dp))
            ClayIcon(R.drawable.clay_arrow_back, 24.dp)
        }
    }
}

/** کاور دسته از ۱۶ کتاب موضوعی clay (چرخش پایدار). */
internal fun catCoverRes(index: Int): Int = com.kiaraen.app.ui.words.topicCoverRes(index)

/**
 * لودر سطح — the level book rises on a yellow arch while Kiara (back
 * view, no face) peeks over it; tap to skip.
 */
@Composable
private fun LevelLoader() {
    var show by remember { mutableStateOf(true) }
    LaunchedEffect(Unit) {
        delay(2400)
        show = false
    }
    val scale = remember { Animatable(0.55f) }
    LaunchedEffect(show) {
        if (show) scale.animateTo(1f, tween(460))
    }
    AnimatedVisibility(
        visible = show,
        exit = fadeOut(tween(320)),
        modifier = Modifier.fillMaxSize(),
    ) {
        Box(
            Modifier
                .fillMaxSize()
                .stageBackground()
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    role = Role.Button,
                ) { show = false },
            contentAlignment = Alignment.Center,
        ) {
            Column(
                Modifier.stageColumn().padding(horizontal = 28.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                ArchPanel {
                    Column(
                        Modifier.fillMaxWidth().padding(top = 40.dp, bottom = 44.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Box(contentAlignment = Alignment.BottomCenter) {
                            Image(
                                painterResource(R.drawable.clay_avatar_1),
                                contentDescription = null,
                                modifier = Modifier
                                    .align(Alignment.TopCenter)
                                    .padding(bottom = 80.dp)
                                    .size(76.dp),
                            )
                            Image(
                                painterResource(R.drawable.clay_book),
                                contentDescription = null,
                                modifier = Modifier
                                    .size(112.dp)
                                    .graphicsLayer {
                                        scaleX = scale.value
                                        scaleY = scale.value
                                    },
                            )
                        }
                    }
                }
                Spacer(Modifier.height(22.dp))
                Text(
                    "در حال آماده‌سازی پکیج سطح…",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = Ink,
                )
                Spacer(Modifier.height(14.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    repeat(3) {
                        val bob = remember { Animatable(0f) }
                        LaunchedEffect(Unit) {
                            while (true) {
                                bob.animateTo(
                                    -6f,
                                    keyframes { durationMillis = 620; 0f at 0; -6f at 310; 0f at 620 },
                                )
                            }
                        }
                        Box(
                            Modifier
                                .size(10.dp)
                                .graphicsLayer { translationY = bob.value }
                                .background(Gold, CircleShape),
                        )
                    }
                }
            }
        }
    }
}
