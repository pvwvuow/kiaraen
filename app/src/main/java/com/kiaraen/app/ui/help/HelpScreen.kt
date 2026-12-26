package com.kiaraen.app.ui.help

import androidx.compose.animation.animateContentSize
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.BuildConfig
import com.kiaraen.app.R
import com.kiaraen.app.ui.kiara.ArchPanel
import com.kiaraen.app.ui.kiara.BigAction
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.StageSection
import com.kiaraen.app.ui.kiara.StageSheet
import com.kiaraen.app.ui.kiara.SunnyHeader
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.CardShadow
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold

/**
 * راهنما و پشتیبانی — from-scratch «گفت‌وگو با کیارا» (2026-12-26):
 * the mascot guide on a yellow arch, FAQ as chat bubbles that open
 * into answer bubbles, and the support dock + version footer.
 */
@Composable
fun HelpScreen(onBack: () -> Unit) {
    val context = LocalContext.current

    // Real support channel: the @kiaraENbot Telegram bot (no invented
    // support mailbox, no promised response time).
    fun openBot() {
        runCatching {
            val intent = android.content.Intent(
                android.content.Intent.ACTION_VIEW,
                android.net.Uri.parse("https://t.me/kiaraENbot"),
            )
            context.startActivity(intent)
        }
    }

    Column(
        Modifier.fillMaxSize().stageBackground().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = "راهنما و پشتیبانی",
                subtitle = "هر سؤالی داری، اینجاییم",
                kicker = "گفت‌وگو با کیارا",
                icon = R.drawable.clay_chat,
                onBack = onBack,
            )

            Spacer(Modifier.height(14.dp))
            ArchPanel {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 18.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            "راهنمای شروع سریع",
                            fontSize = 19.sp,
                            fontWeight = FontWeight.Black,
                            color = OnGold,
                        )
                        Spacer(Modifier.height(5.dp))
                        Text(
                            "هر چیزی که برای روزهای اول لازم داری، قدم‌به‌قدم اینجاست",
                            fontSize = 12.5.sp,
                            lineHeight = 20.sp,
                            fontWeight = FontWeight.Bold,
                            color = OnGold.copy(alpha = 0.72f),
                        )
                        Spacer(Modifier.height(14.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            ClayIcon(R.drawable.clay_headphones, 34.dp)
                            ClayIcon(R.drawable.clay_cards, 34.dp)
                            ClayIcon(R.drawable.clay_flame, 34.dp)
                        }
                    }
                    Spacer(Modifier.width(10.dp))
                    Image(
                        painterResource(R.drawable.ki_mascot_home),
                        contentDescription = null,
                        modifier = Modifier.height(112.dp),
                        contentScale = ContentScale.FillHeight,
                    )
                }
            }

            StageSection("سوال‌های پرتکرار")
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                FaqBubble(
                    icon = R.drawable.clay_target,
                    question = "چطور هر روز به هدفم برسم؟",
                    answer = "از صفحهٔ خانه کارت «ادامه یادگیری» را باز کن و روزی یک درس فلش‌کارت بزن؛ بعد «وقت مرور رسیده» را جواب بده. با هدف ۵ تا ۳۰ واژه‌ای، حدود ۳ تا ۱۵ دقیقه وقت می‌برد.",
                )
                FaqBubble(
                    icon = R.drawable.clay_coin,
                    question = "سکوی طلا چه کاری داره؟",
                    answer = "یادگیری واژهٔ تازه ۳ سکه، مرور درست ۱ سکه، پاسخ درست آزمون ۱۲ سکه و کامل‌کردن هدف روزانه ۱۲ سکه می‌دهد (با سقف روزانه). سکه‌ها معیار پیشرفت‌اند و در صفحهٔ پیشرفت دیده می‌شوند.",
                )
                FaqBubble(
                    icon = R.drawable.clay_refresh,
                    question = "چرا بعضی واژه‌ها دائم مرور می‌شوند؟",
                    answer = "کیارا از تکرار فاصله‌دار (SRS) استفاده می‌کند: واژه‌های اشتباه زودتر برمی‌گردند تا سر جایشان بنشینند. دکمهٔ «فردا» آن واژه را به فردا موکول می‌کند.",
                )
                FaqBubble(
                    icon = R.drawable.clay_flame,
                    question = "استریک روزانه چطور حفظ می‌شود؟",
                    answer = "هر روز که حداقل یک تمرین انجام بدهی، شعلهٔ استریک روشن می‌ماند. با ورود به حساب، استریک و پیشرفتت بین دستگاه‌ها همگام می‌شود.",
                )
            }

            StageSection("تماس با ما")
            StageSheet {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier
                            .size(52.dp)
                            .background(GoldLight, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        ClayIcon(R.drawable.clay_headphones, 40.dp)
                    }
                    Spacer(Modifier.width(13.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            "پشتیبانی kiara",
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Black,
                            color = Ink,
                        )
                        Text(
                            "از ربات تلگرام کیارا پیام بده",
                            fontSize = 12.sp,
                            color = Muted,
                        )
                    }
                    ClayIcon(R.drawable.clay_chat, 36.dp)
                }
                Spacer(Modifier.height(18.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    BigAction(
                        text = "ارسال بازخورد",
                        onClick = { openBot() },
                        icon = R.drawable.clay_paper_plane,
                        filled = false,
                        modifier = Modifier.weight(1f),
                    )
                    BigAction(
                        text = "گفتگو در تلگرام",
                        onClick = { openBot() },
                        icon = R.drawable.clay_chat,
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            Spacer(Modifier.height(22.dp))
            Text(
                "kiara · نسخهٔ ${BuildConfig.VERSION_NAME} — ساخته‌شده برای یادگیری شیرین‌تر",
                fontSize = 11.sp,
                color = Muted,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(28.dp))
        }
    }
}


