package com.iptvstreamer.tv.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.Crossfade
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.iptvstreamer.tv.TvTab
import com.iptvstreamer.tv.TvUiState
import com.iptvstreamer.tv.data.ApiClient
import com.iptvstreamer.tv.data.HealthResponse
import com.iptvstreamer.tv.data.MediaItemDto

@Composable
fun HomeScreen(
    state: TvUiState,
    api: ApiClient,
    onSelectTab: (TvTab) -> Unit,
    onSelectCategory: (String) -> Unit,
    onSearch: (String) -> Unit,
    onOpenItem: (MediaItemDto) -> Unit,
    onToggleFavorite: (MediaItemDto) -> Unit,
    onConnectServer: (String, (Result<HealthResponse>) -> Unit) -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(TunerColors.Bg),
    ) {
        Row(modifier = Modifier.fillMaxSize()) {
            // Minimal 10-foot Left Rail — focusing a tab immediately switches its page
            Column(
                modifier = Modifier
                    .width(196.dp)
                    .fillMaxHeight()
                    .background(TunerColors.Surface)
                    .padding(horizontal = 14.dp, vertical = 24.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                ) {
                    Icon(Icons.Default.LiveTv, contentDescription = null, tint = TunerColors.Accent, modifier = Modifier.size(22.dp))
                    Text("Tuner", color = TunerColors.Ink, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                }

                Spacer(Modifier.height(8.dp))

                NavRailItem(TvTab.LIVE, Icons.Default.LiveTv, state.activeTab == TvTab.LIVE) { onSelectTab(TvTab.LIVE) }
                NavRailItem(TvTab.VOD, Icons.Default.Movie, state.activeTab == TvTab.VOD) { onSelectTab(TvTab.VOD) }
                NavRailItem(TvTab.SERIES, Icons.Default.Tv, state.activeTab == TvTab.SERIES) { onSelectTab(TvTab.SERIES) }
                NavRailItem(TvTab.SAVED, Icons.Default.Bookmarks, state.activeTab == TvTab.SAVED) { onSelectTab(TvTab.SAVED) }

                Spacer(Modifier.weight(1f))

                NavRailItem(TvTab.SERVER, Icons.Default.Settings, state.activeTab == TvTab.SERVER) { onSelectTab(TvTab.SERVER) }
            }

            // Main Content Area
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight(),
            ) {
                when (state.activeTab) {
                    TvTab.SERVER -> SetupScreen(
                        initialUrl = state.serverUrl,
                        onConnect = onConnectServer,
                    )

                    TvTab.SAVED -> SavedContent(
                        state = state,
                        api = api,
                        onOpenItem = onOpenItem,
                        onToggleFavorite = onToggleFavorite,
                    )

                    TvTab.LIVE, TvTab.VOD, TvTab.SERIES -> BrowseContent(
                        state = state,
                        api = api,
                        onSelectCategory = onSelectCategory,
                        onSearch = onSearch,
                        onOpenItem = onOpenItem,
                        onToggleFavorite = onToggleFavorite,
                    )
                }

                // Smooth skeleton overlay while fetching series episodes
                if (state.seriesLoading) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color(0xB80B0C0F)),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(color = TunerColors.Accent)
                    }
                }
            }
        }

        // Transient favorite confirmation pill
        AnimatedVisibility(
            visible = state.toastMessage != null,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 26.dp),
        ) {
            state.toastMessage?.let { msg ->
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(TunerColors.SurfaceRaised)
                        .border(1.dp, TunerColors.Accent.copy(alpha = 0.55f), RoundedCornerShape(999.dp))
                        .padding(horizontal = 20.dp, vertical = 10.dp),
                ) {
                    Text(
                        text = msg,
                        color = TunerColors.Ink,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }
        }
    }
}

