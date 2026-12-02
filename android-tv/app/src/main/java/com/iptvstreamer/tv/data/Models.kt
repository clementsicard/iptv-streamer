package com.iptvstreamer.tv.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class HealthResponse(
    val ok: Boolean = false,
    val counts: CatalogCounts = CatalogCounts(),
)

@Serializable
data class CatalogCounts(
    val live: Int = 0,
    val vod: Int = 0,
    val series: Int = 0,
)

@Serializable
data class CategoriesResponse(
    val categories: List<CategoryDto> = emptyList(),
)

@Serializable
data class CategoryDto(
    val kind: String = "live",
    val id: String,
    val name: String,
    val pinned: Int = 0,
    val hidden: Int = 0,
    @SerialName("item_count") val itemCount: Int = 0,
)

@Serializable
data class ItemsResponse(
    val items: List<MediaItemDto> = emptyList(),
    val total: Int = 0,
    val limit: Int = 100,
    val offset: Int = 0,
)

@Serializable
data class SimpleItemsResponse(
    val items: List<MediaItemDto> = emptyList(),
)

@Serializable
data class MediaItemDto(
    val kind: String,
    val id: Long,
    val name: String,
    @SerialName("category_id") val categoryId: String? = null,
    @SerialName("category_name") val categoryName: String? = null,
    val icon: String? = null,
    val rating: String? = null,
    @SerialName("container_ext") val containerExt: String? = null,
    val plot: String? = null,
    val year: String? = null,
    @SerialName("is_favorite") val isFavorite: Int = 0,
    @SerialName("position_sec") val positionSec: Double? = null,
    @SerialName("duration_sec") val durationSec: Double? = null,
    @SerialName("episode_id") val episodeId: Long? = null,
    @SerialName("season_num") val seasonNum: Int? = null,
    @SerialName("episode_num") val episodeNum: Int? = null,
    @SerialName("episode_title") val episodeTitle: String? = null,
)

@Serializable
data class EpgResponse(
    val streamId: Long = 0,
    val programs: List<EpgProgramDto> = emptyList(),
)

@Serializable
data class EpgProgramDto(
    val id: String = "",
    val title: String = "",
    val description: String = "",
    val start: String = "",
    val end: String = "",
)

@Serializable
data class SeriesDetailResponse(
    val item: MediaItemDto? = null,
    val seasons: List<SeriesSeasonDto> = emptyList(),
)

@Serializable
data class SeriesSeasonDto(
    val seasonNumber: Int,
    val episodes: List<SeriesEpisodeDto> = emptyList(),
)

@Serializable
data class SeriesEpisodeDto(
    val id: Long,
    val episodeNum: Int = 0,
    val seasonNum: Int = 1,
    val title: String = "",
    val containerExt: String = "mp4",
    val plot: String? = null,
    val duration: String? = null,
    val image: String? = null,
)

@Serializable
data class ToggleFavoriteResponse(
    val ok: Boolean = false,
    val isFavorite: Boolean = false,
)

@Serializable
data class HistoryPayload(
    val kind: String,
    val itemId: Long,
    val episodeId: Long? = null,
    val seasonNum: Int? = null,
    val episodeNum: Int? = null,
    val episodeTitle: String? = null,
    val positionSec: Double = 0.0,
    val durationSec: Double = 0.0,
)

data class PlaybackRequest(
    val kind: String,
    val item: MediaItemDto,
    val streamUrl: String,
    val title: String,
    val subtitle: String? = null,
    val episode: SeriesEpisodeDto? = null,
    val startPositionMs: Long = 0L,
    val channelQueue: List<MediaItemDto> = emptyList(),
)
