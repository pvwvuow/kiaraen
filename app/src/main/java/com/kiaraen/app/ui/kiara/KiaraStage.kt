package com.kiaraen.app.ui.kiara

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.runtime.getValue
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.ui.theme.CardShadow
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldDark
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Lalezar
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold
import com.kiaraen.app.ui.theme.Paper
import com.kiaraen.app.ui.theme.TrackBrown

/*
 * «صحنهٔ آفتابی» — the from-scratch composition kit for every non-home
 * screen (2026-12-26 redesign). The approved home stays the reference:
 * vivid yellow #FECE01 + white, clean and spacious, soft 3D clay icons
 * (drawable/clay_*.png, no faces), mascot brown hair / yellow hoodie,
 * Persian RTL. Light/dark flip through the Theme.kt tokens, so every
 * primitive below is theme-safe; anything on Gold uses OnGold.
 *
 * These are building blocks only — each screen composes them into its
 * own layout (stage, arena, shelf, path, podium, dial, clock…), never
 * the same card list twice.
 */

/** Content column cap shared by all screens (tablet-safe, centred). */
fun Modifier.stageColumn(): Modifier = this.fillMaxWidth().widthIn(max = 560.dp)

/** Page background of the redesign (token, flips in dark). */
fun Modifier.stageBackground(): Modifier = this.background(Paper)

/** Round white back button carrying the clay arrow (no text glyph). */
@Composable
fun ClayBack(onBack: () -> Unit, modifier: Modifier = Modifier, size: Dp = 44.dp) {
    // Keep the approved visual circle, but never let the touch target
    // shrink below Android's 48dp minimum.
    Box(
        modifier
            .size(maxOf(size, 48.dp))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                role = Role.Button,
            ) { onBack() }
            .semantics { contentDescription = "بازگشت" },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier
                .size(size)
                .shadow(6.dp, CircleShape, ambientColor = CardShadow, spotColor = CardShadow)
                .background(Cream, CircleShape)
                .border(1.dp, Line, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            ClayIcon(R.drawable.clay_arrow_back, size * 0.5f)
        }
    }
}

/** Small soft-yellow kicker pill above a screen title. */
@Composable
fun KickerPill(text: String, modifier: Modifier = Modifier, onGold: Boolean = false) {
    Box(
        modifier
            .background(if (onGold) Color.White.copy(alpha = 0.55f) else GoldLight, CircleShape)
            .padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        Text(
            text,
            fontSize = 10.5.sp,
            fontWeight = FontWeight.ExtraBold,
            color = if (onGold) OnGold else GoldDark,
            maxLines = 1,
        )
    }
}

/**
 * Screen header of the redesign: clay icon standing free at the start,
 * kicker + big Lalezar title + muted subtitle, round clay back at the
 * end. [onBack] null hides the back button (tab screens).
 */
