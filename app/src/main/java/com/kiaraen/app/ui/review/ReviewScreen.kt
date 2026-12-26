package com.kiaraen.app.ui.review

import android.util.Log
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import com.kiaraen.app.R
import com.kiaraen.app.core.TtsPlayer
import com.kiaraen.app.core.answerFeedback
import com.kiaraen.app.data.local.CoinKind
import com.kiaraen.app.data.sync.SyncWorker
import com.kiaraen.app.domain.ReviewMode
import com.kiaraen.app.domain.ReviewResult
import com.kiaraen.app.ui.common.LOCAL_USER_ID
import com.kiaraen.app.ui.common.awardGoalCoinsIfReached
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.kiara.ActionDock
import com.kiaraen.app.ui.kiara.BigAction
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.EmptyStage
import com.kiaraen.app.ui.kiara.KickerPill
import com.kiaraen.app.ui.kiara.LoadingStage
import com.kiaraen.app.ui.kiara.RailProgress
import com.kiaraen.app.ui.kiara.SunnyHeader
import com.kiaraen.app.ui.kiara.faNum
import com.kiaraen.app.ui.kiara.kiaraCard
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * مرور روزانه — from-scratch «میز مرور» (2026-12-26): the due card lies
 * tilted on a vivid yellow table with the rest of the deck peeking out
 * behind it, segment rail counts the session, and the two real actions
 * («مرور شد» correct → SRS grade, «فردا» again → due tomorrow) sit in a
 * floating dock.
 */
private const val TAG = "ReviewScreen"
private const val SESSION_SIZE = 12
/* Web economy (kiara-live.js onReview): +1 coin for a correct review,
   wrong answers pay no coin. */
private const val COINS_PER_CORRECT = 1