/** FAQ as a chat bubble; tapping opens Kiara's answer bubble below. */
@Composable
private fun FaqBubble(icon: Int, question: String, answer: String) {
    var open by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().animateContentSize()) {
        Row(
            Modifier
                .fillMaxWidth()
                .shadow(6.dp, RoundedCornerShape(26.dp), ambientColor = CardShadow, spotColor = CardShadow)
                .clip(
                    RoundedCornerShape(
                        topStart = 26.dp, topEnd = 26.dp, bottomStart = 26.dp, bottomEnd = 8.dp,
                    ),
                )
                .background(Cream)
                .border(
                    1.dp, Line,
                    RoundedCornerShape(
                        topStart = 26.dp, topEnd = 26.dp, bottomStart = 26.dp, bottomEnd = 8.dp,
                    ),
                )
                .clickable(role = Role.Button) { open = !open }
                .semantics { stateDescription = if (open) "باز" else "بسته" }
                .padding(horizontal = 15.dp, vertical = 13.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier
                    .size(46.dp)
                    .background(GoldLight, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                ClayIcon(icon, 34.dp)
            }
            Spacer(Modifier.width(12.dp))
            Text(
                question,
                fontSize = 15.sp,
                fontWeight = FontWeight.Black,
                color = Ink,
                modifier = Modifier.weight(1f),
            )
            ClayIcon(
                R.drawable.clay_arrow_back,
                24.dp,
                modifier = Modifier.graphicsLayer { rotationZ = if (open) -90f else 0f },
            )
        }
        if (open) {
            Spacer(Modifier.height(8.dp))
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(start = 34.dp)
                    .clip(
                        RoundedCornerShape(
                            topStart = 8.dp, topEnd = 26.dp, bottomStart = 26.dp, bottomEnd = 26.dp,
                        ),
                    )
                    .background(Gold)
                    .padding(horizontal = 16.dp, vertical = 13.dp),
                verticalAlignment = Alignment.Top,
            ) {
                ClayIcon(R.drawable.clay_avatar_1, 38.dp)
                Spacer(Modifier.width(11.dp))
                Text(
                    answer,
                    fontSize = 13.5.sp,
                    lineHeight = 23.sp,
                    fontWeight = FontWeight.Bold,
                    color = OnGold,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}
