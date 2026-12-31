package com.kiaraen.app.ui.words

import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.core.TtsPlayer
import com.kiaraen.app.data.local.WordBookmarkEntity
import com.kiaraen.app.data.local.WordEntity
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.common.rememberUserId
import com.kiaraen.app.ui.kiara.ActionDock
import com.kiaraen.app.ui.kiara.ArchPanel
import com.kiaraen.app.ui.kiara.BigAction
import com.kiaraen.app.ui.kiara.ClayBack
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.KickerPill
import com.kiaraen.app.ui.kiara.StageSheet
import com.kiaraen.app.ui.kiara.TubeProgress
import com.kiaraen.app.ui.kiara.faNum
import com.kiaraen.app.ui.kiara.overlapUp
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.CardShadow
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Lalezar
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * صفحه موضوع — from-scratch «پوستر موضوع» (2026-12-26): the collection
 * cover stands on a vivid arch poster with progress, the three study
 * modes are tiles on the overlapping sheet, words run down a timeline
 * grouped by level, and the quiz CTA rides in a sticky dock.
 * JOIN query keeps big collections safe on Android 8-10 (999-var limit).
 */
@Composable
fun CollectionDetailScreen(
    collectionId: Long,
    onBack: () -> Unit,
    onOpenQuiz: (String) -> Unit,
    onOpenLearn: (String, String) -> Unit = { _, _ -> },
) {
    val container = LocalAppContainer.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val contentDao = container.database.contentDao()
    val progressDao = container.database.progressDao()
    val uid = rememberUserId()

    BackHandler { onBack() }

    val all by remember { contentDao.collections() }.collectAsState(initial = emptyList())
    val col = all.firstOrNull { it.id == collectionId }
    val coverIdx = all.indexOfFirst { it.id == collectionId }

    var words by remember(collectionId) { mutableStateOf<List<WordEntity>>(emptyList()) }
    var bookmarks by remember(uid) { mutableStateOf(setOf<Long>()) }
    LaunchedEffect(collectionId) {
        words = runCatching { contentDao.wordsOfCollectionOnce(collectionId) }
            .getOrDefault(emptyList())
    }
    LaunchedEffect(uid) {
        bookmarks = runCatching { progressDao.bookmarkIds(uid).first() }.getOrDefault(emptyList()).toSet()
    }

    val learnedFlow = remember(collectionId, uid) { contentDao.learnedInCollection(collectionId, uid) }
    val learned by learnedFlow.collectAsState(initial = 0)
    val dueFlow = remember(collectionId, uid) { progressDao.dueInCollection(collectionId, uid, System.currentTimeMillis()) }
    val dueNow by dueFlow.collectAsState(initial = 0)

    val total = words.size.coerceAtLeast(1)
    val progress = (learned.toFloat() / total).coerceIn(0f, 1f)

    Column(
        Modifier.fillMaxSize().stageBackground(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
            LazyColumn(
                Modifier.fillMaxSize().stageColumn().padding(horizontal = 20.dp),
            ) {
                item {
                    Spacer(Modifier.height(16.dp))
                    // poster arch: back, cover, title, progress
                    ArchPanel {
                        Column(
                            Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 18.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                KickerPill("${faNum(words.size)} واژه در این موضوع", onGold = true)
                                Spacer(Modifier.weight(1f))
                                ClayBack(onBack, size = 44.dp)
                            }
                            Spacer(Modifier.height(14.dp))
                            Image(
                                painterResource(topicCoverRes(coverIdx)),
                                contentDescription = null,
                                modifier = Modifier.size(104.dp),
                                contentScale = ContentScale.Fit,
                            )
                            Spacer(Modifier.height(10.dp))
                            Text(
                                col?.title ?: "...",
                                fontFamily = Lalezar,
                                fontSize = 26.sp,
                                lineHeight = 38.sp,
                                color = OnGold,
                                textAlign = TextAlign.Center,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                "${faNum(words.size)} واژه برای ${purposeOf(col?.title.orEmpty())}",
                                fontSize = 13.sp,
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
                                    "${faNum(learned)} از ${faNum(words.size)} یاد گرفته شده",
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = OnGold,
                                )
                                Text(
                                    "${faNum(dueNow)} واژه منتظر مرور",
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = OnGold.copy(alpha = 0.72f),
                                )
                            }
                            Spacer(Modifier.height(34.dp))
                        }
                    }

                    // study modes on the overlapping sheet
                    StageSheet(Modifier.padding(horizontal = 10.dp).overlapUp(30.dp)) {
                        Text(
                            "چطور تمرین کنیم؟",
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Black,
                            color = Ink,
                        )
                        Spacer(Modifier.height(13.dp))
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            ModeTile(
                                label = "بلندخوانی",
                                icon = R.drawable.clay_headphones,
                                modifier = Modifier.weight(1f),
                            ) { onOpenLearn("collection:$collectionId", "listen") }
                            ModeTile(
                                label = "تلفظ تکی",
                                icon = R.drawable.clay_speaker,
                                modifier = Modifier.weight(1f),
                            ) { onOpenLearn("collection:$collectionId", "pronounce") }
                            ModeTile(
                                label = "فلش‌کارت",
                                icon = R.drawable.clay_cards,
                                modifier = Modifier.weight(1f),
                            ) { onOpenLearn("collection:$collectionId", "flash") }
                        }
                    }
                    Spacer(Modifier.height(2.dp))
                }

                val byLevel = words.groupBy { it.levelId }
                byLevel.entries.sortedBy { it.key }.forEach { (lv, ws) ->
                    item(key = "h_$lv") {
                        Row(
                            Modifier.padding(top = 20.dp, bottom = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                Modifier
                                    .background(Gold, CircleShape)
                                    .padding(horizontal = 14.dp, vertical = 6.dp),
                            ) {
                                Text(
                                    "سطح $lv",
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Black,
                                    color = OnGold,
                                )
                            }
                            Spacer(Modifier.width(10.dp))
                            Box(Modifier.weight(1f).height(1.5.dp).background(Line, CircleShape))
                            Spacer(Modifier.width(10.dp))
                            Text("${faNum(ws.size)} واژه", fontSize = 12.sp, color = Muted)
                        }
                    }
                    itemsIndexed(ws, key = { _, w -> w.id }) { idx, w ->
                        WordTicket(
                            number = idx + 1,
                            word = w.word,
                            meaning = w.meaningFa.orEmpty(),
                            pos = w.pos,
                            bookmarked = w.id in bookmarks,
                            onBookmark = {
                                val owner = uid
                                // flip synchronously (rapid double-tap race,
                                // same as LearnScreen); roll back on failure
                                val added = w.id !in bookmarks
                                bookmarks = if (added) bookmarks + w.id else bookmarks - w.id
                                container.writeScope.launch {
                                    runCatching {
                                        if (added) {
                                            progressDao.addBookmark(
                                                WordBookmarkEntity(
                                                    userId = owner, wordId = w.id, createdAt = System.currentTimeMillis(),
                                                ),
                                            )
                                        } else {
                                            progressDao.removeBookmark(owner, w.id)
                                        }
                                    }.onFailure {
                                        bookmarks = if (added) bookmarks - w.id else bookmarks + w.id
                                    }
                                }
                            },
                            onSpeak = {
                                scope.launch {
                                    val rate = runCatching { container.appPrefs.speechRate.first() }.getOrDefault("normal")
                                    TtsPlayer.speakWord(context, w.word, rate)
                                }
                            },
                        )
                    }
                }

                item { Spacer(Modifier.height(22.dp)) }
            }
        }

        // sticky quiz dock
        Box(
            Modifier.fillMaxWidth(),
            contentAlignment = Alignment.Center,
        ) {
            ActionDock(Modifier.stageColumn().padding(horizontal = 20.dp, vertical = 12.dp)) {
                BigAction(
                    text = "آزمون این مجموعه",
                    onClick = { onOpenQuiz("collection:$collectionId") },
                    icon = R.drawable.clay_quiz,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}


/** Study-mode tile on the sheet. */
@Composable
private fun ModeTile(label: String, icon: Int, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Column(
        modifier
            .clip(RoundedCornerShape(22.dp))
            .background(GoldLight, RoundedCornerShape(22.dp))
            .clickable(role = Role.Button) { onClick() }
            .padding(vertical = 14.dp, horizontal = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        ClayIcon(icon, 40.dp)
        Spacer(Modifier.height(8.dp))
        Text(
            label,
            fontSize = 13.sp,
            fontWeight = FontWeight.Black,
            color = Ink,
            textAlign = TextAlign.Center,
            maxLines = 1,
        )
    }
}

/** Word ticket on the timeline: number bubble, word, meaning, actions. */
@Composable
private fun WordTicket(
    number: Int,
    word: String,
    meaning: String,
    pos: String?,
    bookmarked: Boolean,
    onBookmark: () -> Unit,
    onSpeak: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(vertical = 5.dp)
            .shadow(6.dp, RoundedCornerShape(24.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .clip(RoundedCornerShape(24.dp))
            .background(Cream, RoundedCornerShape(24.dp))
            .border(1.dp, Line, RoundedCornerShape(24.dp))
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier
                .size(40.dp)
                .background(GoldLight, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                faNum(number),
                fontSize = 14.sp,
                fontWeight = FontWeight.Black,
                color = com.kiaraen.app.ui.theme.GoldDark,
            )
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    word,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Black,
                    color = Ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (!pos.isNullOrBlank()) {
                    Spacer(Modifier.width(7.dp))
                    Text(pos, fontSize = 11.sp, color = Muted, fontWeight = FontWeight.SemiBold)
                }
            }
            Text(
                meaning,
                fontSize = 12.5.sp,
                color = Muted,
                modifier = Modifier.padding(top = 2.dp),
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Box(
            Modifier
                .size(46.dp)
                .background(GoldLight, CircleShape)
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    role = Role.Button,
                ) { onSpeak() },
            contentAlignment = Alignment.Center,
        ) {
            ClayIcon(R.drawable.clay_speaker, 34.dp, desc = "تلفظ")
        }
        Spacer(Modifier.width(6.dp))
        Box(
            Modifier
                .size(42.dp)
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
                    .size(26.dp)
                    .alpha(if (bookmarked) 1f else 0.35f),
            )
        }
    }
}

internal fun purposeOf(title: String): String = when {
    title.contains("سفر") -> "سفر کردن"
    title.contains("مکالمه") || title.contains("روزمره") -> "صحبت‌های هر روز"
    title.contains("خانه") -> "زندگی روزمره"
    title.contains("خرید") -> "بازار و فروشگاه"
    title.contains("سلامت") -> "مطب و داروخانه"
    title.contains("آموزش") -> "مدرسه و دانشگاه"
    title.contains("کار") -> "محیط کار"
    title.contains("غذا") -> "رستوران و کافه"
    else -> "گسترش دایره لغت"
}
