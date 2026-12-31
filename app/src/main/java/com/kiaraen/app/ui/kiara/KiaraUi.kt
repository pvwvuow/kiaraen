package com.kiaraen.app.ui.kiara

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.ui.theme.Baloo
import com.kiaraen.app.ui.theme.CardCream
import com.kiaraen.app.ui.theme.CardShadow
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldShade
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold

private val PERSIAN_DIGITS = charArrayOf('۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹')

/** Latin digits → Persian digits with the ٬ group separator (approved style). */
fun faNum(v: Long): String {
    // US symbols: a device locale grouping with '.' left a Latin dot in
    // the Persian number instead of ٬
    val grouped = java.text.DecimalFormat(
        "#,###", java.text.DecimalFormatSymbols(java.util.Locale.US),
    ).format(v)
    val sb = StringBuilder(grouped.length)
    for (c in grouped) {
        sb.append(
            when {
                c in '0'..'9' -> PERSIAN_DIGITS[c - '0']
                c in '٠'..'٩' -> PERSIAN_DIGITS[c - '٠']
                c == ',' -> '٬'
                else -> c
            },
        )
    }
    return sb.toString()
}

fun faNum(v: Int): String = faNum(v.toLong())

/** Digits inside a string (e.g. version "0.10.1") → Persian digits. */
fun faNum(v: String): String {
    val sb = StringBuilder(v.length)
    for (c in v) {
        sb.append(
            when {
                c in '0'..'9' -> PERSIAN_DIGITS[c - '0']
                c in '٠'..'٩' -> PERSIAN_DIGITS[c - '٠']
                else -> c
            },
        )
    }
    return sb.toString()
}

/** The «kiara» logotype (Baloo 2 ExtraBold, ink). */
@Composable
fun KiaraLogotype(modifier: Modifier = Modifier, size: TextUnit = 26.sp, color: Color = Ink) {
    Text(
        "kiara",
        fontFamily = Baloo,
        fontWeight = FontWeight.Black,
        fontSize = size,
        letterSpacing = (-0.4).sp,
        color = color,
        modifier = modifier,
    )
}

/**
 * Clay button (دکمه پف‌دار): gold pill sitting on a hard darker-gold base —
 * exactly the approved «ادامه بده» button.
 */
@Composable
fun ClayButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    height: Dp = 48.dp,
    fontSize: TextUnit = 15.sp,
    container: Color = Gold,
    base: Color = GoldShade,
    contentColor: Color = OnGold,
    leading: (@Composable RowScope.() -> Unit)? = null,
) {
    val shape = RoundedCornerShape(percent = 50)
    Box(modifier = modifier) {
        Box(
            Modifier
                .fillMaxWidth()
                .height(height)
                .background(base, shape)
                .align(Alignment.BottomCenter),
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(height - 5.dp)
                .clip(shape)
                .background(container, shape)
                .clickable(role = Role.Button) { onClick() }
                .padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            if (leading != null) {
                leading.invoke(this)
                Spacer(Modifier.width(8.dp))
            }
            Text(
                text,
                color = contentColor,
                fontSize = fontSize,
                fontWeight = FontWeight.Black,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/**
 * The one card recipe of the approved home, for every screen: white
 * (dark: #232019), radius 20–26, 1dp border #F3EEDF (dark: #35301F),
 * soft warm shadow, clipped so ripples/children never spill past the
 * corners. Apply before clickable/padding.
 */
fun Modifier.kiaraCard(corner: Dp = 20.dp, fill: Color = Cream): Modifier {
    val shape = RoundedCornerShape(corner)
    return this
        .shadow(5.dp, shape, ambientColor = CardShadow, spotColor = CardShadow)
        .clip(shape)
        .background(fill, shape)
        .border(1.dp, Line, shape)
}

/** White rounded card — the base container of the design. */
@Composable
fun SoftCard(
    modifier: Modifier = Modifier,
    corner: Dp = 20.dp,
    fill: Color = CardCream,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .kiaraCard(corner, fill)
            .padding(14.dp),
        content = content,
    )
}

/**
 * Soft 3D clay icon (drawable/clay_*.png — no faces, same set as the
 * WebView home). Stands on its own: never put a yellow disc/tile behind
 * a yellow clay icon.
 */
@Composable
fun ClayIcon(res: Int, size: Dp, modifier: Modifier = Modifier, desc: String? = null) {
    androidx.compose.foundation.Image(
        painterResource(res),
        desc,
        modifier = modifier.size(size),
        contentScale = ContentScale.Fit,
    )
}

/**
 * Shared empty/end state: white card (radius 26), clay icon centred,
 * title + subtitle centred, optional vivid CTA. Replaces the per-screen
 * cream panels with oversized flat artwork.
 */
@Composable
fun KiaraEmpty(
    icon: Int,
    title: String,
    subtitle: String,
    modifier: Modifier = Modifier,
    actionText: String? = null,
    onAction: (() -> Unit)? = null,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .kiaraCard(26.dp)
            .padding(horizontal = 20.dp, vertical = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        ClayIcon(icon, 64.dp)
        Spacer(Modifier.height(10.dp))
        Text(
            title,
            fontSize = 18.sp,
            fontWeight = FontWeight.Black,
            color = Ink,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(6.dp))
        Text(
            subtitle,
            fontSize = 13.sp,
            lineHeight = 21.sp,
            color = Muted,
            textAlign = TextAlign.Center,
        )
        if (actionText != null && onAction != null) {
            Spacer(Modifier.height(14.dp))
            ClayButton(text = actionText, onClick = onAction, modifier = Modifier.fillMaxWidth())
        }
    }
}

/** Small gold pill (پیل «مرور»). */
@Composable
fun GoldPill(
    text: String,
    onClick: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
    fontSize: TextUnit = 12.5.sp,
) {
    Box(
        modifier = modifier
            .background(Gold, RoundedCornerShape(percent = 50))
            .then(if (onClick != null) Modifier.clickable(role = Role.Button) { onClick() } else Modifier)
            .padding(horizontal = 14.dp, vertical = 7.dp),
    ) {
        Text(text, fontSize = fontSize, fontWeight = FontWeight.Black, color = OnGold, textAlign = TextAlign.Center)
    }
}

/** Section header: bold title (right in RTL), optional muted action (left). */
@Composable
fun SectionHeader(
    title: String,
    actionText: String? = null,
    onAction: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, fontSize = 16.sp, fontWeight = FontWeight.Black, color = Ink)
        Spacer(Modifier.weight(1f))
        if (actionText != null) {
            Text(
                actionText,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = Muted,
                modifier = Modifier
                    .then(
                        if (onAction != null) {
                            Modifier.clickable(role = Role.Button) { onAction() }
                        } else {
                            Modifier
                        },
                    )
                    .padding(vertical = 10.dp, horizontal = 4.dp),
            )
        }
    }
}

/** Thin hairline used between rows/cards. */
@Composable
fun KiaraDivider(modifier: Modifier = Modifier) {
    Box(
        modifier
            .fillMaxWidth()
            .height(1.dp)
            .background(Line, RoundedCornerShape(1.dp)),
    )
}

/** A design icon (PNG from the approved collection sheet). */
@Composable
fun KiIcon(res: Int, size: Dp, modifier: Modifier = Modifier) {
    // Fit (never FillBounds): non-square icons keep their aspect, centred in the box
    androidx.compose.foundation.Image(
        painterResource(res),
        null,
        modifier = modifier.size(size),
        contentScale = ContentScale.Fit,
    )
}

