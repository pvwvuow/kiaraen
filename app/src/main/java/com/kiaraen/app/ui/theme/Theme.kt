package com.kiaraen.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R

/*
 * Kiara design system — the approved home palette (2026-12-26) for EVERY
 * Compose screen: vivid yellow #FECE01 + white, clean and spacious, soft
 * 3D clay icons (drawable/clay_*.png, no faces), mascot brown hair/yellow
 * hoodie. Light: bg #FFFEF9, white cards, border #F3EEDF, soft shadow.
 * Dark equivalent (same as HomeScreen/BottomBar): bg #161411, card
 * #232019, border #35301F, ink #F5EFE2, muted #A79E8C, soft #33290E.
 *
 * Surface/text tokens below flip with [KiaraTheme] via snapshot state, so
 * the many screens that read Ink/Cream/Paper directly follow the system
 * theme exactly like the home screen already did. Anything drawn ON the
 * vivid yellow must use the fixed [OnGold], never [Ink] (Ink is near-white
 * in dark mode).
 */
internal val KiaraDarkState = mutableStateOf(false)

/** True while the dark equivalent palette is active. */
val KiaraDark: Boolean get() = KiaraDarkState.value

/** Vivid Kiara yellow — primary everywhere, always with [OnGold] text. */
val Gold = Color(0xFFFECE01)
/** Fixed dark text/icon colour on top of [Gold] (both themes). */
val OnGold = Color(0xFF1C1A17)
/** Amber accent text on a card (light) / bright gold text (dark). */
val GoldDark: Color get() = if (KiaraDark) Color(0xFFFFC400) else Color(0xFFD99A00)
/** Card surface: white (light) / warm charcoal (dark). */
val Cream: Color get() = if (KiaraDark) Color(0xFF232019) else Color.White
/** Page background: #FFFEF9 (light) / #161411 (dark). */
val Paper: Color get() = if (KiaraDark) Color(0xFF161411) else Color(0xFFFFFEF9)
/** Primary text. */
val Ink: Color get() = if (KiaraDark) Color(0xFFF5EFE2) else Color(0xFF1C1A17)
/** Secondary text. */
val Muted: Color get() = if (KiaraDark) Color(0xFFA79E8C) else Color(0xFF8A8578)
/** Card border / hairline: #F3EEDF (light) / #35301F (dark). */
val Line: Color get() = if (KiaraDark) Color(0xFF35301F) else Color(0xFFF3EEDF)

/** Hard base under the vivid clay button (کف دکمه پف‌دار). */
val GoldShade = Color(0xFFD99A00)
/** Soft-yellow fill (chips, icon discs, selected soft states). */
val GoldLight: Color get() = if (KiaraDark) Color(0xFF33290E) else Color(0xFFFFF3D6)
/** Card fill — white in light, warm charcoal in dark (same as [Cream]). */
val CardCream: Color get() = Cream
/** Progress-bar track. */
val TrackBrown: Color get() = if (KiaraDark) Color(0xFF35301F) else Color(0xFFF1EAD6)
/** Legacy charcoal surface (kept only where a dark element is intended). */
val Charcoal = Color(0xFF3A362F)
/** Charcoal pressed base. */
val CharcoalShade = Color(0xFF232019)
/** Unselected chip / switch-off track. */
val IceCream: Color get() = if (KiaraDark) Color(0xFF35301F) else Color(0xFFF1EAD6)
/** Destructive row text. */
val Danger = Color(0xFFB3261E)
/** Soft warm shadow colour shared by every white card. */
val CardShadow = Color(0x12786946)

/** Vivid capsule fill for progress tubes (home bar is the solid [Gold]). */
val CapsuleGradient = Brush.verticalGradient(
    listOf(Color(0xFFFFE45C), Color(0xFFFECE01), Color(0xFFF5B301)),
)
/** Secondary outline-button text. */
val OutlineInk: Color get() = if (KiaraDark) Color(0xFFA79E8C) else Color(0xFF8D8779)

