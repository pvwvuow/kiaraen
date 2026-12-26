package com.kiaraen.app.ui.quiz

import android.util.Log
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.core.answerFeedback
import com.kiaraen.app.data.local.CoinKind
import com.kiaraen.app.data.local.ContentDao
import com.kiaraen.app.data.local.WordEntity
import com.kiaraen.app.data.sync.SyncWorker
import com.kiaraen.app.domain.ReviewMode
import com.kiaraen.app.domain.ReviewResult
import com.kiaraen.app.domain.lessonIdOfQuizRef
import com.kiaraen.app.domain.lessonTestPassed
import com.kiaraen.app.domain.mistakesTestPassed
import com.kiaraen.app.ui.common.LOCAL_USER_ID
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.kiara.ArchPanel
import com.kiaraen.app.ui.kiara.BigAction
import com.kiaraen.app.ui.kiara.ClayBack
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.EmptyStage
import com.kiaraen.app.ui.kiara.KickerPill
import com.kiaraen.app.ui.kiara.LoadingStage
import com.kiaraen.app.ui.kiara.RailProgress
import com.kiaraen.app.ui.kiara.StageSheet
import com.kiaraen.app.ui.kiara.faNum
import com.kiaraen.app.ui.kiara.overlapUp
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Danger
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldDark
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Lalezar
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold
import kotlin.random.Random
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * آزمون — from-scratch «میدان آزمون» (2026-12-26): the question stands on
 * a vivid billboard arch, answers are stepping stones staggered down the
 * page, hearts/coins ride in a HUD ribbon, the result is a podium.
 * quizRef formats:
 *   "review"                → due SRS cards (fallback: random drill)
 *   "mistakes"              → مرور اشتباهات (the one-place mistakes list)
 *   "level:A1"              → default quiz of a level
 *   "collection:<id>"       → collection drill
 *   "lesson:b1u01"          → canonical unit test (10Q, pass 7+, ✅⭐/❌)
 * Questions are generated ON DEVICE from the cached pack → zero server cost.
 *
 * «یادگرفته» gate: a quiz only pays out when finished TO THE END — correct
 * answers are promoted to learned (completeQuiz) and cleared from mistakes;
 * wrong answers join the one-place mistakes list. Hearts running out =
 * abandoned → nothing is added to learned.
 * Nothing in here may crash the app: generation and every write are guarded.
 */
data class Question(val wordId: Long, val prompt: String, val options: List<String>, val answer: String)

const val REVIEW_QUIZ = "review"
const val MISTAKES_QUIZ = "mistakes"
private const val TAG = "QuizScreen"
private const val QUIZ_SIZE = 10
private const val RANDOM_POOL = 60
/* Web economy (prototype qcoin + kiara-live.js quizCoinAward): +12 coins
   per correct answer, capped at 120/day, and an abandoned quiz (hearts
   out) pays nothing. The HUD shows the running session total. */
private const val COINS_PER_CORRECT = 12

/** Persian quiz title for a ref (نوار بالای صفحه آزمون). */
suspend fun quizTitle(ref: String, dao: ContentDao): String = when {
    ref == REVIEW_QUIZ -> "آزمون سریع"
    ref == MISTAKES_QUIZ -> "آزمون اشتباهات"
    lessonIdOfQuizRef(ref) != null -> "آزمون درس"
    ref.startsWith("level:") -> "آزمون سطح ${ref.removePrefix("level:").substringBefore(":")}"
    ref.startsWith("collection:") ->
        ref.removePrefix("collection:").toLongOrNull()
            ?.let { id -> runCatching { dao.collections().first() }.getOrNull()?.firstOrNull { it.id == id }?.title }
            ?.let { "آزمون $it" }
            ?: "آزمون مجموعه"
    else -> "آزمون"
}