@Composable
fun ReviewScreen(onExit: () -> Unit) {
    val container = LocalAppContainer.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val contentDao = container.database.contentDao()
    val progressDao = container.database.progressDao()
    val progressRepo = container.progressRepository

    var ownerId by remember { mutableStateOf(LOCAL_USER_ID) }
    var loading by remember { mutableStateOf(true) }
    var cards by remember { mutableStateOf<List<com.kiaraen.app.data.local.WordEntity>>(emptyList()) }
    var index by remember { mutableIntStateOf(0) }
    var doneCount by remember { mutableIntStateOf(0) }
    var sessionCoins by remember { mutableIntStateOf(0) }
    var revealed by remember { mutableStateOf(false) }
    var lastAnswerAt by remember { mutableLongStateOf(0L) }
    val soundsOn by remember { container.appPrefs.soundsOn }.collectAsState(initial = true)
    val meaningAuto by remember { container.appPrefs.showMeaningFirst }.collectAsState(initial = true)
    val view = LocalView.current

    LaunchedEffect(Unit) {
        val uid = runCatching { container.authRepository.currentUserId() }.getOrNull() ?: LOCAL_USER_ID
        ownerId = uid
        cards = runCatching {
            val due = progressDao.dueQueue(uid, System.currentTimeMillis(), SESSION_SIZE)
            val ids = due.map { it.wordId }
            // wordsByIds is an IN query (unordered): restore due order,
            // most-overdue first, like LearnScreen's goal pool
            if (ids.isEmpty()) emptyList()
            else contentDao.wordsByIds(ids).sortedBy { ids.indexOf(it.id) }
        }.getOrElse {
            Log.e(TAG, "review queue failed", it)
            emptyList()
        }
        loading = false
    }

    // «نمایش خودکار معنی» (web ST.set.auto): reveal after 2.6s or on tap
    LaunchedEffect(index, meaningAuto, loading) {
        revealed = false
        if (!meaningAuto || loading || cards.isEmpty() || index >= cards.size) return@LaunchedEffect
        kotlinx.coroutines.delay(2600)
        revealed = true
    }

    fun answer(knew: Boolean, expectedIndex: Int) {
        /* Same guard as LearnScreen: a queued second tap carries the index
           it was composed for. The old 350ms debounce alone let a fast
           double-tap grade (and skip) the next, unseen card. */
        if (expectedIndex != index) return
        val card = cards.getOrNull(index) ?: return
        val nowMs = System.currentTimeMillis()
        if (nowMs - lastAnswerAt < 350) return
        lastAnswerAt = nowMs
        answerFeedback(view, knew, soundsOn)
        doneCount++
        val uid = ownerId
        container.writeScope.launch {
            runCatching {
                val firstEventToday = progressRepo.recordReview(
                    userId = uid, wordId = card.id,
                    result = if (knew) ReviewResult.CORRECT else ReviewResult.WRONG,
                    mode = ReviewMode.MANUAL,
                    quizRef = "review",
                )
                // coin only on the word's first event today: a spacing-
                // blocked card stays due, so re-entering review farmed
                // +1 per tap up to the 40/day cap on one card
                if (knew && firstEventToday) {
                    // actual paid coins (40/day cap inside), persisted;
                    // writeScope is IO — serialise the state += on Main
                    // (concurrent grades raced and lost session coins)
                    val paid = container.appPrefs.awardCoins(
                        CoinKind.REVIEW, COINS_PER_CORRECT,
                    )
                    kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main) {
                        sessionCoins += paid
                    }
                }
                awardGoalCoinsIfReached(container, progressDao, uid)
            }.onFailure { Log.e(TAG, "recordReview failed", it) }
        }
        if (index + 1 >= cards.size) {
            scope.launch { runCatching { SyncWorker.enqueueOneShot(context) } }
        }
        index++
    }

    Column(
        Modifier.fillMaxSize().stageBackground().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = "مرور روزانه",
                subtitle = "واژه‌هایی که منتظر تو بودن",
                kicker = "میز مرور",
                icon = R.drawable.clay_cards,
                onBack = onExit,
            )

            when {
                loading -> LoadingStage(R.drawable.clay_cards, "داریم کارت‌های امروز رو میاریم…")
                cards.isEmpty() -> {
                    Spacer(Modifier.height(18.dp))
                    EmptyStage(
                        icon = R.drawable.clay_calendar,
                        title = "چیزی برای مرور نمونده!",
                        subtitle = "همه واژه‌های امروز مرور شدند؛ بعداً دوباره سر بزن",
                        actionText = "بازگشت",
                        actionIcon = R.drawable.clay_arrow_back,
                        onAction = onExit,
                    )
                }
                index >= cards.size -> {
                    Spacer(Modifier.height(18.dp))
                    EmptyStage(
                        icon = R.drawable.clay_trophy,
                        title = "مرور تموم شد!",
                        subtitle = "${faNum(doneCount)} واژه مرور شد · سکهٔ جلسه ${faNum(sessionCoins)}",
                        actionText = "بازگشت",
                        actionIcon = R.drawable.clay_arrow_back,
                        onAction = onExit,
                    )
                }
                else -> {
                    val card = cards[index]
                    Spacer(Modifier.height(10.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        KickerPill("${faNum(doneCount)} از ${faNum(cards.size)} مرور شد")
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
                    RailProgress(done = doneCount, total = cards.size)

                    Spacer(Modifier.height(20.dp))
                    ReviewTable(
                        word = card.word,
                        pos = card.pos,
                        meaning = card.meaningFa.orEmpty(),
                        revealed = revealed,
                        onReveal = { revealed = true },
                        remaining = (cards.size - index - 1).coerceAtMost(2),
                        onSpeak = {
                            scope.launch {
                                val rate = runCatching { container.appPrefs.speechRate.first() }.getOrDefault("normal")
                                TtsPlayer.speakWord(context, card.word, rate)
                            }
                        },
                    )

                    Spacer(Modifier.height(24.dp))
                    ActionDock {
                        BigAction(
                            text = "فردا",
                            onClick = { answer(false, index) },
                            icon = R.drawable.clay_calendar,
                            filled = false,
                            modifier = Modifier.weight(1f),
                        )
                        BigAction(
                            text = "مرور شد",
                            onClick = { answer(true, index) },
                            icon = R.drawable.clay_check,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Spacer(Modifier.height(30.dp))
                }
            }
        }
    }
}


/**
 * The review table: a vivid yellow surface, the deck peeking behind,
 * today's card tilted on top with word, meaning and the speaker.
 */
@Composable
private fun ReviewTable(
    word: String,
    pos: String?,
    meaning: String,
    revealed: Boolean,
    onReveal: () -> Unit,
    remaining: Int,
    onSpeak: () -> Unit,
) {
    Box(
        Modifier
            .fillMaxWidth()
            .background(
                Gold,
                RoundedCornerShape(topStart = 36.dp, topEnd = 36.dp, bottomStart = 90.dp, bottomEnd = 90.dp),
            )
            .padding(horizontal = 22.dp, vertical = 26.dp),
        contentAlignment = Alignment.TopCenter,
    ) {
        Box(Modifier.fillMaxWidth().height(288.dp), contentAlignment = Alignment.TopCenter) {
            for (i in remaining downTo 1) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = (10 + i * 8).dp)
                        .height(256.dp)
                        .offset(y = (i * 13).dp)
                        .graphicsLayer {
                            rotationZ = if (i % 2 == 0) -2.4f * i else 2.4f * i
                            alpha = 0.82f
                        }
                        .zIndex(-i.toFloat())
                        .kiaraCard(28.dp, GoldLight),
                )
            }
            Column(
                Modifier
                    .fillMaxWidth()
                    .height(264.dp)
                    .graphicsLayer { rotationZ = -1.2f }
                    .zIndex(1f)
                    .kiaraCard(28.dp, Cream)
                    .padding(22.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    KickerPill("کارت امروز")
                    Spacer(Modifier.weight(1f))
                    if (!pos.isNullOrBlank()) {
                        Text(pos, fontSize = 12.sp, color = Muted, fontWeight = FontWeight.SemiBold)
                    }
                }
                Spacer(Modifier.weight(1f))
                Text(
                    word,
                    fontSize = 34.sp,
                    lineHeight = 42.sp,
                    fontWeight = FontWeight.Black,
                    color = Ink,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                )
                Spacer(Modifier.height(10.dp))
                Box(
                    Modifier
                        .background(GoldLight, CircleShape)
                        .clickable(role = Role.Button) { onReveal() }
                        .padding(horizontal = 16.dp, vertical = 7.dp),
                ) {
                    Text(
                        if (revealed) meaning.ifBlank { "معنی ثبت نشده" } else "معنی رو نشون بده",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = OnGold,
                        textAlign = TextAlign.Center,
                        maxLines = 2,
                    )
                }
                Spacer(Modifier.height(18.dp))
                Box(
                    Modifier
                        .size(52.dp)
                        .background(Gold, CircleShape)
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            role = Role.Button,
                        ) { onSpeak() },
                    contentAlignment = Alignment.Center,
                ) {
                    ClayIcon(R.drawable.clay_speaker, 36.dp, desc = "تلفظ")
                }
                Spacer(Modifier.weight(1f))
            }
        }
    }
}
