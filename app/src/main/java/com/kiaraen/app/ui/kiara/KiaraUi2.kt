package com.kiaraen.app.ui.kiara

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.ui.theme.CapsuleGradient
import com.kiaraen.app.ui.theme.CardCream
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldShade
import com.kiaraen.app.ui.theme.IceCream
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold
import com.kiaraen.app.ui.theme.TrackBrown

/**
 * v0.4.0 additions to the approved design system — everything here mirrors a
 * concrete element of the HTML prototype (kiara-app.html previews).
 */

/** Vivid clay button variant (legacy name kept) — #FECE01, dark text. */
@Composable
fun CharcoalButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    height: Dp = 48.dp,
    fontSize: TextUnit = 15.sp,
    leading: (@Composable RowScope.() -> Unit)? = null,
    trailing: (@Composable RowScope.() -> Unit)? = null,
) {
    val shape = RoundedCornerShape(percent = 50)
    Box(modifier = modifier) {
        Box(
            Modifier
                .fillMaxWidth()
                .height(height)
                .background(GoldShade, shape)
                .align(Alignment.BottomCenter),
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(height - 5.dp)
                .clip(shape)
                .background(Gold, shape)
                .clickable(role = Role.Button) { onClick() }
                .padding(horizontal = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            if (leading != null) {
                leading.invoke(this)
                Spacer(Modifier.width(8.dp))
            }
            Text(
                text,
                color = OnGold,
                fontSize = fontSize,
                fontWeight = FontWeight.Black,
                textAlign = TextAlign.Center,
            )
            trailing?.invoke(this)
        }
    }
}

/** Outline pill button — «بازگشت» / «آزمایش یادآور» secondary actions. */
@Composable
fun OutlineButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    height: Dp = 46.dp,
    fontSize: TextUnit = 14.5.sp,
    textColor: Color = Ink,
    leading: (@Composable RowScope.() -> Unit)? = null,
) {
    val shape = RoundedCornerShape(percent = 50)
    Box(
        modifier = modifier
            .height(height)
            .clip(shape)
            .background(Cream, shape)
            .border(1.dp, Line, shape)
            .clickable(role = Role.Button) { onClick() }
            .padding(horizontal = 18.dp),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            if (leading != null) {
                leading.invoke(this)
                Spacer(Modifier.width(8.dp))
            }
            Text(
                text,
                color = textColor,
                fontSize = fontSize,
                fontWeight = FontWeight.Black,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/**
 * The approved progress capsule — a clean CSS-style gradient tube
 * (Task 20 recipe: #FEF7CC → #FDCE23 → #E7A902 + inset highlight),
 * never seams or stretches. [fraction] is RTL-aware (fills right→left).
 */
@Composable
fun CapsuleBar(
    fraction: Float,
    modifier: Modifier = Modifier,
    height: Dp = 10.dp,
    track: Color = IceCream,
) {
    val f = fraction.coerceIn(0f, 1f)
    Box(
        modifier
            .fillMaxWidth()
            .height(height)
            .semantics { progressBarRangeInfo = ProgressBarRangeInfo(f, 0f..1f) }
            .background(track, RoundedCornerShape(percent = 50)),
    ) {
        Box(
            Modifier
                .fillMaxWidth(if (f <= 0.01f) 0f else f)
                .fillMaxHeight()
                .background(CapsuleGradient, RoundedCornerShape(percent = 50)),
        )
    }
}

/** Round white back button with the clay arrow (API name kept). */
@Composable
fun BackSquare(onBack: () -> Unit, modifier: Modifier = Modifier, size: Dp = 44.dp) {
    Box(
        modifier
            .size(size)
            .clip(CircleShape)
            .background(Cream, CircleShape)
            .border(1.dp, Line, CircleShape)
            .clickable(role = Role.Button) { onBack() }
            .semantics { contentDescription = "بازگشت" },
        contentAlignment = Alignment.Center,
    ) {
        ClayIcon(R.drawable.clay_arrow_back, size * 0.5f)
    }
}

/**
 * Standard header of every detail screen:
 * [title] big black + optional [subtitle] muted on the right (RTL),
 * vivid back square on the left edge, optional clay icon by the title.
 */
@Composable
fun DetailHeader(
    title: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    /** Optional soft 3D clay icon (drawable/clay_*.png) beside the title. */
    icon: Int? = null,
) {
    Row(
        modifier.fillMaxWidth().padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            ClayIcon(icon, 36.dp)
            Spacer(Modifier.width(10.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(
                title,
                fontSize = 20.sp,
                fontWeight = FontWeight.Black,
                color = Ink,
                maxLines = 1,
            )
            if (subtitle != null) {
                Text(
                    subtitle,
                    fontSize = 12.sp,
                    color = Muted,
                    modifier = Modifier.padding(top = 2.dp),
                    maxLines = 1,
                )
            }
        }
        BackSquare(onBack = onBack)
    }
}

/** Gold switch — «یادآور روزانه» / تنظیمات toggles. */
@Composable
fun KiaraSwitch(on: Boolean, onChange: (Boolean) -> Unit, modifier: Modifier = Modifier) {
    val trackW = 52.dp
    val trackH = 32.dp
    val knob = 24.dp
    // 48dp touch target around the slimmer 52×32 visual track.
    Box(
        modifier
            .width(trackW)
            .height(48.dp)
            .toggleable(value = on, role = Role.Switch) { onChange(it) },
        contentAlignment = Alignment.CenterStart,
    ) {
        Box(
            Modifier
                .width(trackW)
                .height(trackH)
                .background(if (on) Gold else IceCream, RoundedCornerShape(percent = 50)),
            contentAlignment = Alignment.CenterStart,
        ) {
            Box(
                Modifier
                    .padding(horizontal = 4.dp)
                    .size(knob)
                    .graphicsLayer {
                        translationX = if (on) trackW.toPx() - knob.toPx() - 8.dp.toPx() else 0f
                    }
                    .background(Color.White, CircleShape)
                    .border(1.dp, Line, CircleShape),
            )
        }
    }
}

/** Segmented pill — «سرعت تلفظ» / time chips; [selected] item sits on gold. */
@Composable
fun SegmentedPill(
    options: List<String>,
    selected: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier
            .background(IceCream, RoundedCornerShape(percent = 50))
            .border(1.dp, Line, RoundedCornerShape(percent = 50))
            .padding(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        options.forEachIndexed { i, label ->
            Box(
                Modifier
                    .clip(RoundedCornerShape(percent = 50))
                    .background(if (i == selected) Gold else Color.Transparent)
                    .selectable(selected = i == selected, role = Role.RadioButton) { onSelect(i) }
                    .padding(horizontal = 12.dp, vertical = 10.dp),
            ) {
                Text(
                    label,
                    fontSize = 13.sp,
                    fontWeight = if (i == selected) FontWeight.Black else FontWeight.SemiBold,
                    color = if (i == selected) OnGold else Muted,
                )
            }
        }
    }
}

/**
 * Warm ring — the «بوردر نارنجی چرخان» around today's chip / the streak flame.
 * Compose-safe rendering: the sweep gradient border is static (a *rotated*
 * rounded rect wobbles — the exact bug the HTML prototype hit); a soft
 * alpha shimmer keeps it alive instead.
 */
@Composable
fun SpinningGoldRing(
    modifier: Modifier = Modifier,
    corner: Dp = 16.dp,
    content: @Composable () -> Unit,
) {
    val transition = rememberInfiniteTransition(label = "ring")
    val shimmer by transition.animateFloat(
        initialValue = 0.8f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(1400), RepeatMode.Reverse),
        label = "shimmer",
    )
    val ring = Brush.sweepGradient(
        0.00f to Gold,
        0.45f to Color(0xFFFF9D2E),
        0.75f to Color(0xFFFFE45C),
        1.00f to Gold,
    )
    Box(modifier.graphicsLayer { alpha = shimmer }) {
        Box(
            Modifier
                .matchParentSize()
                .background(ring, RoundedCornerShape(corner)),
        )
        Box(
            Modifier
                .padding(2.5.dp)
                .matchParentSize()
                .background(CardCream, RoundedCornerShape(corner - 2.dp)),
            contentAlignment = Alignment.Center,
        ) { content() }
    }
}

/** Accordion row (FAQ) — chevron rotates, content expands smoothly. */
@Composable
fun AccordionRow(
    question: String,
    answer: String,
    modifier: Modifier = Modifier,
) {
    val open = androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    val isOpen = open.value
    Column(
        modifier
            .fillMaxWidth()
            .kiaraCard(20.dp)
            .clickable(role = Role.Button) { open.value = !open.value }
            .semantics { stateDescription = if (isOpen) "باز" else "بسته" }
            .animateContentSize()
            .padding(horizontal = 14.dp, vertical = 2.dp),
    ) {
        Row(
            Modifier.fillMaxWidth().padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                question,
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = Ink,
                modifier = Modifier.weight(1f),
            )
            ClayIcon(
                R.drawable.clay_arrow_back,
                20.dp,
                modifier = Modifier.graphicsLayer { rotationZ = if (isOpen) -90f else 0f },
            )
        }
        if (isOpen) {
            Text(
                answer,
                fontSize = 13.sp,
                lineHeight = 22.sp,
                color = Muted,
                modifier = Modifier.padding(bottom = 14.dp),
            )
        }
    }
}

/** Icon-in-disc used by word rows (bookmark / speaker). */
@Composable
fun IconButtonGhost(
    res: Int,
    contentDesc: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    size: Dp = 44.dp,
    tintActive: Boolean = false,
) {
    Box(
        modifier
            .size(size)
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                role = Role.Button,
            ) { onClick() }
            .semantics { contentDescription = contentDesc },
        contentAlignment = Alignment.Center,
    ) {
        androidx.compose.foundation.Image(
            painterResource(res),
            null,
            modifier = Modifier.size(size * 0.55f)
                .graphicsLayer { alpha = if (tintActive) 1f else 0.9f },
            contentScale = ContentScale.Fit,
        )
    }
}

/** شمارنده قلب‌ها — the lives row of learn/quiz sessions. */
@Composable
fun HeartsRow(lives: Int, total: Int = 3, modifier: Modifier = Modifier) {
    Row(
        modifier.semantics {
            contentDescription = "${lives.coerceIn(0, total)} قلب از $total"
        },
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        repeat(total) { i ->
            androidx.compose.foundation.Image(
                painterResource(R.drawable.clay_heart),
                null,
                modifier = Modifier
                    .size(24.dp)
                    .graphicsLayer { alpha = if (i < lives) 1f else 0.28f },
                contentScale = ContentScale.Fit,
            )
        }
    }
}

/** Progress dots for carousel/stack positions (active = gold capsule). */
@Composable
fun ProgressDots(count: Int, active: Int, modifier: Modifier = Modifier) {
    Row(
        modifier.semantics {
            contentDescription = "مرحله ${active + 1} از $count"
        },
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        repeat(count) { i ->
            Box(
                Modifier
                    .width(if (i == active) 22.dp else 7.dp)
                    .height(7.dp)
                    .background(if (i == active) Gold else Line, RoundedCornerShape(4.dp)),
            )
        }
    }
}

/** Light track with solid vivid fill — the home progress bar recipe. */
@Composable
fun FolderTube(fraction: Float, modifier: Modifier = Modifier) {
    Box(
        modifier
            .height(7.dp)
            .semantics {
                progressBarRangeInfo =
                    ProgressBarRangeInfo(fraction.coerceIn(0f, 1f), 0f..1f)
            }
            .clip(RoundedCornerShape(percent = 50))
            .background(TrackBrown, RoundedCornerShape(percent = 50)),
    ) {
        Box(
            Modifier
                .fillMaxWidth(fraction.coerceIn(0.03f, 1f))
                .fillMaxHeight()
                .background(Gold, RoundedCornerShape(percent = 50)),
        )
    }
}
