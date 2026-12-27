package com.kiaraen.app.ui.words

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kiaraen.app.R
import com.kiaraen.app.data.local.CollectionEntity
import com.kiaraen.app.data.local.normalizeFaText
import com.kiaraen.app.data.local.normalizeSearchQuery
import com.kiaraen.app.ui.common.LocalAppContainer
import com.kiaraen.app.ui.common.rememberUserId
import com.kiaraen.app.ui.kiara.ClayIcon
import com.kiaraen.app.ui.kiara.EmptyStage
import com.kiaraen.app.ui.kiara.KiaraLogotype
import com.kiaraen.app.ui.kiara.KickerPill
import com.kiaraen.app.ui.kiara.StageSection
import com.kiaraen.app.ui.kiara.SunnyHeader
import com.kiaraen.app.ui.kiara.faNum
import com.kiaraen.app.ui.kiara.stageBackground
import com.kiaraen.app.ui.kiara.stageColumn
import com.kiaraen.app.ui.theme.Baloo
import com.kiaraen.app.ui.theme.CardShadow
import com.kiaraen.app.ui.theme.Cream
import com.kiaraen.app.ui.theme.Gold
import com.kiaraen.app.ui.theme.GoldDark
import com.kiaraen.app.ui.theme.GoldLight
import com.kiaraen.app.ui.theme.Ink
import com.kiaraen.app.ui.theme.Line
import com.kiaraen.app.ui.theme.Muted
import com.kiaraen.app.ui.theme.OnGold
import com.kiaraen.app.ui.theme.TrackBrown
import kotlinx.coroutines.flow.flowOf

/**
 * تب «واژه‌ها» — from-scratch «کتابخانهٔ کشف» (2026-12-26): search dock,
 * a bento of shortcuts (saved / all collections / level help), my
 * collections on a horizontal shelf, discover as a staggered gallery,
 * and the CEFR levels as a connected path of nodes. Real data only.
 */