@Composable
fun SunnyHeader(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    kicker: String? = null,
    icon: Int? = null,
    onBack: (() -> Unit)? = null,
    trailing: (@Composable RowScope.() -> Unit)? = null,
) {
    Row(
        modifier.fillMaxWidth().padding(top = 12.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            ClayIcon(icon, 44.dp)
            Spacer(Modifier.width(10.dp))
        }
        Column(Modifier.weight(1f)) {
            if (kicker != null) {
                KickerPill(kicker)
                Spacer(Modifier.height(5.dp))
            }
            Text(
                title,
                fontFamily = Lalezar,
                fontSize = 24.sp,
                lineHeight = 30.sp,
                color = Ink,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (subtitle != null) {
                Text(
                    subtitle,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = Muted,
                    modifier = Modifier.padding(top = 2.dp),
                    maxLines = 2,
                )
            }
        }
        if (trailing != null) {
            Spacer(Modifier.width(10.dp))
            trailing.invoke(this)
        }
        if (onBack != null) {
            Spacer(Modifier.width(10.dp))
            ClayBack(onBack)
        }
    }
}

/** Segmented progress rail — one chunk per step (cards, questions…). */
@Composable
fun RailProgress(done: Int, total: Int, modifier: Modifier = Modifier, height: Dp = 7.dp) {
    val safeTotal = total.coerceAtLeast(1)
    Row(
        modifier.fillMaxWidth().semantics {
            progressBarRangeInfo = ProgressBarRangeInfo(
                current = done.coerceIn(0, safeTotal).toFloat(),
                range = 0f..safeTotal.toFloat(),
                steps = (safeTotal - 1).coerceAtLeast(0),
            )
        },
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        repeat(safeTotal) { i ->
            Box(
                Modifier
                    .weight(1f)
                    .height(height)
                    .background(if (i < done) Gold else TrackBrown, CircleShape),
            )
        }
    }
}

/** Thin continuous progress tube (fractions that are not countable). */
@Composable
fun TubeProgress(fraction: Float, modifier: Modifier = Modifier, height: Dp = 8.dp, onGold: Boolean = false) {
    Box(
        modifier
            .fillMaxWidth()
            .height(height)
            .semantics {
                progressBarRangeInfo = ProgressBarRangeInfo(fraction.coerceIn(0f, 1f), 0f..1f)
            }
            .clip(CircleShape)
            .background(if (onGold) Color.White.copy(alpha = 0.45f) else TrackBrown),
    ) {
        Box(
            Modifier
                .fillMaxWidth(fraction.coerceIn(0f, 1f))
                .height(height)
                .clip(CircleShape)
                .background(if (onGold) Color.White else Gold),
        )
    }
}

/**
 * The vivid yellow arch panel — the poster's stage. Soft white discs
 * float behind the content exactly like the home WOTD card.
 */
@Composable
fun ArchPanel(
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit,
) {
    val shape = RoundedCornerShape(
        topStart = 72.dp, topEnd = 72.dp, bottomStart = 24.dp, bottomEnd = 24.dp,
    )
    Box(
        modifier
            .fillMaxWidth()
            .clip(shape)
            .background(Gold),
    ) {
        Box(
            Modifier
                .size(150.dp)
                .offset(x = (-44).dp, y = (-76).dp)
                .background(Color.White.copy(alpha = 0.20f), CircleShape)
                .align(Alignment.TopEnd),
        )
        Box(
            Modifier
                .size(96.dp)
                .offset(x = 34.dp, y = 44.dp)
                .background(Color.White.copy(alpha = 0.14f), CircleShape)
                .align(Alignment.BottomStart),
        )
        content()
    }
}

/**
 * Pull a sheet up over the arch WITHOUT leaving the offset-sized hole
 * below it (plain offset() keeps the original layout space).
 */
fun Modifier.overlapUp(amount: Dp): Modifier = this.layout { measurable, constraints ->
    val placeable = measurable.measure(constraints)
    val pull = amount.roundToPx().coerceAtMost(placeable.height)
    layout(placeable.width, placeable.height - pull) {
        placeable.placeRelative(0, -pull)
    }
}

/** White sheet that overlaps the arch (pair with [overlapUp]). */
@Composable
fun StageSheet(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier
            .fillMaxWidth()
            .shadow(6.dp, RoundedCornerShape(24.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .background(Cream, RoundedCornerShape(24.dp))
            .border(1.dp, Line, RoundedCornerShape(24.dp))
            .padding(16.dp),
        content = content,
    )
}

/**
 * Press shrink shared by the Compose buttons/tabs — the native twin of
 * the WebView's .k-press. Buttons used to have indication=null and no
 * scale, so taps felt dead.
 */
@Composable
fun Modifier.kiaraPressScale(
    interaction: MutableInteractionSource,
    pressedScale: Float = 0.96f,
): Modifier {
    val pressed = interaction.collectIsPressedAsState().value
    val scale = animateFloatAsState(
        targetValue = if (pressed) pressedScale else 1f,
        label = "kiaraPressScale",
    ).value
    return this.graphicsLayer { scaleX = scale; scaleY = scale }
}

/**
 * Big pill action with a clay icon — the redesign's primary/secondary
 * button. Filled = vivid gold with OnGold text; outline = white sheet.
 */
@Composable
fun BigAction(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: Int? = null,
    filled: Boolean = true,
    height: Dp = 48.dp,
    fontSize: TextUnit = 15.sp,
    enabled: Boolean = true,
) {
    val shape = CircleShape
    val interaction = remember { MutableInteractionSource() }
    Row(
        modifier
            .kiaraPressScale(interaction, 0.97f)
            .height(height)
            .then(
                if (filled) {
                    Modifier.shadow(5.dp, shape, ambientColor = CardShadow, spotColor = CardShadow)
                } else {
                    Modifier
                },
            )
            .clip(shape)
            .background(if (filled) Gold else Cream, shape)
            .then(if (filled) Modifier else Modifier.border(1.5.dp, Line, shape))
            .clickable(
                interactionSource = interaction,
                indication = null, // press scale is the feedback, like the web UI
                enabled = enabled,
                role = Role.Button,
            ) { onClick() }
            .graphicsLayer { alpha = if (enabled) 1f else 0.55f }
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) {
            ClayIcon(icon, 24.dp)
            Spacer(Modifier.width(8.dp))
        }
        Text(
            text,
            fontSize = fontSize,
            fontWeight = FontWeight.Black,
            color = if (filled) OnGold else Ink,
            textAlign = TextAlign.Center,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** Floating bottom dock that carries a screen's main actions. */
@Composable
fun ActionDock(
    modifier: Modifier = Modifier,
    content: @Composable RowScope.() -> Unit,
) {
    Row(
        modifier
            .fillMaxWidth()
            .shadow(8.dp, RoundedCornerShape(24.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .background(Cream, RoundedCornerShape(24.dp))
            .border(1.dp, Line, RoundedCornerShape(24.dp))
            .padding(8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        content = content,
    )
}

/** Icon + big value + label stat block (bento cells, ribbons). */
@Composable
fun StatBlock(
    icon: Int,
    value: String,
    label: String,
    modifier: Modifier = Modifier,
    filled: Boolean = false,
    onClick: (() -> Unit)? = null,
) {
    Column(
        modifier
            .shadow(5.dp, RoundedCornerShape(20.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .clip(RoundedCornerShape(20.dp))
            .background(if (filled) Gold else Cream, RoundedCornerShape(20.dp))
            .then(if (filled) Modifier else Modifier.border(1.dp, Line, RoundedCornerShape(20.dp)))
            .then(if (onClick != null) Modifier.clickable(role = Role.Button) { onClick() } else Modifier)
            .padding(horizontal = 12.dp, vertical = 12.dp),
    ) {
        ClayIcon(icon, 36.dp)
        Spacer(Modifier.height(6.dp))
        Text(
            value,
            fontSize = 19.sp,
            fontWeight = FontWeight.Black,
            color = if (filled) OnGold else Ink,
            maxLines = 1,
        )
        Text(
            label,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (filled) OnGold.copy(alpha = 0.72f) else Muted,
            maxLines = 1,
        )
    }
}

/** Section title with an optional soft action at the end. */
@Composable
fun StageSection(
    title: String,
    modifier: Modifier = Modifier,
    actionText: String? = null,
    onAction: (() -> Unit)? = null,
) {
    Row(
        modifier.fillMaxWidth().padding(top = 16.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier
                .size(width = 6.dp, height = 18.dp)
                .background(Gold, CircleShape),
        )
        Spacer(Modifier.width(9.dp))
        Text(title, fontSize = 16.sp, fontWeight = FontWeight.Black, color = Ink)
        Spacer(Modifier.weight(1f))
        if (actionText != null) {
            Text(
                actionText,
                fontSize = 12.5.sp,
                fontWeight = FontWeight.ExtraBold,
                color = GoldDark,
                modifier = Modifier
                    .then(
                        if (onAction != null) {
                            Modifier.clickable(role = Role.Button) { onAction() }
                        } else {
                            Modifier
                        },
                    )
                    .padding(vertical = 14.dp, horizontal = 6.dp),
            )
        }
    }
}

/** Clay icon in a soft disc (never behind a yellow icon on gold). */
@Composable
fun IconDisc(
    icon: Int,
    modifier: Modifier = Modifier,
    disc: Dp = 48.dp,
    iconSize: Dp = 36.dp,
    fill: Color = GoldLight,
) {
    Box(
        modifier
            .size(disc)
            .background(fill, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        ClayIcon(icon, iconSize)
    }
}

/** Empty / finished stage: yellow arch, clay icon, sheet with the words. */
@Composable
fun EmptyStage(
    icon: Int,
    title: String,
    subtitle: String,
    modifier: Modifier = Modifier,
    actionText: String? = null,
    actionIcon: Int? = null,
    onAction: (() -> Unit)? = null,
) {
    Column(modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        ArchPanel {
            Column(
                Modifier.fillMaxWidth().padding(top = 24.dp, bottom = 40.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                ClayIcon(icon, 72.dp)
            }
        }
        StageSheet(Modifier.padding(horizontal = 10.dp).overlapUp(26.dp)) {
            Text(
                title,
                fontFamily = Lalezar,
                fontSize = 22.sp,
                lineHeight = 28.sp,
                color = Ink,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(6.dp))
            Text(
                subtitle,
                fontSize = 13.sp,
                lineHeight = 21.sp,
                color = Muted,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
            if (actionText != null && onAction != null) {
                Spacer(Modifier.height(14.dp))
                BigAction(
                    text = actionText,
                    onClick = onAction,
                    icon = actionIcon,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

/** Loading stage — clay icon over a soft disc, one calm line. */
@Composable
fun LoadingStage(icon: Int, text: String, modifier: Modifier = Modifier) {
    Box(
        modifier.fillMaxWidth().height(260.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            IconDisc(icon, disc = 88.dp, iconSize = 64.dp)
            Spacer(Modifier.height(12.dp))
            Text(text, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Muted)
            Spacer(Modifier.height(10.dp))
            // animated loading dots (Mohammad 2026-12-29): each dot pulses
            // in turn so every loading stage visibly moves
            val pulse = rememberInfiniteTransition(label = "loading-dots")
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                repeat(3) { i ->
                    val s by pulse.animateFloat(
                        initialValue = 0.65f,
                        targetValue = 1.25f,
                        animationSpec = infiniteRepeatable(
                            animation = tween(420, delayMillis = i * 140),
                            repeatMode = RepeatMode.Reverse,
                        ),
                        label = "dot-$i",
                    )
                    Box(
                        Modifier
                            .size(9.dp)
                            .graphicsLayer { scaleX = s; scaleY = s }
                            .background(Gold, CircleShape),
                    )
                }
            }
        }
    }
}

/** Full-screen centred column shell (scroll handled by the caller). */
@Composable
fun StageRoot(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxSize().stageBackground(),
        horizontalAlignment = Alignment.CenterHorizontally,
        content = content,
    )
}