@Composable
private fun NavRailItem(
    tab: TvTab,
    icon: ImageVector,
    selected: Boolean,
    onSelect: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .tvSelectable(
                selected = selected,
                radius = 8.dp,
                onFocused = { if (!selected) onSelect() },
                onClick = onSelect,
            )
            .padding(horizontal = 12.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (selected) TunerColors.Accent else TunerColors.InkMuted,
            modifier = Modifier.size(20.dp),
        )
        Text(
            text = tab.label,
            color = if (selected) TunerColors.Accent else TunerColors.Ink,
            fontSize = 15.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
        )
    }
}

@Composable
private fun BrowseContent(
    state: TvUiState,
    api: ApiClient,
    onSelectCategory: (String) -> Unit,
    onSearch: (String) -> Unit,
    onOpenItem: (MediaItemDto) -> Unit,
    onToggleFavorite: (MediaItemDto) -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 28.dp, vertical = 22.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                text = state.activeTab.label,
                color = TunerColors.Ink,
                fontSize = 24.sp,
                fontWeight = FontWeight.SemiBold,
            )
            if (!state.loading || state.totalItems > 0) {
                Text(
                    text = "${state.totalItems}",
                    color = TunerColors.InkMuted,
                    fontSize = 15.sp,
                )
            }
            Text(
                text = "Hold OK to favorite",
                color = TunerColors.InkMuted.copy(alpha = 0.8f),
                fontSize = 12.sp,
            )
            Spacer(Modifier.weight(1f))
            OutlinedTextField(
                value = state.searchQuery,
                onValueChange = onSearch,
                placeholder = { Text("Search…", fontSize = 14.sp) },
                singleLine = true,
                modifier = Modifier.width(270.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = TunerColors.Accent,
                    unfocusedBorderColor = TunerColors.Border,
                    focusedTextColor = TunerColors.Ink,
                    unfocusedTextColor = TunerColors.Ink,
                ),
            )
        }

        // Category Chips (or compact skeleton chips while switching tabs)
        if (state.loading && state.categories.isEmpty()) {
            CategoryChipSkeletonRow()
        } else {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                item(key = "all") {
                    CategoryChip(
                        label = "All",
                        selected = state.selectedCategoryId == "all",
                        onClick = { onSelectCategory("all") },
                    )
                }
                items(state.categories, key = { it.id }) { cat ->
                    CategoryChip(
                        label = if (cat.pinned == 1) "★ ${cat.name}" else cat.name,
                        selected = state.selectedCategoryId == cat.id,
                        onClick = { onSelectCategory(cat.id) },
                    )
                }
            }
        }

        state.error?.let { err ->
            Text(err, color = TunerColors.Err, fontSize = 14.sp)
        }

        val showSkeleton = state.loading && state.items.isEmpty()
        Crossfade(
            targetState = showSkeleton,
            modifier = Modifier.weight(1f),
            label = "browseLoad",
        ) { isSkeleton ->
            when {
                isSkeleton -> {
                    if (state.activeTab == TvTab.LIVE) {
                        LiveSkeletonList()
                    } else {
                        PosterSkeletonGrid()
                    }
                }
                state.items.isEmpty() -> {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Text("No items match this filter.", color = TunerColors.InkMuted, fontSize = 16.sp)
                    }
                }
                state.activeTab == TvTab.LIVE -> {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        items(state.items, key = { it.id }) { ch ->
                            LiveChannelRow(
                                item = ch,
                                imageUrl = api.buildImageUrl(ch.icon),
                                onClick = { onOpenItem(ch) },
                                onLongClick = { onToggleFavorite(ch) },
                            )
                        }
                    }
                }
                else -> {
                    LazyVerticalGrid(
                        columns = GridCells.Adaptive(minSize = 152.dp),
                        modifier = Modifier.fillMaxSize(),
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        items(state.items, key = { it.id }) { item ->
                            PosterCard(
                                item = item,
                                imageUrl = api.buildImageUrl(item.icon),
                                onClick = { onOpenItem(item) },
                                onLongClick = { onToggleFavorite(item) },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CategoryChipSkeletonRow() {
    val pulse = rememberSkeletonColor()
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf(64.dp, 118.dp, 96.dp, 132.dp, 108.dp).forEach { w ->
            Box(
                modifier = Modifier
                    .width(w)
                    .height(34.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(pulse),
            )
        }
    }
}

@Composable
private fun LiveSkeletonList() {
    val pulse = rememberSkeletonColor()
    Column(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        repeat(9) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(TunerColors.Surface)
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(42.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .background(pulse),
                )
                Column(verticalArrangement = Arrangement.spacedBy(7.dp), modifier = Modifier.weight(1f)) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(0.38f)
                            .height(14.dp)
                            .clip(RoundedCornerShape(4.dp))
                            .background(pulse),
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(0.22f)
                            .height(11.dp)
                            .clip(RoundedCornerShape(4.dp))
                            .background(pulse),
                    )
                }
            }
        }
    }
}