// Explicit hex (never the flipping tokens): these schemes are built once.
private val LightColors = lightColorScheme(
    primary = Color(0xFFFECE01),
    onPrimary = Color(0xFF1C1A17),
    primaryContainer = Color(0xFFFFF3D6),
    onPrimaryContainer = Color(0xFF1C1A17),
    secondary = Color(0xFFD99A00),
    onSecondary = Color(0xFF1C1A17),
    background = Color(0xFFFFFEF9),
    onBackground = Color(0xFF1C1A17),
    surface = Color.White,
    onSurface = Color(0xFF1C1A17),
    surfaceVariant = Color(0xFFF1EAD6),
    onSurfaceVariant = Color(0xFF8A8578),
    outline = Color(0xFFF3EEDF),
    outlineVariant = Color(0xFFF3EEDF),
    error = Color(0xFFB3261E),
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFFFECE01),
    onPrimary = Color(0xFF1C1A17),
    primaryContainer = Color(0xFF33290E),
    onPrimaryContainer = Color(0xFFFFD34D),
    secondary = Color(0xFFFFC400),
    onSecondary = Color(0xFF1C1A17),
    background = Color(0xFF161411),
    onBackground = Color(0xFFF5EFE2),
    surface = Color(0xFF232019),
    onSurface = Color(0xFFF5EFE2),
    surfaceVariant = Color(0xFF35301F),
    onSurfaceVariant = Color(0xFFA79E8C),
    outline = Color(0xFF35301F),
    outlineVariant = Color(0xFF35301F),
    error = Color(0xFFFFB4A8),
)

/** Estedad — the approved Persian UI face (static instances pinned from the VF). */
val Estedad = FontFamily(
    Font(R.font.estedad_regular, FontWeight.Normal),
    Font(R.font.estedad_medium, FontWeight.Medium),
    Font(R.font.estedad_semibold, FontWeight.SemiBold),
    Font(R.font.estedad_bold, FontWeight.Bold),
    Font(R.font.estedad_black, FontWeight.Black),
)

/** Baloo 2 ExtraBold — only for the Latin «kiara» logotype. */
val Baloo = FontFamily(Font(R.font.baloo2_800, FontWeight.Black))

/**
 * Lalezar — the approved display face for the big friendly headlines
 * (یه قدم جلوتر…، وقت مرور رسیده، تیترهای پیشرفت). Single weight (400).
 */
val Lalezar = FontFamily(Font(R.font.lalezar_regular, FontWeight.Normal))

private val KiaraTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = Estedad, fontWeight = FontWeight.Black, fontSize = 30.sp, lineHeight = 40.sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = Estedad, fontWeight = FontWeight.Black, fontSize = 24.sp, lineHeight = 34.sp,
    ),
    headlineSmall = TextStyle(
        fontFamily = Estedad, fontWeight = FontWeight.Bold, fontSize = 20.sp, lineHeight = 30.sp,
    ),
    titleLarge = TextStyle(
        fontFamily = Estedad, fontWeight = FontWeight.Black, fontSize = 18.sp, lineHeight = 28.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = Estedad, fontWeight = FontWeight.Bold, fontSize = 16.sp, lineHeight = 24.sp,
    ),
    titleSmall = TextStyle(
        fontFamily = Estedad, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, lineHeight = 20.sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = Estedad, fontWeight = FontWeight.Normal, fontSize = 15.sp, lineHeight = 24.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = Estedad, fontWeight = FontWeight.Normal, fontSize = 13.sp, lineHeight = 20.sp,
    ),
    bodySmall = TextStyle(
        fontFamily = Estedad, fontWeight = FontWeight.Normal, fontSize = 11.sp, lineHeight = 16.sp,
    ),
    labelLarge = TextStyle(
        fontFamily = Estedad, fontWeight = FontWeight.Bold, fontSize = 14.sp, lineHeight = 20.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = Estedad, fontWeight = FontWeight.Medium, fontSize = 12.sp, lineHeight = 16.sp,
    ),
    labelSmall = TextStyle(
        fontFamily = Estedad, fontWeight = FontWeight.Medium, fontSize = 10.sp, lineHeight = 14.sp,
    ),
)

/**
 * Follows the system theme like the approved home + bottom bar already
 * did: light #FFFEF9/white, dark #161411/#232019. Writing the state
 * before [content] composes means token readers below see the right
 * palette in the same frame (no light flash on a dark phone).
 */
@Composable
fun KiaraTheme(darkTheme: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    KiaraDarkState.value = darkTheme
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        typography = KiaraTypography,
        content = content,
    )
}