@Composable
fun WordsScreen(
    onOpenCollection: (Long) -> Unit,
    onOpenLevel: (String) -> Unit,
    onOpenColls: () -> Unit,
    onOpenSaved: () -> Unit = {},
    onOpenHelp: () -> Unit = {},
) {
    val container = LocalAppContainer.current
    val uid = rememberUserId()
    val contentDao = container.database.contentDao()
    val scope = rememberCoroutineScope()

    var query by remember { mutableStateOf("") }
    val collections by remember { contentDao.collections() }.collectAsState(initial = emptyList())
    val levels by remember { contentDao.levels() }.collectAsState(initial = emptyList())
    val searchResults by remember(query) {
        val pattern = normalizeSearchQuery(query)
        // A ZWNJ/diacritic-only query normalises to "" — LIKE '%' then
        // matched every word and every collection title contained "".
        if (pattern.isBlank()) flowOf(emptyList()) else contentDao.searchWords(pattern)
    }.collectAsState(initial = emptyList())
    val marked by remember { container.appPrefs.markedCollections }.collectAsState(initial = emptySet())
    val bookmarkCount by remember(uid) { container.database.progressDao().bookmarkCount(uid) }
        .collectAsState(initial = 0)
    val stats by remember(uid) { container.database.progressDao().stats(uid) }
        .collectAsState(initial = null)

    val markedIds = marked.mapNotNull { it.toLongOrNull() }.toSet()
    val myCollections = collections.filter { it.id in markedIds }.ifEmpty { collections.take(4) }
    val myIds = myCollections.take(4).map { it.id }.toSet()
    /* Discover excludes ALL marked collections, not just the first four
       shown on the shelf (marked #5+ used to reappear as "discover");
       myIds also covers the no-marks fallback shelf. */
    val discover = collections.filterNot { it.id in markedIds || it.id in myIds }

    Column(
        Modifier.fillMaxSize().stageBackground().verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.stageColumn().padding(horizontal = 20.dp)) {
            SunnyHeader(
                title = "واژه‌ها",
                subtitle = "کتابخانهٔ کشف تو؛ هر روز یه قفسهٔ تازه",
                kicker = "کتابخانه",
                icon = R.drawable.clay_books,
                trailing = { KiaraLogotype(size = 26.sp) },
            )

            // ── search dock ──
            Spacer(Modifier.height(14.dp))
            var focused by remember { mutableStateOf(false) }
            Row(
                Modifier
                    .fillMaxWidth()
                    .height(52.dp)
                    .shadow(8.dp, CircleShape, ambientColor = CardShadow, spotColor = CardShadow)
                    .background(Cream, CircleShape)
                    .border(1.5.dp, if (focused) Gold else Line, CircleShape)
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                ClayIcon(R.drawable.clay_search, 36.dp)
                Spacer(Modifier.width(10.dp))
                BasicTextField(
                    value = query,
                    onValueChange = { query = it },
                    singleLine = true,
                    textStyle = TextStyle(color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Medium),
                    cursorBrush = Brush.verticalGradient(listOf(Gold, Gold)),
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 42.dp)
                        .onFocusChanged { focused = it.isFocused },
                    decorationBox = { inner ->
                        Box(contentAlignment = Alignment.CenterStart) {
                            if (query.isEmpty()) {
                                Text("جست‌وجوی مجموعه‌ها و واژه‌ها", fontSize = 14.sp, color = Muted)
                            }
                            inner()
                        }
                    },
                )
                if (query.isNotEmpty()) {
                    Box(
                        Modifier
                            .size(38.dp)
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                                role = Role.Button,
                            ) { query = "" },
                        contentAlignment = Alignment.Center,
                    ) {
                        ClayIcon(R.drawable.clay_cross, 30.dp, desc = "پاک کردن")
                    }
                }
            }

            if (query.isNotBlank()) {
                val matchedCols = normalizeFaText(query).takeIf { it.isNotBlank() }
                    ?.let { q -> collections.filter { normalizeFaText(it.title).contains(q) } }
                    .orEmpty()
                if (matchedCols.isNotEmpty()) {
                    StageSection("مجموعه‌های پیدا شده")
                    matchedCols.take(6).forEach { col ->
                        val idx = collections.indexOfFirst { it.id == col.id }
                        CollectionTicket(col, topicCover(idx)) { onOpenCollection(col.id) }
                        Spacer(Modifier.height(10.dp))
                    }
                }
                StageSection("نتیجه برای «$query»")
                if (searchResults.isEmpty() && matchedCols.isEmpty()) {
                    EmptyStage(
                        icon = R.drawable.clay_search,
                        title = "چیزی پیدا نشد",
                        subtitle = "یه واژهٔ دیگه رو امتحان کن",
                    )
                } else {
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .shadow(7.dp, RoundedCornerShape(26.dp), ambientColor = CardShadow, spotColor = CardShadow)
                            .background(Cream, RoundedCornerShape(26.dp))
                            .border(1.dp, Line, RoundedCornerShape(26.dp))
                            .padding(horizontal = 16.dp, vertical = 6.dp),
                    ) {
                        searchResults.take(30).forEachIndexed { i, w ->
                            Row(
                                Modifier.fillMaxWidth().padding(vertical = 11.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                ClayIcon(R.drawable.clay_book, 34.dp)
                                Spacer(Modifier.width(11.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(w.word, fontSize = 16.sp, fontWeight = FontWeight.Black, color = Ink)
                                    Text(
                                        w.meaningFa ?: "",
                                        fontSize = 12.5.sp,
                                        color = Muted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                KickerPill(w.levelId)
                            }
                            if (i < searchResults.take(30).lastIndex) {
                                Box(Modifier.fillMaxWidth().height(1.dp).background(Line))
                            }
                        }
                    }
                }
                Spacer(Modifier.height(28.dp))
                return@Column
            }

            // ── shortcut bento: saved (gold) · all collections · level help ──
            Spacer(Modifier.height(18.dp))
            Row(
                Modifier.fillMaxWidth().height(144.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Column(
                    Modifier
                        .weight(1.25f)
                        .fillMaxSize()
                        .shadow(9.dp, RoundedCornerShape(28.dp), ambientColor = CardShadow, spotColor = CardShadow)
                        .clip(RoundedCornerShape(28.dp))
                        .background(Gold, RoundedCornerShape(28.dp))
                        .clickable(role = Role.Button) { onOpenSaved() }
                        .testTag("words_saved_shortcut")
                        .padding(16.dp),
                ) {
                    ClayIcon(R.drawable.clay_bookmark, 44.dp)
                    Spacer(Modifier.weight(1f))
                    Text(
                        "واژه‌های ذخیره‌شده",
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Black,
                        color = OnGold,
                    )
                    Text(
                        "${faNum(bookmarkCount)} واژه نشانک شده",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = OnGold.copy(alpha = 0.72f),
                    )
                }
                Column(
                    Modifier.weight(1f).fillMaxSize(),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    BentoTile(
                        icon = R.drawable.clay_folder,
                        title = "همه مجموعه‌ها",
                        subtitle = "${faNum(collections.size)} مجموعه",
                        modifier = Modifier.weight(1f),
                        onClick = onOpenColls,
                    )
                    BentoTile(
                        icon = R.drawable.clay_help,
                        title = "سطحت رو نمی‌دونی؟",
                        subtitle = "راهنمای انتخاب سطح",
                        modifier = Modifier.weight(1f),
                        onClick = onOpenHelp,
                    )
                }
            }

            // ── my collections shelf ──
            StageSection(
                "مجموعه‌های من",
                actionText = "دیدن همه",
                onAction = onOpenColls,
            )
            if (myCollections.isEmpty()) {
                Text(
                    "هنوز مجموعه‌ای نداری؛ از «کشف مجموعه‌ها» شروع کن",
                    fontSize = 13.sp,
                    color = Muted,
                )
            } else {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(bottom = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    myCollections.forEach { col ->
                        ShelfCard(
                            col = col,
                            coverRes = folderIconFor(
                                col.title,
                                collections.indexOfFirst { it.id == col.id },
                            ),
                        ) { onOpenCollection(col.id) }
                    }
                    // add tile at the end of the shelf
                    Column(
                        Modifier
                            .width(104.dp)
                            .height(144.dp)
                            .clip(RoundedCornerShape(26.dp))
                            .background(GoldLight, RoundedCornerShape(26.dp))
                            .border(1.5.dp, Gold, RoundedCornerShape(26.dp))
                            .clickable(role = Role.Button) { onOpenColls() }
                            .testTag("words_add_collection")
                            .padding(14.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        ClayIcon(R.drawable.clay_plus, 44.dp)
                        Spacer(Modifier.height(10.dp))
                        Text(
                            "افزودن مجموعه",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Black,
                            color = GoldDark,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
            }

            // ── discover gallery: one feature + staggered pairs ──
            StageSection("کشف مجموعه‌ها", actionText = "دیدن همه", onAction = onOpenColls)
            if (discover.isEmpty()) {
                Text("همه مجموعه‌ها توی قفسهٔ تو هستن", fontSize = 13.sp, color = Muted)
            } else {
                val feature = discover.first()
                FeatureCollection(
                    col = feature,
                    coverRes = topicCover(collections.indexOfFirst { it.id == feature.id }),
                ) { onOpenCollection(feature.id) }
                Spacer(Modifier.height(12.dp))
                discover.drop(1).chunked(2).forEachIndexed { rowIdx, pair ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .offset(y = if (rowIdx % 2 == 1) 10.dp else 0.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        pair.forEach { col ->
                            GalleryCard(
                                col = col,
                                coverRes = topicCover(collections.indexOfFirst { it.id == col.id }),
                                modifier = Modifier.weight(1f),
                            ) { onOpenCollection(col.id) }
                        }
                        if (pair.size == 1) Spacer(Modifier.weight(1f))
                    }
                    Spacer(Modifier.height(12.dp))
                }
            }

            // ── CEFR path ──
            StageSection("🪜 درس‌به‌درس")
            val learned = stats?.totalLearned ?: 0
            val current = currentCefr(learned)
            Row(verticalAlignment = Alignment.CenterVertically) {
                ClayIcon(R.drawable.clay_stairs, 36.dp)
                Spacer(Modifier.width(10.dp))
                Column {
                    Text(
                        "جلدها و یونیت‌های کتاب، مثل ربات",
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                        color = Ink,
                    )
                    Text(
                        "جلد فعلی تو: ${(learned / 600 + 1).coerceIn(1, 6)}",
                        fontSize = 12.sp,
                        color = Muted,
                    )
                }
            }
            Spacer(Modifier.height(18.dp))
            /* Pack v2 levels are the six book volumes (book1..book6) plus
               extra — A1..C2 ids do not exist, so the old tier path opened
               empty levels. Drive the path from the real level rows. */
            val tiers = levels.filter { it.id.startsWith("book") }
                .ifEmpty {
                    (1..6).map {
                        com.kiaraen.app.data.local.LevelEntity(
                            "book$it", "جلد ${faNum(it)}", it,
                        )
                    }
                }
            val currentBook = "book" + (learned / 600 + 1).coerceIn(1, 6)
            Box(Modifier.fillMaxWidth()) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 30.dp)
                        .offset(y = 29.dp)
                        .height(6.dp)
                        .background(TrackBrown, CircleShape),
                )
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    tiers.forEach { tier ->
                        val id = tier.id
                        val isCurrent = id == currentBook
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier.clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                                role = Role.Button,
                            ) { onOpenLevel(id) },
                        ) {
                            Box(
                                Modifier
                                    .size(if (isCurrent) 64.dp else 54.dp)
                                    .shadow(
                                        7.dp, CircleShape,
                                        ambientColor = CardShadow, spotColor = CardShadow,
                                    )
                                    .background(if (isCurrent) Gold else Cream, CircleShape)
                                    .border(1.5.dp, if (isCurrent) Gold else Line, CircleShape),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    faNum(id.removePrefix("book").toIntOrNull() ?: 0),
                                    fontFamily = Baloo,
                                    fontSize = if (isCurrent) 19.sp else 16.sp,
                                    fontWeight = FontWeight.Black,
                                    color = if (isCurrent) OnGold else Ink,
                                )
                            }
                            Spacer(Modifier.height(7.dp))
                            Text(
                                tier.title.substringBefore("·", tier.title).trim(),
                                fontSize = 10.5.sp,
                                fontWeight = if (isCurrent) FontWeight.Black else FontWeight.SemiBold,
                                color = if (isCurrent) GoldDark else Muted,
                            )
                        }
                    }
                }
            }
            Spacer(Modifier.height(30.dp))
        }
    }
}