@Composable
private fun PosterSkeletonGrid() {
    val pulse = rememberSkeletonColor()
    LazyVerticalGrid(
        columns = GridCells.Adaptive(minSize = 152.dp),
        modifier = Modifier.fillMaxSize(),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        userScrollEnabled = false,
    ) {
        items(10) {
            Column(
                modifier = Modifier
                    .clip(RoundedCornerShape(10.dp))
                    .background(TunerColors.Surface)
                    .padding(bottom = 10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(2f / 3f)
                        .background(pulse),
                )
                Spacer(Modifier.height(10.dp))
                Box(
                    modifier = Modifier
                        .padding(horizontal = 10.dp)
                        .fillMaxWidth(0.75f)
                        .height(12.dp)
                        .clip(RoundedCornerShape(4.dp))
                        .background(pulse),
                )
                Spacer(Modifier.height(6.dp))
                Box(
                    modifier = Modifier
                        .padding(horizontal = 10.dp)
                        .fillMaxWidth(0.45f)
                        .height(10.dp)
                        .clip(RoundedCornerShape(4.dp))
                        .background(pulse),
                )
            }
        }
    }
}

@Composable
private fun CategoryChip(label: String, selected: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .tvSelectable(selected = selected, radius = 999.dp, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 8.dp),
    ) {
        Text(
            text = label,
            color = if (selected) TunerColors.Accent else TunerColors.Ink,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
        )
    }
}

