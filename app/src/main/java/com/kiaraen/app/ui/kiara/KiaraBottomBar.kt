package com.kiaraen.app.ui.kiara

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R

data class KiaraTab(
    val route: String,
    val label: String,
    /** Soft 3D clay icon drawable (no faces), same set as the WebView. */
    val icon: Int,
)

/**
 * The four tabs — soft 3D clay icons (approved 2026-12-26), mirroring the
 * WebView nav in web/kiara-home.js (NAV) + kiara-home.css (.nitem/.kclay):
 * home / book / trophy / mascot-profile, full colour on a soft-yellow pill
 * when active, muted clay (desaturated) + grey #9A9587 label when not.
 */
val KIARA_TABS = listOf(
    KiaraTab("home", "خانه", R.drawable.clay_home),
    KiaraTab("words", "واژه‌ها", R.drawable.clay_book),
    KiaraTab("progress", "پیشرفت", R.drawable.clay_trophy),
    KiaraTab("profile", "من", R.drawable.clay_profile),
)

private val NavGrey = Color(0xFF8A8578)
private val NavActive = Color(0xFFD99A00)

/** White floating bar (dark: #232019), border #F3EEDF, soft shadow. */
@Composable
fun KiaraBottomBar(
    currentRoute: String?,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val dark = isSystemInDarkTheme()
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp)
            .shadow(
                elevation = 8.dp,
                shape = RoundedCornerShape(22.dp),
                ambientColor = Color(0x1A786946),
                spotColor = Color(0x1A786946),
            )
            .background(if (dark) Color(0xFF232019) else Color.White, RoundedCornerShape(22.dp))
            .border(
                1.dp,
                if (dark) Color(0xFF35301F) else Color(0xFFF3EEDF),
                RoundedCornerShape(22.dp),
            )
            .padding(horizontal = 8.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        KIARA_TABS.forEach { tab ->
            TabItem(
                tab = tab,
                selected = currentRoute?.startsWith(tab.route) == true,
                dark = dark,
                onClick = { onSelect(tab.route) },
                modifier = Modifier.testTag("tab_${tab.route}"),
            )
        }
    }
}

@Composable
private fun RowScope.TabItem(
    tab: KiaraTab,
    selected: Boolean,
    dark: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val interaction = remember { MutableInteractionSource() }
    val inactive = if (dark) Color(0xFFA79E8C) else NavGrey
    val active = if (dark) Color(0xFFFFC400) else NavActive
    Column(
        modifier = modifier
            .weight(1f)
            .kiaraPressScale(interaction, 0.92f)
            .selectable(
                selected = selected,
                interactionSource = interaction,
                indication = null,
                role = Role.Tab,
            ) { onClick() }
            .padding(vertical = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier
                .background(
                    if (selected) {
                        if (dark) Color(0xFF33290E) else Color(0xFFFFF3D6)
                    } else {
                        Color.Transparent
                    },
                    RoundedCornerShape(999.dp),
                )
                .padding(horizontal = 16.dp, vertical = 4.dp),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                painterResource(tab.icon),
                contentDescription = null,
                modifier = Modifier.size(40.dp),
                contentScale = ContentScale.Fit,
                alpha = if (selected) 1f else 0.8f,
                colorFilter = if (selected) {
                    null
                } else {
                    ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0.5f) })
                },
            )
        }
        Spacer(Modifier.height(3.dp))
        Text(
            tab.label,
            fontSize = 12.5.sp,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
            fontWeight = if (selected) FontWeight.ExtraBold else FontWeight.SemiBold,
            color = if (selected) active else inactive,
            maxLines = 1,
        )
    }
}