@Composable
fun QuizScreen(quizRef: String, onExit: () -> Unit) {
    val container = LocalAppContainer.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val contentDao = container.database.contentDao()
    val progressDao = container.database.progressDao()
    val progressRepo = container.progressRepository

    var ownerId by remember { mutableStateOf(LOCAL_USER_ID) }
    var loading by remember { mutableStateOf(true) }
    var title by remember { mutableStateOf("آزمون") }
    var questions by remember { mutableStateOf<List<Question>>(emptyList()) }
    var index by remember { mutableIntStateOf(0) }
    var score by remember { mutableIntStateOf(0) }
    var lives by remember { mutableIntStateOf(3) }
    var picked by remember { mutableStateOf<String?>(null) }   // locked-in option
    var finished by remember { mutableStateOf(false) }
    // finish() write in flight: Retry must wait for it, or the reload reads
    // mistakes the finished test is about to forgive and re-asks them
    var settling by remember { mutableStateOf(false) }
    // completion bookkeeping: (wordId, correct) per answered question —
    // completed == the user answered EVERY question (hearts never ran out)
    var results by remember { mutableStateOf(listOf<Pair<Long, Boolean>>()) }
    var completed by remember { mutableStateOf(false) }
    var promotedCount by remember { mutableIntStateOf(0) }
    var paidCoins by remember { mutableIntStateOf(0) }
    var tickText by remember { mutableStateOf<String?>(null) }
    var lessonWasPassed by remember { mutableStateOf(false) }
    var unitWordIds by remember { mutableStateOf<List<Long>>(emptyList()) }
    var startedAt by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val soundsOn by remember { container.appPrefs.soundsOn }.collectAsState(initial = true)
    val view = LocalView.current

    // one loader for the first run AND retries: mistakes/review keep their
    // source filter (retry used to drop it and leak random words in)
    suspend fun loadQuestions(uid: String) {
        questions = runCatching {
            when {
                quizRef == MISTAKES_QUIZ ->
                    buildQuiz(quizRef, contentDao, progressDao.mistakeWordIds(uid, QUIZ_SIZE))
                quizRef == REVIEW_QUIZ ->
                    buildQuiz(
                        quizRef, contentDao,
                        progressDao.dueQueue(uid, System.currentTimeMillis(), QUIZ_SIZE).map { it.wordId },
                    )
                else -> buildQuiz(quizRef, contentDao)
            }
        }.getOrElse {
            Log.e(TAG, "quiz generation failed for $quizRef", it)
            emptyList()
        }
    }

    LaunchedEffect(quizRef) {
        // resolve the owner FIRST so answers are never recorded under a stale id
        val uid = runCatching { container.authRepository.currentUserId() }.getOrNull()
            ?: LOCAL_USER_ID
        ownerId = uid
        lessonIdOfQuizRef(quizRef)?.let { lid ->
            lessonWasPassed = runCatching { progressDao.lessonPassed(uid, lid) }.getOrDefault(false)
            unitWordIds = runCatching {
                contentDao.categoryByKey(lid)?.let { cat ->
                    contentDao.wordsOfCategoryOrdered(cat.id).map { it.id }
                }.orEmpty()
            }.getOrDefault(emptyList())
        }
        title = runCatching { quizTitle(quizRef, contentDao) }.getOrDefault("آزمون")
        loadQuestions(uid)
        loading = false
    }

    fun finish() {
        if (finished) return
        finished = true
        settling = true
        // snapshot EVERYTHING the async write reads: Retry resets
        // score/results/questions immediately, and the write used to
        // record the fresh attempt's zeros over the finished one
        val wasCompleted = completed
        val snapScore = score
        val snapTotal = questions.size
        val snapResults = results
        val snapUnitIds = unitWordIds
        val snapWasPassed = lessonWasPassed
        val snapStartedAt = startedAt
        val correctIds = snapResults.filter { it.second }.map { it.first }
        val uid = ownerId
        container.writeScope.launch {
            runCatching {
                progressRepo.recordQuizAttempt(
                    userId = uid, quizRef = quizRef, score = snapScore,
                    total = if (wasCompleted) snapTotal else maxOf(snapResults.size, 1),
                    durationMs = System.currentTimeMillis() - snapStartedAt,
                )
            }.onFailure { Log.e(TAG, "recordQuizAttempt failed", it) }
            if (wasCompleted) {
                /* Economy pays on completion only (web onQuizDone):
                   XP +5/correct capped 50/day, coins +12/correct capped
                   120/day — actual paid amounts, persisted. */
                runCatching {
                    progressRepo.awardQuizXp(uid, snapScore, quizRef, correctIds)
                }.onFailure { Log.e(TAG, "awardQuizXp failed", it) }
                val paid = runCatching {
                    container.appPrefs.awardCoins(CoinKind.QUIZ, snapScore * COINS_PER_CORRECT)
                }.getOrDefault(0)
                if (startedAt == snapStartedAt) paidCoins = paid
                val lid = lessonIdOfQuizRef(quizRef)
                runCatching {
                    when {
                        lid != null -> progressRepo.completeLessonQuiz(
                            uid, snapUnitIds, correctIds, snapScore, snapTotal, snapWasPassed,
                        )
                        quizRef == MISTAKES_QUIZ -> progressRepo.completeMistakesQuiz(
                            uid, snapResults.map { it.first }, snapScore, snapTotal,
                        )
                        correctIds.isNotEmpty() -> progressRepo.completeQuiz(uid, correctIds)
                        else -> 0
                    }
                }.onSuccess { if (startedAt == snapStartedAt) promotedCount = it }
                    .onFailure { Log.e(TAG, "completeQuiz failed", it) }
                if (lid != null && lessonTestPassed(snapScore, snapTotal)) lessonWasPassed = true
                val tick = when {
                    lid != null && lessonTestPassed(snapScore, snapTotal) -> {
                        val blocked = snapUnitIds.takeIf { it.isNotEmpty() }
                            ?.let { runCatching { progressDao.mistakeCountIn(uid, it) }.getOrDefault(0) } ?: 0
                        if (blocked > 0) "🎉 آزمون درس قبول شدی؛ تیک ❌ با آزمون اشتباهات برمی‌گرده"
                        else "🎉✅⭐ آزمون درس قبول شدی"
                    }
                    lid != null -> "❌ آزمون درس قبول نشدی؛ قبولی از ${faNum(7)} از ${faNum(10)}"
                    quizRef == MISTAKES_QUIZ && mistakesTestPassed(snapScore, snapTotal) ->
                        "🎉✅⭐ آزمون اشتباهات قبول شدی"
                    quizRef == MISTAKES_QUIZ -> "❌ آزمون اشتباهات قبول نشدی؛ تیک ❌ موند"
                    else -> null
                }
                if (startedAt == snapStartedAt) tickText = tick
            }
            runCatching { SyncWorker.enqueueOneShot(context) }
            kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main) {
                settling = false
            }
        }
    }

    Column(
        Modifier.fillMaxSize().stageBackground().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            when {
                loading -> {
                    Spacer(Modifier.height(30.dp))
                    LoadingStage(R.drawable.clay_quiz, "داریم آماده می‌کنیم…")
                }
                questions.isEmpty() -> {
                    Spacer(Modifier.height(24.dp))
                    EmptyStage(
                        icon = R.drawable.clay_quiz,
                        title = if (quizRef == MISTAKES_QUIZ) "اشتباهی برای مرور نیست!" else "سوالی موجود نیست",
                        subtitle = if (quizRef == MISTAKES_QUIZ) {
                            "همهٔ اشتباهاتت رو درست جواب دادی — عالی بود"
                        } else {
                            "کمی بعد دوباره تلاش کن — بانک واژه‌ها آماده می‌شود"
                        },
                        actionText = "بازگشت",
                        actionIcon = R.drawable.clay_arrow_back,
                        onAction = onExit,
                    )
                }
                finished || index >= questions.size -> {
                    Spacer(Modifier.height(24.dp))
                    ResultPodium(
                        title = title,
                        score = score,
                        total = questions.size,
                        coins = paidCoins,
                        promoted = promotedCount,
                        completed = completed,
                        mistakes = results.count { !it.second },
                        tickText = tickText,
                        settling = settling,
                        onExit = onExit,
                        onRetry = {
                            index = 0; score = 0; lives = 3; picked = null
                            results = emptyList(); completed = false; promotedCount = 0; tickText = null
                            paidCoins = 0
                            finished = false
                            startedAt = System.currentTimeMillis()
                            // loading first: the old questions must not flash
                            // back as answerable while the new set loads
                            loading = true
                            scope.launch {
                                loadQuestions(ownerId)
                                loading = false
                            }
                        },
                    )
                }
                else -> {
                    val q = questions[index]
                    // HUD ribbon: hearts · title · coins · exit
                    Spacer(Modifier.height(16.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Row(
                            Modifier
                                .background(Cream, CircleShape)
                                .border(1.dp, Line, CircleShape)
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            repeat(3) { i ->
                                Image(
                                    painterResource(R.drawable.clay_heart),
                                    contentDescription = null,
                                    modifier = Modifier
                                        .size(24.dp)
                                        .alpha(if (i < lives) 1f else 0.22f),
                                )
                            }
                        }
                        Spacer(Modifier.weight(1f))
                        Row(
                            Modifier
                                .background(GoldLight, CircleShape)
                                .padding(horizontal = 13.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            ClayIcon(R.drawable.clay_coin, 26.dp)
                            Spacer(Modifier.width(6.dp))
                            Text(
                                faNum(score * COINS_PER_CORRECT),
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Black,
                                color = Ink,
                            )
                        }
                        Spacer(Modifier.width(10.dp))
                        ClayBack(onExit, size = 44.dp)
                    }

                    Spacer(Modifier.height(16.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        KickerPill(title)
                        Spacer(Modifier.weight(1f))
                        Text(
                            "سوال ${faNum(index + 1)} از ${faNum(questions.size)}",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = Muted,
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    RailProgress(done = index, total = questions.size)

                    // question billboard
                    Spacer(Modifier.height(18.dp))
                    ArchPanel {
                        Column(
                            Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 30.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            ClayIcon(R.drawable.clay_help, 42.dp)
                            Spacer(Modifier.height(12.dp))
                            Text(
                                "معنی این واژه چیه؟",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = OnGold.copy(alpha = 0.72f),
                            )
                            Spacer(Modifier.height(6.dp))
                            Text(
                                q.prompt,
                                fontSize = 32.sp,
                                lineHeight = 40.sp,
                                fontWeight = FontWeight.Black,
                                color = Color.White,
                                textAlign = TextAlign.Center,
                                maxLines = 2,
                            )
                        }
                    }

                    // stepping-stone answers, staggered like a path
                    Spacer(Modifier.height(20.dp))
                    q.options.forEachIndexed { i, option ->
                        val state = when {
                            picked == null -> OptionState.IDLE
                            option == q.answer -> OptionState.RIGHT
                            option == picked -> OptionState.WRONG
                            else -> OptionState.DIM
                        }
                        OptionStone(
                            text = option,
                            number = i + 1,
                            state = state,
                            enabled = picked == null,
                            modifier = Modifier.padding(
                                start = if (i % 2 == 0) 0.dp else 26.dp,
                                end = if (i % 2 == 0) 26.dp else 0.dp,
                            ),
                        ) {
                            picked = option
                            val correct = option == q.answer
                            answerFeedback(view, correct, soundsOn)
                            if (correct) score++ else lives--
                            results = results + (q.wordId to correct)
                            val uid = ownerId
                            // writeScope, not the composition scope: exiting
                            // right after answering cancelled the write (and
                            // the advance/finish below), losing the answer
                            // and any completion/promotion it earned
                            val answerWrite = container.writeScope.launch {
                                runCatching {
                                    progressRepo.recordReview(
                                        userId = uid, wordId = q.wordId,
                                        result = if (correct) ReviewResult.CORRECT else ReviewResult.WRONG,
                                        mode = ReviewMode.QUIZ, quizRef = quizRef,
                                        // XP pays at completion (awardQuizXp);
                                        // per-answer pay let abandoned quizzes farm it
                                        payXp = false,
                                    )
                                }.onFailure { Log.e(TAG, "recordReview failed", it) }
                            }
                            container.writeScope.launch {
                                delay(850)
                                // The completion gate must not run before this
                                // answer's write lands: a lesson/mistakes pass
                                // forgiving mistakes first, then the wrong
                                // answer recording its mistake, re-blocked the
                                // tick the pass had just restored. Launch order
                                // alone does not order two writeScope coroutines.
                                answerWrite.join()
                                kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main) {
                                    val isTest = lessonIdOfQuizRef(quizRef) != null ||
                                        quizRef == MISTAKES_QUIZ
                                    if (!isTest && lives <= 0 && !correct) {
                                        completed = false   // hearts ran out → abandoned
                                        finish()
                                    } else {
                                        if (index + 1 >= questions.size) {
                                            completed = true   // answered everything → the gate opens
                                            finish()
                                        } else index++
                                        picked = null
                                    }
                                }
                            }
                        }
                        Spacer(Modifier.height(12.dp))
                    }
                    Spacer(Modifier.height(18.dp))
                }
            }
        }
    }
}


private enum class OptionState { IDLE, RIGHT, WRONG, DIM }

/** One stepping stone: numbered clay disc, answer text, verdict mark. */
@Composable
private fun OptionStone(
    text: String,
    number: Int,
    state: OptionState,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val border = when (state) {
        OptionState.RIGHT -> Gold
        OptionState.WRONG -> Danger
        else -> Line
    }
    val fill = when (state) {
        OptionState.RIGHT -> GoldLight
        OptionState.WRONG -> Danger.copy(alpha = 0.10f)
        else -> Cream
    }
    val alpha by animateFloatAsState(
        if (state == OptionState.DIM) 0.45f else 1f,
        tween(220), label = "dim",
    )
    Row(
        modifier
            .fillMaxWidth()
            .alpha(alpha)
            .background(fill, RoundedCornerShape(24.dp))
            .border(
                if (state == OptionState.IDLE || state == OptionState.DIM) 1.dp else 2.5.dp,
                border,
                RoundedCornerShape(24.dp),
            )
            .clickable(enabled = enabled, role = Role.Button) { onClick() }
            .padding(horizontal = 14.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier
                .size(40.dp)
                .background(if (state == OptionState.RIGHT) Gold else GoldLight, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                faNum(number),
                fontSize = 16.sp,
                fontWeight = FontWeight.Black,
                color = if (state == OptionState.RIGHT) OnGold else GoldDark,
            )
        }
        Spacer(Modifier.width(13.dp))
        Text(
            text,
            fontSize = 16.sp,
            fontWeight = FontWeight.Bold,
            color = Ink,
            modifier = Modifier.weight(1f),
            maxLines = 2,
        )
        when (state) {
            OptionState.RIGHT -> ClayIcon(R.drawable.clay_check, 34.dp)
            OptionState.WRONG -> ClayIcon(R.drawable.clay_cross, 34.dp)
            else -> ClayIcon(R.drawable.clay_arrow_back, 22.dp)
        }
    }
}

/** Result podium: trophy arch, score steps on the sheet, retry dock. */
@Composable
private fun ResultPodium(
    title: String,
    score: Int,
    total: Int,
    coins: Int,
    promoted: Int,
    completed: Boolean,
    mistakes: Int,
    tickText: String? = null,
    settling: Boolean = false,
    onExit: () -> Unit,
    onRetry: () -> Unit,
) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        ArchPanel {
            Column(
                Modifier.fillMaxWidth().padding(top = 34.dp, bottom = 58.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                ClayIcon(
                    if (completed) R.drawable.clay_trophy else R.drawable.clay_heart,
                    112.dp,
                )
                Spacer(Modifier.height(10.dp))
                Text(
                    if (completed) "آزمون تموم شد!" else "جون‌هات تموم شد!",
                    fontFamily = Lalezar,
                    fontSize = 28.sp,
                    color = OnGold,
                    textAlign = TextAlign.Center,
                )
                Text(
                    title,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = OnGold.copy(alpha = 0.72f),
                )
            }
        }
        StageSheet(Modifier.padding(horizontal = 12.dp).overlapUp(40.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                PodiumStat(R.drawable.clay_check, "${faNum(score)} از ${faNum(total)}", "پاسخ درست")
                PodiumStat(R.drawable.clay_coin, faNum(coins), "سکهٔ آزمون")
                PodiumStat(R.drawable.clay_cross, faNum(mistakes), "اشتباه")
            }
            if (completed && promoted > 0) {
                Spacer(Modifier.height(16.dp))
                Row(
                    Modifier
                        .fillMaxWidth()
                        .background(GoldLight, RoundedCornerShape(18.dp))
                        .padding(horizontal = 14.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    ClayIcon(R.drawable.clay_graduation, 32.dp)
                    Spacer(Modifier.width(8.dp))
                    Text(
                        "${faNum(promoted)} واژه به یادگرفته‌ها اضافه شد",
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = GoldDark,
                    )
                }
            }
            if (!completed) {
                Spacer(Modifier.height(14.dp))
                Text(
                    "آزمون کامل نشد؛ واژه‌ای به یادگرفته‌ها اضافه نشد",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = Danger,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (tickText != null) {
                Spacer(Modifier.height(14.dp))
                Text(
                    tickText,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = Ink,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (mistakes > 0) {
                Spacer(Modifier.height(10.dp))
                Text(
                    "${faNum(mistakes)} اشتباه به «مرور اشتباهات» رفت",
                    fontSize = 12.5.sp,
                    color = Muted,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Spacer(Modifier.height(20.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                BigAction(
                    text = "بازگشت",
                    onClick = onExit,
                    icon = R.drawable.clay_arrow_back,
                    filled = false,
                    modifier = Modifier.weight(1f),
                )
                BigAction(
                    text = "دوباره",
                    onClick = onRetry,
                    enabled = !settling,
                    icon = R.drawable.clay_refresh,
                    modifier = Modifier.weight(1f),
                )
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun PodiumStat(icon: Int, value: String, label: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        ClayIcon(icon, 36.dp)
        Spacer(Modifier.height(5.dp))
        Text(value, fontSize = 17.sp, fontWeight = FontWeight.Black, color = Ink)
        Text(label, fontSize = 11.sp, color = Muted)
    }
}

/* ── quiz generation (pure, testable) ──────────────────────────────────────── */

suspend fun buildQuiz(
    quizRef: String,
    dao: ContentDao,
    dueWordIds: List<Long> = emptyList(),
    rnd: Random = Random.Default,
): List<Question> {
    val targets: List<WordEntity>
    val pool: List<WordEntity>
    when {
        lessonIdOfQuizRef(quizRef) != null -> {
            val cat = dao.categoryByKey(lessonIdOfQuizRef(quizRef)!!) ?: return emptyList()
            pool = dao.wordsOfCategoryOrdered(cat.id)
            targets = pool
        }
        quizRef.startsWith("level:") -> {
            pool = dao.wordsOfLevelOnce(quizRef.removePrefix("level:").substringBefore(":"))
            targets = pool
        }
        quizRef.startsWith("category:") -> {
            // learn-by-category ends with «آزمون» on the same ref — without
            // this branch it dead-ended at «سوالی موجود نیست»
            val id = quizRef.removePrefix("category:").toLongOrNull() ?: return emptyList()
            pool = dao.wordsOfCategoryOnce(id)
            targets = pool
        }
        quizRef.startsWith("collection:") -> {
            val id = quizRef.removePrefix("collection:").toLongOrNull() ?: return emptyList()
            pool = dao.wordsOfCollectionOnce(id)
            targets = pool
        }
        quizRef == MISTAKES_QUIZ -> {
            // مرور اشتباهات — ONLY mistake words are asked; random words may
            // serve as distractors but never as targets.
            val mistakeWords = if (dueWordIds.isEmpty()) emptyList() else dao.wordsByIds(dueWordIds.take(500))
            targets = mistakeWords
            pool = (mistakeWords + dao.randomWords(RANDOM_POOL)).distinctBy { it.id }
        }
        quizRef == REVIEW_QUIZ -> {
            val due = if (dueWordIds.isEmpty()) emptyList() else dao.wordsByIds(dueWordIds.take(500))
            val random = dao.randomWords(RANDOM_POOL)
            targets = due.ifEmpty { random }
            pool = (due + random).distinctBy { it.id }
        }
        else -> return emptyList()
    }
    if (pool.size < 4) return emptyList()
    return buildQuestions(targets, pool, rnd)
}

/**
 * Pure question assembly. Targets are de-duplicated by lemma: the pack
 * holds noun+verb rows for one word with different meanings, and asking
 * both (prompt shows no part of speech) made one of them unanswerable.
 * The same lemma's other meaning is also barred from the distractors.
 */
internal fun buildQuestions(
    targets: List<WordEntity>,
    pool: List<WordEntity>,
    rnd: Random = Random.Default,
): List<Question> =
    // No take(QUIZ_SIZE) before validity filtering: a blank-meaning or
    // distractor-starved target inside the first 10 used to shrink a
    // lesson test to 9 questions, which can never pass (total must be 10)
    // even though the unit had more valid words to ask.
    targets.shuffled(rnd)
        .distinctBy { it.word.trim().lowercase() }
        .asSequence()
        .mapNotNull { target ->
            val answer = target.meaningFa?.takeIf { it.isNotBlank() } ?: return@mapNotNull null
            val lemma = target.word.trim().lowercase()
            val distractors = pool.asSequence()
                .filter { it.id != target.id && it.word.trim().lowercase() != lemma }
                .mapNotNull { it.meaningFa?.takeIf { m -> m.isNotBlank() && m != answer } }
                .distinct()
                .toList()
                .shuffled(rnd)
                .take(3)
            if (distractors.size < 3) return@mapNotNull null
            Question(
                wordId = target.id,
                prompt = target.word,
                options = (distractors + answer).shuffled(rnd),
                answer = answer,
            )
        }
        .take(QUIZ_SIZE)
        .toList()
