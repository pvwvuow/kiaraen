package com.kiaraen.app.ui.learn

import android.util.Log
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.core.TtsPlayer
import com.kiaraen.app.core.answerFeedback
import com.kiaraen.app.data.local.CoinKind
import com.kiaraen.app.data.local.ContentDao
import com.kiaraen.app.data.local.WordBookmarkEntity
import com.kiaraen.app.data.local.WordEntity
import com.kiaraen.app.data.sync.SyncWorker
import com.kiaraen.app.domain.ReviewMode
import com.kiaraen.app.domain.ReviewResult
import com.kiaraen.app.domain.isLessonId
import com.kiaraen.app.domain.lessonQuizRef
import com.kiaraen.app.ui.common.LOCAL_USER_ID
import com.kiaraen.app.ui.common.awardGoalCoinsIfReached
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.kiara.ArchPanel
import com.kiaraen.app.ui.kiara.BigAction
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.EmptyStage
import com.kiaraen.app.ui.kiara.KickerPill
import com.kiaraen.app.ui.kiara.LoadingStage
import com.kiaraen.app.ui.kiara.RailProgress
import com.kiaraen.app.ui.kiara.StageSheet
import com.kiaraen.app.ui.kiara.SunnyHeader
import com.kiaraen.app.ui.kiara.faNum
import com.kiaraen.app.ui.kiara.overlapUp
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Lalezar
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold
import kotlin.random.Random
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * یادگیری — from-scratch «صحنهٔ واژه» (2026-12-26): the word stands on a
 * vivid yellow arch stage, the meaning lives on the white sheet that
 * overlaps it, grading sits in a dock under the sheet. Segment rail on
 * top counts the session. Modes from the topic screen:
 *   flash     → manual flip
 *   listen    → auto-speaks the word on every card (بلندخوانی)
 *   pronounce → auto-speaks too (تلفظ تکی)
 * Every graded card is a real FLASHCARD review → SRS + sync untouched.
 */
private const val TAG = "LearnScreen"
private const val SESSION_SIZE = 12
/* Web economy (kiara-live.js onLearn): +3 coins for a word seen for the
   first time and answered «بلدم» (daily learn pay capped at one unit). */
private const val COINS_PER_NEW_CARD = 3

