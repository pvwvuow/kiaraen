package com.kiaraen.app.ui.profile

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.common.rememberUserId
import com.kiaraen.app.ui.kiara.ArchPanel
import com.kiaraen.app.ui.kiara.BigAction
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.KickerPill
import com.kiaraen.app.ui.kiara.StageSection
import com.kiaraen.app.ui.kiara.StageSheet
import com.kiaraen.app.ui.kiara.SunnyHeader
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
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * ویرایش پروفایل — from-scratch «استودیوی پروفایل» (2026-12-26): live
 * preview on a yellow arch, faceless clay avatar picker on the sheet,
 * name/email shelves, level path, save dock writing to AppPrefs.
 */
@Composable
fun EditProfileScreen(onBack: () -> Unit) {
    val container = LocalAppContainer.current
    val uid = rememberUserId()

    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf<String?>(null) }
    var avatar by remember { mutableIntStateOf(0) }
    var learned by remember { mutableIntStateOf(0) }
    var saved by remember { mutableStateOf(false) }

    LaunchedEffect(uid) {
        name = container.appPrefs.displayName.first()
        avatar = container.appPrefs.avatarIndex.first()
        learned = runCatching {
            container.database.progressDao().statsOnce(uid)?.totalLearned ?: 0
        }.getOrDefault(0)
        if (uid != com.kiaraen.app.ui.common.LOCAL_USER_ID) {
            email = runCatching { container.authRepository.userEmail() }.getOrNull()
            // profiles row is the cross-device copy (web patches the same
            // row): adopt its name when this device has none yet
            if (name.isBlank()) {
                container.authRepository.pullProfile()?.displayName
                    ?.takeIf { it.isNotBlank() }
                    ?.let {
                        name = it
                        runCatching { container.appPrefs.setDisplayName(it) }
                    }
            }
        }
    }

    val levelPill = when {   // same thresholds as currentCefr (Words/Profile)
        learned >= 620 -> "C2"
        learned >= 420 -> "C1"
        learned >= 260 -> "B2"
        learned >= 140 -> "B1"
        learned >= 60 -> "A2"
        else -> "A1"
    }
    val nextLevel = when (levelPill) {
        "A1" -> "A2"; "A2" -> "B1"; "B1" -> "B2"; "B2" -> "C1"; else -> "C2"
    }

    Column(
        Modifier.fillMaxSize().stageBackground().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = "ویرایش پروفایل",
                subtitle = "پروفایلت را به‌روز کن",
                kicker = "استودیو",
                icon = R.drawable.clay_pencil,
                onBack = onBack,
            )

            Spacer(Modifier.height(14.dp))
            // live preview arch
            ArchPanel {
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 22.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Box(
                        Modifier
                            .size(104.dp)
                            .background(Color.White, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Image(
                            painterResource(AVATARS[avatar.coerceIn(0, AVATARS.lastIndex)]),
                            contentDescription = null,
                            modifier = Modifier.size(88.dp),
                            contentScale = androidx.compose.ui.layout.ContentScale.Fit,
                        )
                    }
                    Spacer(Modifier.height(13.dp))
                    Text(
                        name.ifBlank { "نامت اینجا میاد" },
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Black,
                        color = OnGold,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                    )
                    Spacer(Modifier.height(8.dp))
                    KickerPill("سطح $levelPill", onGold = true)
                    Spacer(Modifier.height(38.dp))
                }
            }

            // avatar picker sheet
            StageSheet(Modifier.padding(horizontal = 10.dp).overlapUp(32.dp)) {
                Text(
                    "آواتارت رو انتخاب کن",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Black,
                    color = Ink,
                )
                Spacer(Modifier.height(14.dp))
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                ) {
                    AVATARS.forEachIndexed { i, res ->
                        val selected = i == avatar
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Box(
                                Modifier
                                    .size(72.dp)
                                    .background(if (selected) Gold else GoldLight, CircleShape)
                                    .border(
                                        if (selected) 3.dp else 1.5.dp,
                                        if (selected) Gold else Line,
                                        CircleShape,
                                    )
                                    .selectable(selected = selected, role = Role.RadioButton) { avatar = i; saved = false }
                                    .semantics { contentDescription = "آواتار ${i + 1}" },
                                contentAlignment = Alignment.Center,
                            ) {
                                Image(
                                    painterResource(res),
                                    contentDescription = null,
                                    modifier = Modifier.size(58.dp),
                                    contentScale = androidx.compose.ui.layout.ContentScale.Fit,
                                )
                            }
                            Spacer(Modifier.height(7.dp))
                            if (selected) {
                                ClayIcon(R.drawable.clay_check, 24.dp)
                            } else {
                                Spacer(Modifier.height(24.dp))
                            }
                        }
                    }
                }
            }

            StageSection("مشخصات")
            FieldShelf(
                icon = R.drawable.clay_profile,
                label = "نام نمایشی",
            ) {
                BasicTextField(
                    value = name,
                    onValueChange = { name = it; saved = false },
                    singleLine = true,
                    textStyle = TextStyle(
                        color = Ink,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                    ),
                    cursorBrush = SolidColor(Gold),
                    modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                    decorationBox = { inner ->
                        Box {
                            if (name.isEmpty()) Text("مثلاً زهرا", fontSize = 15.sp, color = Muted)
                            inner()
                        }
                    },
                )
            }
            Spacer(Modifier.height(12.dp))
            FieldShelf(
                icon = R.drawable.clay_mail,
                label = "ایمیل",
            ) {
                Text(
                    // no phone field exists anywhere in the account model —
                    // the old «شماره موبایل / ثبت نشده» shelf was dead UI
                    email ?: "مهمان — بدون حساب",
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = Ink,
                    maxLines = 1,
                )
            }

            StageSection("مسیر پیشرفت")
            StageSheet {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    ClayIcon(R.drawable.clay_stairs, 42.dp)
                    Spacer(Modifier.width(13.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            "${faNum(learned)} واژه آموخته‌ای",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Black,
                            color = Ink,
                        )
                        Text(
                            "مقصد بعدی: سطح $nextLevel",
                            fontSize = 12.sp,
                            color = Muted,
                        )
                    }
                    KickerPill("سطح $levelPill")
                }
            }

            Spacer(Modifier.height(22.dp))
            BigAction(
                text = "ذخیرهٔ تغییرات",
                onClick = {
                    // writeScope: leaving right after the tap cancelled the save
                    container.writeScope.launch {
                        val cleanName = name.trim().take(60)
                        name = cleanName
                        saved = runCatching {
                            container.appPrefs.setDisplayName(cleanName)
                            container.appPrefs.setAvatarIndex(avatar)
                        }.isSuccess
                        // same profiles row the WebView syncs (best-effort:
                        // offline keeps the local copy, next save re-pushes)
                        if (uid != com.kiaraen.app.ui.common.LOCAL_USER_ID) {
                            container.authRepository.pushProfile(cleanName, null)
                        }
                    }
                },
                icon = R.drawable.clay_check,
                modifier = Modifier.fillMaxWidth(),
            )
            if (saved) {
                Spacer(Modifier.height(12.dp))
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ClayIcon(R.drawable.clay_check, 26.dp)
                    Spacer(Modifier.width(7.dp))
                    Text(
                        "ذخیره شد",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Black,
                        color = GoldDark,
                    )
                }
            }
            Spacer(Modifier.height(30.dp))
        }
    }
}


/** Labeled field shelf with a clay icon. */
@Composable
private fun FieldShelf(
    icon: Int,
    label: String,
    content: @Composable () -> Unit,
) {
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
            ClayIcon(icon, 34.dp)
        }
        Spacer(Modifier.width(13.dp))
        Column(Modifier.weight(1f)) {
            Text(label, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, color = Muted)
            Spacer(Modifier.height(3.dp))
            content()
        }
    }
}

/** Faceless clay avatars (back view), index preserved from AppPrefs. */
private val AVATARS = listOf(
    R.drawable.clay_avatar_1,
    R.drawable.clay_avatar_2,
    R.drawable.clay_avatar_3,
)
