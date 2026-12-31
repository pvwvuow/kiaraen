package com.kiaraen.app.ui.mistakes

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.data.local.MistakeRow
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.common.rememberUserId
import com.kiaraen.app.ui.kiara.ArchPanel
import com.kiaraen.app.ui.kiara.BigAction
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.EmptyStage
import com.kiaraen.app.ui.kiara.KickerPill
import com.kiaraen.app.ui.kiara.StageSheet
import com.kiaraen.app.ui.kiara.SunnyHeader
import com.kiaraen.app.ui.kiara.faNum
import com.kiaraen.app.ui.kiara.overlapUp
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.CardShadow
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Danger
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold

/**
 * اشتباهات — from-scratch «کارگاه تعمیر» (2026-12-26): the ONE place
 * every wrong answer lands (flashcard «یادآوری», review «فردا», quiz ✗),
 * newest first with a per-word wrong counter. The quiz CTA opens the
 * dedicated quiz; answering correctly inside a COMPLETED quiz clears
 * the word from this list (same gate that grants «learned»).
 */
@Composable
fun MistakesScreen(
    onBack: () -> Unit,
    onOpenQuiz: (String) -> Unit,
) {
    val container = LocalAppContainer.current
    val uid = rememberUserId()
    val progressDao = container.database.progressDao()

    var rows by remember { mutableStateOf<List<MistakeRow>>(emptyList()) }
    LaunchedEffect(uid) {
        rows = runCatching { progressDao.mistakeWords(uid) }.getOrDefault(emptyList())
    }

    Column(
        Modifier.fillMaxSize().stageBackground(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = "اشتباهات",
                subtitle = "همهٔ اشتباهاتت یک‌جا، تازه‌ترین اول",
                kicker = "کارگاه تعمیر",
                icon = R.drawable.clay_eraser,
                onBack = onBack,
                trailing = { KickerPill("${faNum(rows.size)} واژه") },
            )
            Spacer(Modifier.height(14.dp))

            if (rows.isEmpty()) {
                EmptyStage(
                    icon = R.drawable.clay_trophy,
                    title = "اشتباهی نداری!",
                    subtitle = "هر وقت جایی واژه‌ای رو اشتباه بزنی، اینجا ثبت می‌شه تا دوباره مرورش کنی",
                    actionText = "بازگشت",
                    actionIcon = R.drawable.clay_arrow_back,
                    onAction = onBack,
                )
            } else {
                ArchPanel {
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 18.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        ClayIcon(R.drawable.clay_warning, 48.dp)
                        Spacer(Modifier.width(14.dp))
                        Column(Modifier.weight(1f)) {
                            Text(
                                "${faNum(rows.size)} واژه منتظر تعمیره",
                                fontSize = 19.sp,
                                fontWeight = FontWeight.Black,
                                color = OnGold,
                            )
                            Text(
                                "تو آزمون، واژه‌هایی که درست جواب بدی از این لیست پاک می‌شن",
                                fontSize = 12.sp,
                                lineHeight = 19.sp,
                                fontWeight = FontWeight.Bold,
                                color = OnGold.copy(alpha = 0.72f),
                            )
                        }
                    }
                }
                StageSheet(Modifier.padding(horizontal = 10.dp).overlapUp(24.dp)) {
                    BigAction(
                        text = "مرور اشتباهات",
                        onClick = { onOpenQuiz("mistakes") },
                        icon = R.drawable.clay_quiz,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                Spacer(Modifier.height(2.dp))
                LazyColumn(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    items(rows, key = { it.wordId }) { row ->
                        MistakeTicket(row)
                        Spacer(Modifier.height(11.dp))
                    }
                    item { Spacer(Modifier.height(24.dp)) }
                }
            }
        }
    }
}


/** Repair ticket: word + meaning, wrong counter as a clay badge. */
@Composable
private fun MistakeTicket(row: MistakeRow) {
    Row(
        Modifier
            .fillMaxWidth()
            .shadow(6.dp, RoundedCornerShape(24.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .clip(RoundedCornerShape(24.dp))
            .background(Cream, RoundedCornerShape(24.dp))
            .border(1.dp, Line, RoundedCornerShape(24.dp))
            .padding(horizontal = 15.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier
                .size(46.dp)
                .background(GoldLight, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            ClayIcon(R.drawable.clay_cross, 38.dp)
        }
        Spacer(Modifier.width(13.dp))
        Column(Modifier.weight(1f)) {
            Text(
                row.word,
                fontSize = 17.sp,
                fontWeight = FontWeight.Black,
                color = Ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                row.meaningFa.orEmpty(),
                fontSize = 13.sp,
                color = Muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = 2.dp),
            )
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                "×${faNum(row.wrongCount)}",
                fontSize = 17.sp,
                fontWeight = FontWeight.Black,
                color = Danger,
            )
            Text("اشتباه", fontSize = 10.5.sp, color = Muted)
        }
    }
}