@Composable
fun LearnScreen(
    ref: String,          // collection:<id> | level:A1 | goal
    mode: String = "flash",
    onExit: () -> Unit,
    onOpenQuiz: (String) -> Unit,
) {
    val container = LocalAppContainer.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val contentDao = container.database.contentDao()
    val progressDao = container.database.progressDao()
    val progressRepo = container.progressRepository

    var ownerId by remember { mutableStateOf(LOCAL_USER_ID) }
    var loading by remember { mutableStateOf(true) }
    var title by remember { mutableStateOf("یادگیری") }
    var cards by remember { mutableStateOf<List<WordEntity>>(emptyList()) }
    var index by remember { mutableIntStateOf(0) }
    // slide mode: furthest card reached + cards already graded, so
    // browsing back/forward never re-grades or re-pays a card
    var frontier by remember { mutableIntStateOf(0) }
    var gradedIds by remember { mutableStateOf(setOf<Long>()) }
    var flipped by remember { mutableStateOf(false) }
    var knownCount by remember { mutableIntStateOf(0) }
    var sessionCoins by remember { mutableIntStateOf(0) }
    var seenWordIds by remember { mutableStateOf(setOf<Long>()) }
    val soundsOn by remember { container.appPrefs.soundsOn }.collectAsState(initial = true)
    val meaningAuto by remember { container.appPrefs.showMeaningFirst }.collectAsState(initial = true)
    val view = LocalView.current
    var bookmarks by remember { mutableStateOf(setOf<Long>()) }
    // Last grade write: the end-stage quiz must not open (and complete)
    // before it lands, or a wrong last card's mistake is recorded after
    // the lesson pass forgave the unit and re-blocks the tick.
    var lastGradeWrite by remember { mutableStateOf<kotlinx.coroutines.Job?>(null) }
    var lessonId by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(ref) {
        val uid = runCatching { container.authRepository.currentUserId() }.getOrNull() ?: LOCAL_USER_ID
        ownerId = uid
        title = when {
            ref.startsWith("collection:") ->
                ref.removePrefix("collection:").toLongOrNull()
                    ?.let { id ->
                        runCatching { contentDao.collections().first() }.getOrNull()
                            ?.firstOrNull { it.id == id }?.title
                    }
                    ?.let { "مجموعه $it" } ?: "فلش‌کارت"
            ref.startsWith("level:") -> "پکیج سطح ${ref.removePrefix("level:")}"
            ref.startsWith("category:") -> {
                val cat = ref.removePrefix("category:").toLongOrNull()
                    ?.let { runCatching { contentDao.categoryById(it) }.getOrNull() }
                lessonId = cat?.key?.takeIf(::isLessonId)
                cat?.title?.let { if (lessonId != null) "درس $it" else "دسته $it" } ?: "فلش‌کارت"
            }
            else -> "یادگیری امروز"
        }
        val dueIds = if (ref == "goal") {
            runCatching {
                progressDao.dueQueue(uid, System.currentTimeMillis(), SESSION_SIZE).map { it.wordId }
            }.getOrDefault(emptyList())
        } else emptyList()
        cards = runCatching {
            val lid = lessonId
            if (lid != null) {
                /* Canonical lesson: the whole 20-word unit in book order,
                   never a shuffled 12-card sample (web/bot lesson rule). */
                val cat = contentDao.categoryByKey(lid)
                if (cat == null) emptyList()
                else contentDao.wordsOfCategoryOrdered(cat.id)
                    .filter { !it.meaningFa.isNullOrBlank() }
            } else poolFor(ref, contentDao, uid, dueIds)
        }.getOrElse {
            Log.e(TAG, "learn pool failed for $ref", it)
            emptyList()
        }
        bookmarks = runCatching { progressDao.bookmarkIds(uid).first() }
            .getOrDefault(emptyList()).toSet()
        seenWordIds = runCatching {
            progressDao.progressWordIds(uid, cards.map { it.id }).toSet()
        }.getOrDefault(emptySet())
        loading = false
    }

    // auto-speak for the listening / pronunciation modes
    LaunchedEffect(index, mode, loading) {
        if (loading || cards.isEmpty() || index >= cards.size) return@LaunchedEffect
        if (mode == "listen" || mode == "pronounce") {
            val rate = runCatching { container.appPrefs.speechRate.first() }.getOrDefault("normal")
            TtsPlayer.speakWord(context, cards[index].word, rate)
        }
    }

    // «نمایش خودکار معنی» (web ST.set.auto): reveal after 2.6s, tap still flips
    LaunchedEffect(index, meaningAuto, loading) {
        if (!meaningAuto || loading || cards.isEmpty() || index >= cards.size) return@LaunchedEffect
        kotlinx.coroutines.delay(2600)
        flipped = true
    }

    fun grade(knew: Boolean, expectedIndex: Int) {
        /* Double-tap guard: a queued second click still carries the index
           it was composed for; once the first grade advanced [index], the
           stale click must not grade (and skip) the next, unseen card. */
        if (expectedIndex != index) return
        val card = cards.getOrNull(index) ?: return
        if (card.id in gradedIds) {
            // slide back then forward again: browse only, no second grade
            flipped = false
            index++
            if (index > frontier) frontier = index
            return
        }
        gradedIds = gradedIds + card.id
        answerFeedback(view, knew, soundsOn)
        val isNewKnown = knew && card.id !in seenWordIds
        if (knew) knownCount++
        seenWordIds = seenWordIds + card.id
        val uid = ownerId
        lastGradeWrite = container.writeScope.launch {
            runCatching {
                progressRepo.recordReview(
                    userId = uid, wordId = card.id,
                    result = if (knew) ReviewResult.CORRECT else ReviewResult.AGAIN,
                    mode = ReviewMode.FLASHCARD,
                    quizRef = ref,
                )
                if (isNewKnown) {
                    // actual paid coins (daily cap inside), persisted —
                    // the HUD used to show coins that were never stored.
                    // writeScope is IO: concurrent grades would race the
                    // read-modify-write on Compose state, so the += is
                    // serialised on Main.
                    val paid = container.appPrefs.awardCoins(
                        CoinKind.LEARN, COINS_PER_NEW_CARD,
                    )
                    withContext(Dispatchers.Main) { sessionCoins += paid }
                }
                awardGoalCoinsIfReached(container, progressDao, uid)
            }.onFailure { Log.e(TAG, "recordReview failed", it) }
        }
        flipped = false
        if (index + 1 >= cards.size) {
            scope.launch { runCatching { SyncWorker.enqueueOneShot(context) } }
        }
        index++
        if (index > frontier) frontier = index
    }

    fun goPrev() {
        if (index <= 0) return
        flipped = false
        index--
    }

    fun goNext() {
        if (index < frontier && index + 1 < cards.size) {
            flipped = false
            index++
        } else {
            grade(true, index) // frontier: «بعدی» is the «بلدم» advance
        }
    }

    Column(
        Modifier.fillMaxSize().stageBackground(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().fillMaxSize().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = title,
                subtitle = when (mode) {
                    "listen" -> "بلندخوانی — گوش بده و تکرار کن"
                    "pronounce" -> "تلفظ تکی — صدای هر واژه رو بشنو"
                    else -> "درسِ روزمره، قدم‌به‌قدم"
                },
                kicker = "صحنهٔ واژه",
                icon = R.drawable.clay_cards,
                onBack = onExit,
            )

            when {
                loading -> LoadingStage(R.drawable.clay_cards, "داریم کارت‌ها رو می‌چینیم…")
                cards.isEmpty() -> {
                    Spacer(Modifier.height(18.dp))
                    EmptyStage(
                        icon = R.drawable.clay_cards,
                        title = "این بخش هنوز کارت آماده نداره",
                        subtitle = "یه مجموعهٔ دیگه رو امتحان کن",
                        actionText = "بازگشت",
                        actionIcon = R.drawable.clay_arrow_back,
                        onAction = onExit,
                    )
                }
                index >= cards.size -> {
                    Spacer(Modifier.height(18.dp))
                    EndStage(
                        learned = knownCount,
                        total = cards.size,
                        coins = sessionCoins,
                        onBack = onExit,
                        onPrev = { flipped = false; index = cards.size - 1 },
                        onQuiz = {
                            val pending = lastGradeWrite
                            val target = lessonId?.let(::lessonQuizRef)
                                ?: if (ref == "goal") "review" else ref
                            if (pending == null || pending.isCompleted) {
                                onOpenQuiz(target)
                            } else {
                                container.writeScope.launch {
                                    pending.join()
                                    withContext(Dispatchers.Main) { onOpenQuiz(target) }
                                }
                            }
                        },
                    )
                }
                else -> {
                    val card = cards[index]
                    Spacer(Modifier.height(10.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        KickerPill("کارت ${faNum(index + 1)} از ${faNum(cards.size)}")
                        Spacer(Modifier.weight(1f))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            ClayIcon(R.drawable.clay_coin, 26.dp)
                            Spacer(Modifier.width(5.dp))
                            Text(
                                faNum(sessionCoins),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Black,
                                color = Ink,
                            )
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    RailProgress(done = index, total = cards.size)

                    /* card centred on screen (Mohammad): equal spacers
                       above/below the card + controls group */
                    Spacer(Modifier.weight(1f))
                    var dragX by remember(index) { mutableStateOf(0f) }
                    Box(
                        Modifier
                            .fillMaxWidth()
                            .graphicsLayer { translationX = dragX; rotationZ = dragX / 60f }
                            .pointerInput(index) {
                                detectHorizontalDragGestures(
                                    onDragEnd = {
                                        val dx = dragX
                                        dragX = 0f
                                        if (dx > 90f) goPrev() else if (dx < -90f) goNext()
                                    },
                                    onDragCancel = { dragX = 0f },
                                ) { _, amount -> dragX += amount }
                            },
                    ) {
                    WordStage(
                        word = card.word,
                        pos = card.pos,
                        meaning = card.meaningFa.orEmpty(),
                        flipped = flipped,
                        onFlip = { flipped = !flipped },
                        bookmarked = card.id in bookmarks,
                        onBookmark = {
                            val uid = ownerId
                            // flip synchronously: two rapid taps used to read
                            // the same snapshot and launch two identical
                            // writes, so toggle-twice ended up bookmarked
                            val added = card.id !in bookmarks
                            bookmarks = if (added) bookmarks + card.id else bookmarks - card.id
                            // writeScope: exiting right after the tap used to
                            // cancel the composition-scope DB write
                            container.writeScope.launch {
                                runCatching {
                                    if (added) {
                                        progressDao.addBookmark(
                                            WordBookmarkEntity(
                                                userId = uid, wordId = card.id, createdAt = System.currentTimeMillis(),
                                            ),
                                        )
                                    } else {
                                        progressDao.removeBookmark(uid, card.id)
                                    }
                                }.onFailure {
                                    bookmarks = if (added) bookmarks - card.id else bookmarks + card.id
                                }
                            }
                        },
                        onSpeak = {
                            scope.launch {
                                val rate = runCatching { container.appPrefs.speechRate.first() }.getOrDefault("normal")
                                TtsPlayer.speakWord(context, card.word, rate)
                            }
                        },
                    )
                    }
                    Spacer(Modifier.height(16.dp))
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        BigAction(
                            text = "› قبلی",
                            onClick = { goPrev() },
                            filled = false,
                            enabled = index > 0,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            "کارت ${faNum(index + 1)} از ${faNum(cards.size)}",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = Muted,
                        )
                        BigAction(
                            text = "بعدی ‹",
                            onClick = { goNext() },
                            filled = false,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Spacer(Modifier.height(12.dp))
                    if (flipped) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            BigAction(
                                text = "یادآوری",
                                onClick = { grade(false, index) },
                                icon = R.drawable.clay_refresh,
                                filled = false,
                                modifier = Modifier.weight(1f),
                            )
                            BigAction(
                                text = "بلدم",
                                onClick = { grade(true, index) },
                                icon = R.drawable.clay_check,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    } else {
                        BigAction(
                            text = "معنی رو نشون بده",
                            onClick = { flipped = true },
                            icon = R.drawable.clay_eye,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    Spacer(Modifier.weight(1f))
                }
            }
        }
    }
}

/** Session pool: 12 mixed cards for the ref (due-first for the daily goal). */
suspend fun poolFor(
    ref: String,
    contentDao: ContentDao,
    uid: String,
    dueWordIds: List<Long> = emptyList(),
): List<WordEntity> {
    if (!ref.startsWith("collection:") && !ref.startsWith("level:") &&
        !ref.startsWith("category:")
    ) {
        /* Daily goal: due cards first, in due order (wordsByIds is an IN
           query — unordered), then a shuffled random fill for the rest of
           the session. The old merge-then-shuffle-then-take let random
           cards displace due ones. Oversample the fill so overlap with
           the due set cannot leave the session short. */
        val dueOrder = dueWordIds.take(SESSION_SIZE)
        val dueWords = if (dueOrder.isEmpty()) emptyList()
            else contentDao.wordsByIds(dueOrder)
                .filter { !it.meaningFa.isNullOrBlank() }
                .sortedBy { dueOrder.indexOf(it.id) }
                .take(SESSION_SIZE)
        if (dueWords.size >= SESSION_SIZE) return dueWords
        val dueIds = dueWords.map { it.id }.toSet()
        val fill = contentDao.randomWords(SESSION_SIZE * 3)
            .filter { !it.meaningFa.isNullOrBlank() && it.id !in dueIds }
            .distinctBy { it.id }
            .shuffled(Random(System.currentTimeMillis()))
            .take(SESSION_SIZE - dueWords.size)
        return dueWords + fill
    }
    val list = when {
        ref.startsWith("collection:") ->
            ref.removePrefix("collection:").toLongOrNull()
                ?.let { contentDao.wordsOfCollectionOnce(it) }.orEmpty()
        ref.startsWith("level:") ->
            contentDao.wordsOfLevelOnce(ref.removePrefix("level:"))
        else ->
            ref.removePrefix("category:").toLongOrNull()
                ?.let { contentDao.wordsOfCategoryOnce(it) }.orEmpty()
    }
    return list.filter { !it.meaningFa.isNullOrBlank() }
        .shuffled(Random(System.currentTimeMillis()))
        .take(SESSION_SIZE)
}


/**
 * The word stage: yellow arch with the word huge in the middle, mascot
 * peeking from the arch's foot, and the meaning sheet overlapping the
 * arch once flipped. Tap the arch to flip back and forth.
 */
@Composable
private fun WordStage(
    word: String,
    pos: String?,
    meaning: String,
    flipped: Boolean,
    onFlip: () -> Unit,
    bookmarked: Boolean,
    onBookmark: () -> Unit,
    onSpeak: () -> Unit,
) {
    val rotation by animateFloatAsState(
        targetValue = if (flipped) 1f else 0f,
        animationSpec = tween(380),
        label = "stageFlip",
    )
    Column {
        ArchPanel(
            Modifier.clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                role = Role.Button,
            ) { onFlip() },
        ) {
            // mascot sitting at the foot of the arch (baked #FECE01 blends in)
            Image(
                painterResource(R.drawable.ki_mascot_home),
                contentDescription = null,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .height(96.dp)
                    .graphicsLayer { alpha = 0.96f },
            )
            Column(
                Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 20.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier
                            .size(46.dp)
                            .background(Color.White.copy(alpha = 0.55f), CircleShape)
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                                role = Role.Button,
                            ) { onBookmark() },
                        contentAlignment = Alignment.Center,
                    ) {
                        Image(
                            painterResource(R.drawable.clay_bookmark),
                            contentDescription = "ذخیره",
                            modifier = Modifier
                                .size(27.dp)
                                .graphicsLayer { alpha = if (bookmarked) 1f else 0.38f },
                        )
                    }
                    Spacer(Modifier.weight(1f))
                    if (!pos.isNullOrBlank()) {
                        KickerPill(pos, onGold = true)
                    }
                }
                Spacer(Modifier.height(26.dp))
                Text(
                    word,
                    fontSize = 38.sp,
                    lineHeight = 46.sp,
                    fontWeight = FontWeight.Black,
                    color = Color.White,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    modifier = Modifier.graphicsLayer {
                        scaleX = 1f - 0.08f * rotation
                        scaleY = 1f - 0.08f * rotation
                    },
                )
                Spacer(Modifier.height(16.dp))
                Box(
                    Modifier
                        .size(54.dp)
                        .background(Color.White, CircleShape)
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            role = Role.Button,
                        ) { onSpeak() },
                    contentAlignment = Alignment.Center,
                ) {
                    ClayIcon(R.drawable.clay_speaker, 36.dp, desc = "تلفظ")
                }
                Spacer(Modifier.height(64.dp))
            }
        }

        StageSheet(Modifier.padding(horizontal = 12.dp).overlapUp(40.dp)) {
            if (flipped) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    ClayIcon(R.drawable.clay_bulb, 38.dp)
                    Spacer(Modifier.width(10.dp))
                    Text("معنی واژه", fontSize = 12.sp, fontWeight = FontWeight.ExtraBold, color = Muted)
                }
                Spacer(Modifier.height(8.dp))
                Text(
                    meaning.ifBlank { "معنی ثبت نشده" },
                    fontSize = 22.sp,
                    lineHeight = 36.sp,
                    fontWeight = FontWeight.Black,
                    color = Ink,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    word,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = Muted,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            } else {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    ClayIcon(R.drawable.clay_eye, 34.dp)
                    Spacer(Modifier.width(10.dp))
                    Column {
                        Text(
                            "اول خودت حدس بزن",
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Black,
                            color = Ink,
                        )
                        Text(
                            "بعد روی صحنه بزن تا معنی بیاد",
                            fontSize = 12.sp,
                            color = Muted,
                        )
                    }
                }
            }
        }
        Spacer(Modifier.height(6.dp))
    }
}