/** Small white bento tile with a clay icon. */
@Composable
private fun BentoTile(
    icon: Int,
    title: String,
    subtitle: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Row(
        modifier
            .fillMaxWidth()
            .shadow(7.dp, RoundedCornerShape(26.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .clip(RoundedCornerShape(26.dp))
            .background(Cream, RoundedCornerShape(26.dp))
            .border(1.dp, Line, RoundedCornerShape(26.dp))
            .clickable(role = Role.Button) { onClick() }
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ClayIcon(icon, 40.dp)
        Spacer(Modifier.width(11.dp))
        Column(Modifier.weight(1f)) {
            Text(
                title,
                fontSize = 14.5.sp,
                fontWeight = FontWeight.Black,
                color = Ink,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(subtitle, fontSize = 11.5.sp, color = Muted, maxLines = 1)
        }
    }
}

/** Shelf card — cover standing on a soft disc, title + count below. */
@Composable
private fun ShelfCard(col: CollectionEntity, coverRes: Int, onClick: () -> Unit) {
    val container = LocalAppContainer.current
    val size by remember(col.id) { container.database.contentDao().collectionSize(col.id) }
        .collectAsState(initial = 0)
    Column(
        Modifier
            .width(128.dp)
            .height(144.dp)
            .shadow(7.dp, RoundedCornerShape(26.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .clip(RoundedCornerShape(26.dp))
            .background(Cream, RoundedCornerShape(26.dp))
            .border(1.dp, Line, RoundedCornerShape(26.dp))
            .clickable(role = Role.Button) { onClick() }
            .padding(14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier
                .size(64.dp)
                .background(GoldLight, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                painterResource(coverRes),
                contentDescription = null,
                modifier = Modifier.size(46.dp),
                contentScale = ContentScale.Fit,
            )
        }
        Spacer(Modifier.height(10.dp))
        Text(
            col.title,
            fontSize = 14.sp,
            fontWeight = FontWeight.Black,
            color = Ink,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.weight(1f))
        KickerPill("${faNum(size)} واژه")
    }
}

/** Wide feature card for the first discover collection. */
@Composable
private fun FeatureCollection(col: CollectionEntity, coverRes: Int, onClick: () -> Unit) {
    val container = LocalAppContainer.current
    val size by remember(col.id) { container.database.contentDao().collectionSize(col.id) }
        .collectAsState(initial = 0)
    Row(
        Modifier
            .fillMaxWidth()
            .shadow(8.dp, RoundedCornerShape(28.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .clip(RoundedCornerShape(28.dp))
            .background(Gold, RoundedCornerShape(28.dp))
            .clickable(role = Role.Button) { onClick() }
            .padding(horizontal = 18.dp, vertical = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            KickerPill("پیشنهاد کیارا", onGold = true)
            Spacer(Modifier.height(9.dp))
            Text(
                col.title,
                fontSize = 18.sp,
                fontWeight = FontWeight.Black,
                color = OnGold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                "${faNum(size)} واژه برای ${shortPurpose(col.title)}",
                fontSize = 12.5.sp,
                fontWeight = FontWeight.Bold,
                color = OnGold.copy(alpha = 0.72f),
            )
        }
        Spacer(Modifier.width(12.dp))
        Image(
            painterResource(coverRes),
            contentDescription = null,
            modifier = Modifier.size(78.dp),
            contentScale = ContentScale.Fit,
        )
    }
}

/** Gallery card — cover on top, title and purpose underneath. */
@Composable
private fun GalleryCard(
    col: CollectionEntity,
    coverRes: Int,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val container = LocalAppContainer.current
    val size by remember(col.id) { container.database.contentDao().collectionSize(col.id) }
        .collectAsState(initial = 0)
    Column(
        modifier
            .shadow(7.dp, RoundedCornerShape(26.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .clip(RoundedCornerShape(26.dp))
            .background(Cream, RoundedCornerShape(26.dp))
            .border(1.dp, Line, RoundedCornerShape(26.dp))
            .clickable(role = Role.Button) { onClick() }
            .padding(14.dp),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .height(76.dp)
                .background(GoldLight, RoundedCornerShape(20.dp)),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                painterResource(coverRes),
                contentDescription = null,
                modifier = Modifier.size(62.dp),
                contentScale = ContentScale.Fit,
            )
        }
        Spacer(Modifier.height(11.dp))
        Text(
            col.title,
            fontSize = 15.sp,
            fontWeight = FontWeight.Black,
            color = Ink,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            "${faNum(size)} واژه · ${shortPurpose(col.title)}",
            fontSize = 11.5.sp,
            color = Muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** Search-result collection ticket. */
@Composable
private fun CollectionTicket(col: CollectionEntity, coverRes: Int, onClick: () -> Unit) {
    val container = LocalAppContainer.current
    val size by remember(col.id) { container.database.contentDao().collectionSize(col.id) }
        .collectAsState(initial = 0)
    Row(
        Modifier
            .fillMaxWidth()
            .shadow(6.dp, RoundedCornerShape(24.dp), ambientColor = CardShadow, spotColor = CardShadow)
            .clip(RoundedCornerShape(24.dp))
            .background(Cream, RoundedCornerShape(24.dp))
            .border(1.dp, Line, RoundedCornerShape(24.dp))
            .clickable(role = Role.Button) { onClick() }
            .padding(horizontal = 14.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Image(
            painterResource(coverRes),
            contentDescription = null,
            modifier = Modifier.size(54.dp),
            contentScale = ContentScale.Fit,
        )
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(col.title, fontSize = 16.sp, fontWeight = FontWeight.Black, color = Ink)
            Text("${faNum(size)} واژه", fontSize = 12.sp, color = Muted)
        }
        ClayIcon(R.drawable.clay_arrow_back, 24.dp)
    }
}

/** «۸۰ واژه برای دانلود خرید گزار» is awkward — a soft purpose line per title. */
internal fun shortPurpose(title: String): String = when {
    title.contains("سفر") -> "سفر کردن"
    title.contains("مکالمه") || title.contains("روزمره") -> "صحبت‌های هر روز"
    title.contains("خانه") -> "زندگی روزمره"
    title.contains("خرید") -> "بازار و فروشگاه"
    title.contains("سلامت") -> "مطب و داروخانه"
    title.contains("آموزش") -> "مدرسه و دانشگاه"
    title.contains("کار") -> "محیط کار"
    title.contains("غذا") -> "رستوران و کافه"
    else -> "گسترش دایره لغت"
}

/** آیکون قفسه بر اساس موضوع (سفر/مکالمه/کار/غذا) با پشتوانهٔ کاورهای clay. */
internal fun folderIconFor(title: String, index: Int): Int = when {
    title.contains("سفر") -> R.drawable.clay_globe
    title.contains("مکالمه") || title.contains("روزمره") -> R.drawable.clay_chat
    title.contains("کار") -> R.drawable.clay_briefcase
    title.contains("غذا") -> R.drawable.clay_food
    else -> topicCover(index)
}

/** سطح فعلی بر پایهٔ تعداد واژه‌های آموخته‌شده (نگاشت واقعی به CEFR). */
internal fun currentCefr(learned: Int): String = when {
    learned < 60 -> "A1"
    learned < 140 -> "A2"
    learned < 260 -> "B1"
    learned < 420 -> "B2"
    learned < 620 -> "C1"
    else -> "C2"
}

/** A1/B1/C1 sit on the golden book, A2/B2/C2 on the ivory one (approved map). */
internal fun isGoldLevel(id: String): Boolean = when (id) {
    "A1", "B1", "C1" -> true
    else -> false
}

/** 16 topic-book covers in collection order (wraps safely beyond 16). */
internal fun topicCover(index: Int): Int = when {
    index < 0 -> R.drawable.clay_topic_01
    else -> TOPIC_RES[index % TOPIC_RES.size]
}

/** Public alias — the «همه مجموعه‌ها» grid reuses the same mapping. */
fun topicCoverRes(index: Int): Int = topicCover(index)

private val TOPIC_RES = listOf(
    R.drawable.clay_topic_01, R.drawable.clay_topic_02, R.drawable.clay_topic_03, R.drawable.clay_topic_04,
    R.drawable.clay_topic_05, R.drawable.clay_topic_06, R.drawable.clay_topic_07, R.drawable.clay_topic_08,
    R.drawable.clay_topic_09, R.drawable.clay_topic_10, R.drawable.clay_topic_11, R.drawable.clay_topic_12,
    R.drawable.clay_topic_13, R.drawable.clay_topic_14, R.drawable.clay_topic_15, R.drawable.clay_topic_16,
)
