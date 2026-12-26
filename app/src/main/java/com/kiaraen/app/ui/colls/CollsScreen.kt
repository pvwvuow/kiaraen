package com.kiaraen.app.ui.colls

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.ui.common.LocalAppContainer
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
import com.kiaraen.app.ui.theme.OnGold
import kotlinx.coroutines.launch

/**
 * همه مجموعه‌ها — from-scratch gallery (2026-12-26): a staggered
 * two-column wall of topic covers; tap a card to open it, tap its
 * bookmark to mark/unmark «مجموعه‌های من» (gold ribbon + ring), the
 * header counter updates live.
 */
@Composable
fun CollsScreen(
    onBack: () -> Unit,
    onOpenCollection: (Long) -> Unit,
) {
    val container = LocalAppContainer.current
    val collections by remember { container.database.contentDao().collections() }
        .collectAsState(initial = emptyList())
    val marked by remember { container.appPrefs.markedCollections }.collectAsState(initial = emptySet())

    Column(
        Modifier.fillMaxSize().stageBackground(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = "همه مجموعه‌ها",
                subtitle = "روی نشانک هر مجموعه بزن تا بره تو «مجموعه‌های من»",
                kicker = "گالری موضوع‌ها",
                icon = R.drawable.clay_folder,
                onBack = onBack,
                trailing = { KickerPill("${faNum(marked.size)} نشان‌شده") },
            )
            Spacer(Modifier.height(12.dp))

            if (collections.isEmpty()) {
                EmptyStage(
                    icon = R.drawable.clay_book,
                    title = "هنوز مجموعه‌ای نیست",
                    subtitle = "داره بارگذاری می‌شه… اگه نیومد، اپ رو دوباره باز کن",
                )
            }
            LazyVerticalGrid(
                columns = GridCells.Fixed(2),
                modifier = Modifier.fillMaxSize(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
                contentPadding = PaddingValues(bottom = 30.dp, top = 2.dp),
            ) {
                items(collections, key = { it.id }) { col ->
                    val isMarked = col.id.toString() in marked
                    val idx = collections.indexOfFirst { it.id == col.id }
                    CollCard(
                        title = col.title,
                        coverRes = com.kiaraen.app.ui.words.topicCoverRes(idx),
                        marked = isMarked,
                        tall = idx % 2 == 0,
                        onToggle = {
                            container.writeScope.launch { runCatching { container.appPrefs.toggleMarkedCollection(col.id) } }
                        },
                        onOpen = { onOpenCollection(col.id) },
                    )
                }
            }
        }
    }
}


/** Gallery card: cover on a soft stage, bookmark ribbon, title + count. */
@Composable
private fun CollCard(
    title: String,
    coverRes: Int,
    marked: Boolean,
    tall: Boolean,
    onToggle: () -> Unit,
    onOpen: () -> Unit,
) {
    Box(
        Modifier
            .fillMaxWidth()
            .offset(y = if (tall) 0.dp else 8.dp)
            .shadow(7.dp, RoundedCornerShape(26.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .clip(RoundedCornerShape(26.dp))
            .background(Cream, RoundedCornerShape(26.dp))
            .border(
                if (marked) 2.5.dp else 1.dp,
                if (marked) Gold else Line,
                RoundedCornerShape(26.dp),
            )
            .clickable(role = Role.Button) { onOpen() }
            .padding(13.dp),
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(if (tall) 100.dp else 88.dp)
                    .background(GoldLight, RoundedCornerShape(20.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Image(
                    painterResource(coverRes),
                    contentDescription = null,
                    modifier = Modifier.size(if (tall) 104.dp else 92.dp),
                    contentScale = ContentScale.Fit,
                )
            }
            Spacer(Modifier.height(11.dp))
            Text(
                title,
                fontSize = 15.sp,
                fontWeight = FontWeight.Black,
                color = Ink,
                textAlign = TextAlign.Center,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(5.dp))
            CellCount(title = title)
            if (marked) {
                Spacer(Modifier.height(9.dp))
                Row(
                    Modifier
                        .background(Gold, CircleShape)
                        .padding(horizontal = 12.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ClayIcon(R.drawable.clay_check, 20.dp)
                    Spacer(Modifier.width(5.dp))
                    Text(
                        "تو قفسهٔ منه",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = OnGold,
                    )
                }
            }
        }
        // bookmark toggle — clay ribbon, faded until marked
        Box(
            Modifier
                .align(Alignment.TopStart)
                .size(44.dp)
                .background(Cream, CircleShape)
                .border(1.dp, Line, CircleShape)
                .toggleable(value = marked, role = Role.Checkbox) { onToggle() }
                .semantics { contentDescription = "نشان کردن" },
            contentAlignment = Alignment.Center,
        ) {
            Image(
                painterResource(R.drawable.clay_bookmark),
                contentDescription = null,
                modifier = Modifier
                    .size(24.dp)
                    .alpha(if (marked) 1f else 0.35f),
            )
        }
    }
}

/** Per-cell word count (Room flow is cheap; 16 collectors are fine). */
@Composable
private fun CellCount(title: String, modifier: Modifier = Modifier) {
    val container = LocalAppContainer.current
    val collections by remember { container.database.contentDao().collections() }
        .collectAsState(initial = emptyList())
    val id = collections.firstOrNull { it.title == title }?.id ?: return
    val size by remember(id) { container.database.contentDao().collectionSize(id) }
        .collectAsState(initial = 0)
    Text(
        "${faNum(size)} واژه",
        fontSize = 10.sp,
        color = Muted,
        modifier = modifier,
    )
}
