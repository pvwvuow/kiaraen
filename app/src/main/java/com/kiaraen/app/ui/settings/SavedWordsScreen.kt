package com.kiaraen.app.ui.settings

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
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.core.TtsPlayer
import com.kiaraen.app.data.local.WordEntity
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.common.rememberUserId
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.EmptyStage
import com.kiaraen.app.ui.kiara.KickerPill
import com.kiaraen.app.ui.kiara.SunnyHeader
import com.kiaraen.app.ui.kiara.faNum
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.CardShadow
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * واژه‌های ذخیره‌شده — from-scratch «قفسهٔ نشانک‌ها» (2026-12-26):
 * bookmark tickets on a shelf; tap the ribbon again to unsave,
 * tap the speaker to hear the word.
 */
@Composable
fun SavedWordsScreen(onBack: () -> Unit) {
    val container = LocalAppContainer.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val uid = rememberUserId()
    val progressDao = container.database.progressDao()

    var words by remember { mutableStateOf<List<WordEntity>>(emptyList()) }
    LaunchedEffect(uid) {
        words = runCatching { progressDao.bookmarkedWords(uid) }.getOrDefault(emptyList())
    }

    Column(
        Modifier.fillMaxSize().stageBackground(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = "واژه‌های ذخیره‌شده",
                subtitle = "نشانک‌هایی که برای بعد نگه داشتی",
                kicker = "قفسهٔ نشانک‌ها",
                icon = R.drawable.clay_bookmark,
                onBack = onBack,
                trailing = { KickerPill("${faNum(words.size)} واژه") },
            )
            Spacer(Modifier.height(14.dp))

            if (words.isEmpty()) {
                EmptyStage(
                    icon = R.drawable.clay_bookmark,
                    title = "هنوز واژه‌ای ذخیره نکردی",
                    subtitle = "توی فلش‌کارت‌ها و صفحهٔ موضوع، نشانک واژه‌ها رو بزن",
                )
            } else {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    items(words, key = { it.id }) { w ->
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .shadow(
                                    6.dp, RoundedCornerShape(24.dp),
                                    ambientColor = CardShadow, spotColor = CardShadow,
                                )
                                .background(Cream, RoundedCornerShape(24.dp))
                                .border(1.dp, Line, RoundedCornerShape(24.dp))
                                .padding(horizontal = 16.dp, vertical = 14.dp),
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box(
                                    Modifier
                                        .size(46.dp)
                                        .background(GoldLight, CircleShape),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    ClayIcon(R.drawable.clay_book, 36.dp)
                                }
                                Spacer(Modifier.width(13.dp))
                                Column(Modifier.weight(1f)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(
                                            w.word,
                                            fontSize = 18.sp,
                                            fontWeight = FontWeight.Black,
                                            color = Ink,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Spacer(Modifier.width(8.dp))
                                        KickerPill(w.levelId)
                                    }
                                    Text(
                                        w.meaningFa.orEmpty(),
                                        fontSize = 13.sp,
                                        color = Muted,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.padding(top = 3.dp),
                                    )
                                }
                                Box(
                                    Modifier
                                        .size(48.dp)
                                        .background(Gold, CircleShape)
                                        .clickable(
                                            interactionSource = remember { MutableInteractionSource() },
                                            indication = null,
                                            role = Role.Button,
                                        ) {
                                            scope.launch {
                                                val rate = runCatching { container.appPrefs.speechRate.first() }
                                                    .getOrDefault("normal")
                                                TtsPlayer.speakWord(context, w.word, rate)
                                            }
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    ClayIcon(R.drawable.clay_speaker, 34.dp, desc = "تلفظ")
                                }
                            }
                            // ribbon hanging off the ticket's top edge — tap to unsave
                            Box(
                                Modifier
                                    .align(Alignment.TopStart)
                                    .offset(y = (-14).dp)
                                    .size(44.dp)
                                    .clickable(
                                        interactionSource = remember { MutableInteractionSource() },
                                        indication = null,
                                        role = Role.Button,
                                    ) {
                                        container.writeScope.launch {
                                            /* Row leaves only on a successful
                                               delete — a failed DB write used
                                               to hide a still-saved word. */
                                            runCatching { progressDao.removeBookmark(uid, w.id) }
                                                .onSuccess {
                                                    words = words.filterNot { it.id == w.id }
                                                }
                                        }
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Image(
                                    painterResource(R.drawable.clay_bookmark),
                                    contentDescription = "حذف از ذخیره‌شده‌ها",
                                    modifier = Modifier.size(34.dp),
                                )
                            }
                        }
                    }
                    item { Spacer(Modifier.height(26.dp)) }
                }
            }
        }
    }
}
