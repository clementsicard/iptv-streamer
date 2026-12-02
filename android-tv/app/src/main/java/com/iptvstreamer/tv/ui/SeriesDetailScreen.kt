package com.iptvstreamer.tv.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.iptvstreamer.tv.data.MediaItemDto
import com.iptvstreamer.tv.data.SeriesDetailResponse
import com.iptvstreamer.tv.data.SeriesEpisodeDto

@Composable
fun SeriesDetailScreen(
    detail: SeriesDetailResponse,
    onPlayEpisode: (MediaItemDto, SeriesEpisodeDto) -> Unit,
    onBack: () -> Unit,
) {
    BackHandler { onBack() }

    val seriesItem = detail.item ?: return
    var selectedSeason by remember(detail) {
        mutableIntStateOf(
            seriesItem.seasonNum ?: detail.seasons.firstOrNull()?.seasonNumber ?: 1
        )
    }
    val currentSeason = detail.seasons.find { it.seasonNumber == selectedSeason } ?: detail.seasons.firstOrNull()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(TunerColors.Bg)
            .padding(32.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Box(
                modifier = Modifier
                    .tvSelectable(radius = 8.dp, onClick = onBack)
                    .padding(horizontal = 14.dp, vertical = 8.dp),
            ) {
                Text("← Back", color = TunerColors.Ink, fontSize = 14.sp)
            }
            Text(
                text = seriesItem.name,
                color = TunerColors.Ink,
                fontSize = 26.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        seriesItem.plot?.takeIf { it.isNotBlank() }?.let { plot ->
            Text(
                text = plot,
                color = TunerColors.InkMuted,
                fontSize = 14.sp,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.widthIn(max = 760.dp),
            )
        }

        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(detail.seasons, key = { it.seasonNumber }) { season ->
                Box(
                    modifier = Modifier
                        .tvSelectable(
                            selected = season.seasonNumber == selectedSeason,
                            radius = 999.dp,
                            onClick = { selectedSeason = season.seasonNumber },
                        )
                        .padding(horizontal = 16.dp, vertical = 9.dp),
                ) {
                    Text(
                        text = "Season ${season.seasonNumber} (${season.episodes.size})",
                        color = if (season.seasonNumber == selectedSeason) TunerColors.Accent else TunerColors.Ink,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }
        }

        LazyColumn(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            items(currentSeason?.episodes.orEmpty(), key = { it.id }) { ep ->
                val isResume = seriesItem.episodeId == ep.id && (seriesItem.positionSec ?: 0.0) > 10.0
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .tvSelectable(selected = isResume, radius = 10.dp) {
                            onPlayEpisode(seriesItem, ep)
                        }
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Text(
                        text = "E${ep.episodeNum.toString().padStart(2, '0')}",
                        color = TunerColors.Accent,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = ep.title.ifBlank { "Episode ${ep.episodeNum}" },
                                color = TunerColors.Ink,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (isResume) {
                                Text(
                                    text = "Resume",
                                    color = TunerColors.Accent,
                                    fontSize = 12.sp,
                                    modifier = Modifier
                                        .background(TunerColors.AccentSoft, RoundedCornerShape(999.dp))
                                        .padding(horizontal = 8.dp, vertical = 2.dp),
                                )
                            }
                        }
                        ep.plot?.takeIf { it.isNotBlank() }?.let { epPlot ->
                            Text(
                                text = epPlot,
                                color = TunerColors.InkMuted,
                                fontSize = 13.sp,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                    ep.duration?.takeIf { it.isNotBlank() }?.let { dur ->
                        Text(text = dur, color = TunerColors.InkMuted, fontSize = 13.sp)
                    }
                }
            }
        }
    }
}