/** Session end — trophy arch, coin count on the sheet, quiz dock. */
@Composable
private fun EndStage(
    learned: Int,
    total: Int,
    coins: Int,
    onBack: () -> Unit,
    onPrev: () -> Unit,
    onQuiz: () -> Unit,
) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        ArchPanel {
            Column(
                Modifier.fillMaxWidth().padding(top = 36.dp, bottom = 56.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                ClayIcon(R.drawable.clay_trophy, 80.dp)
                Spacer(Modifier.height(10.dp))
                Text(
                    "درس تموم شد!",
                    fontFamily = Lalezar,
                    fontSize = 28.sp,
                    color = OnGold,
                    textAlign = TextAlign.Center,
                )
            }
        }
        StageSheet(Modifier.padding(horizontal = 12.dp).overlapUp(38.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    ClayIcon(R.drawable.clay_book, 34.dp)
                    Text(
                        "${faNum(learned)} از ${faNum(total)}",
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Black,
                        color = Ink,
                    )
                    Text("واژه بلد بودی", fontSize = 11.sp, color = Muted)
                }
                Box(
                    Modifier
                        .width(1.dp)
                        .height(64.dp)
                        .background(Line, RoundedCornerShape(1.dp)),
                )
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    ClayIcon(R.drawable.clay_coin, 34.dp)
                    Text(
                        faNum(coins),
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Black,
                        color = Ink,
                    )
                    Text("سکهٔ این جلسه", fontSize = 11.sp, color = Muted)
                }
            }
            Spacer(Modifier.height(20.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                BigAction(
                    text = "بازگشت",
                    onClick = onBack,
                    icon = R.drawable.clay_arrow_back,
                    filled = false,
                    modifier = Modifier.weight(1f),
                )
                BigAction(
                    text = "آزمون سریع",
                    onClick = onQuiz,
                    icon = R.drawable.clay_quiz,
                    modifier = Modifier.weight(1f),
                )
            }
            Spacer(Modifier.height(12.dp))
            BigAction(
                text = "› برگرد به کارت قبلی",
                onClick = onPrev,
                filled = false,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        Spacer(Modifier.height(24.dp))
    }
}