@Composable
private fun LiveChannelRow(
    item: MediaItemDto,
    imageUrl: String?,
    onClick: () -> Unit,
    onLongClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .tvSelectable(radius = 8.dp, onLongClick = onLongClick, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Box(
            modifier = Modifier
                .size(42.dp)
                .clip(RoundedCornerShape(6.dp))
                .background(TunerColors.SurfaceRaised),
            contentAlignment = Alignment.Center,
        ) {
            if (imageUrl != null) {
                AsyncImage(
                    model = imageUrl,
                    contentDescription = null,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize().padding(3.dp),
                )
            } else {
                Icon(Icons.Default.LiveTv, contentDescription = null, tint = TunerColors.InkMuted, modifier = Modifier.size(18.dp))
            }
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = item.name,
                color = TunerColors.Ink,
                fontSize = 16.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            item.categoryName?.let { cat ->
                Text(
                    text = cat,
                    color = TunerColors.InkMuted,
                    fontSize = 13.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (item.isFavorite == 1) {
            Icon(Icons.Default.Star, contentDescription = "Favorite", tint = TunerColors.Accent, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun PosterCard(
    item: MediaItemDto,
    imageUrl: String?,
    onClick: () -> Unit,
    onLongClick: () -> Unit,
) {
    val progress = if ((item.positionSec ?: 0.0) > 5.0 && (item.durationSec ?: 0.0) > 30.0) {
        ((item.positionSec ?: 0.0) / (item.durationSec ?: 1.0)).toFloat().coerceIn(0f, 1f)
    } else 0f

    Column(
        modifier = Modifier
            .tvSelectable(radius = 10.dp, onLongClick = onLongClick, onClick = onClick)
            .padding(bottom = 10.dp),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(2f / 3f)
                .background(TunerColors.SurfaceRaised),
            contentAlignment = Alignment.Center,
        ) {
            if (imageUrl != null) {
                AsyncImage(
                    model = imageUrl,
                    contentDescription = item.name,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            } else {
                Icon(Icons.Default.Movie, contentDescription = null, tint = TunerColors.InkMuted, modifier = Modifier.size(28.dp))
            }

            if (item.isFavorite == 1) {
                Box(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(7.dp)
                        .size(26.dp)
                        .clip(CircleShape)
                        .background(Color(0xCC0B0C0F)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Default.Star,
                        contentDescription = "Favorite",
                        tint = TunerColors.Accent,
                        modifier = Modifier.size(15.dp),
                    )
                }
            }

            if (progress > 0.02f) {
                LinearProgressIndicator(
                    progress = { progress },
                    modifier = Modifier.align(Alignment.BottomStart).fillMaxWidth().height(4.dp),
                    color = TunerColors.Accent,
                    trackColor = Color(0x99000000),
                )
            }
        }
        Spacer(Modifier.height(8.dp))
        Text(
            text = item.name,
            color = TunerColors.Ink,
            fontSize = 13.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 10.dp),
        )
        listOfNotNull(item.year, item.rating?.let { "★ $it" }).joinToString(" · ").takeIf { it.isNotBlank() }?.let { sub ->
            Text(
                text = sub,
                color = TunerColors.InkMuted,
                fontSize = 11.sp,
                maxLines = 1,
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 2.dp),
            )
        }
    }
}

@Composable
private fun SavedContent(
    state: TvUiState,
    api: ApiClient,
    onOpenItem: (MediaItemDto) -> Unit,
    onToggleFavorite: (MediaItemDto) -> Unit,
) {
    val showSkeleton = state.loading && state.history.isEmpty() && state.favorites.isEmpty()
    Crossfade(targetState = showSkeleton, label = "savedLoad") { isSkeleton ->
        if (isSkeleton) {
            Box(modifier = Modifier.fillMaxSize().padding(horizontal = 28.dp, vertical = 22.dp)) {
                LiveSkeletonList()
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 28.dp, vertical = 22.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text("Continue Watching & Recent", color = TunerColors.Ink, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                        Text("Hold OK to toggle favorite", color = TunerColors.InkMuted.copy(alpha = 0.8f), fontSize = 12.sp)
                    }
                }
                if (state.history.isEmpty()) {
                    item {
                        Text("Anything you watch on TV, phone, or laptop shows up here.", color = TunerColors.InkMuted, fontSize = 14.sp)
                    }
                } else {
                    items(state.history, key = { "h-${it.kind}-${it.id}" }) { item ->
                        LiveChannelRow(
                            item = item,
                            imageUrl = api.buildImageUrl(item.icon),
                            onClick = { onOpenItem(item) },
                            onLongClick = { onToggleFavorite(item) },
                        )
                    }
                }

                item {
                    Spacer(Modifier.height(10.dp))
                    Text("Favorites", color = TunerColors.Ink, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                }
                if (state.favorites.isEmpty()) {
                    item {
                        Text("Hold OK on any channel, movie, or series to save it across devices.", color = TunerColors.InkMuted, fontSize = 14.sp)
                    }
                } else {
                    items(state.favorites, key = { "f-${it.kind}-${it.id}" }) { item ->
                        LiveChannelRow(
                            item = item,
                            imageUrl = api.buildImageUrl(item.icon),
                            onClick = { onOpenItem(item) },
                            onLongClick = { onToggleFavorite(item) },
                        )
                    }
                }
            }
        }
    }
}
