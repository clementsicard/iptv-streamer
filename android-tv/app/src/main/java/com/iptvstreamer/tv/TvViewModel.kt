package com.iptvstreamer.tv

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.iptvstreamer.tv.data.*
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class TvTab(val label: String, val kind: String?) {
    LIVE("Live TV", "live"),
    VOD("Movies", "vod"),
    SERIES("Series", "series"),
    SAVED("Saved", null),
    SERVER("Server", null),
}

data class TvUiState(
    val serverUrl: String = "",
    val configured: Boolean = false,
    val activeTab: TvTab = TvTab.LIVE,
    val categories: List<CategoryDto> = emptyList(),
    val selectedCategoryId: String = "all",
    val searchQuery: String = "",
    val items: List<MediaItemDto> = emptyList(),
    val totalItems: Int = 0,
    val favorites: List<MediaItemDto> = emptyList(),
    val history: List<MediaItemDto> = emptyList(),
    val loading: Boolean = false,
    val error: String? = null,
    val toastMessage: String? = null,
    val selectedSeries: SeriesDetailResponse? = null,
    val seriesLoading: Boolean = false,
    val playback: PlaybackRequest? = null,
    val currentEpg: List<EpgProgramDto> = emptyList(),
    val counts: CatalogCounts = CatalogCounts(),
)

class TvViewModel(application: Application) : AndroidViewModel(application) {
    private val prefs = ServerPrefs(application)
    val api = ApiClient(prefs.getServerUrl())

    private var tabJob: Job? = null
    private var itemsJob: Job? = null
    private var toastJob: Job? = null

    private val _state = MutableStateFlow(
        TvUiState(
            serverUrl = prefs.getServerUrl(),
            configured = prefs.getServerUrl().isNotBlank(),
        )
    )
    val state: StateFlow<TvUiState> = _state.asStateFlow()

    init {
        if (_state.value.configured) {
            refreshAll()
        }
    }

    private fun showToast(message: String) {
        toastJob?.cancel()
        _state.update { it.copy(toastMessage = message) }
        toastJob = viewModelScope.launch {
            delay(2400)
            _state.update { it.copy(toastMessage = null) }
        }
    }

    fun testAndSaveServer(rawUrl: String, onResult: (Result<HealthResponse>) -> Unit) {
        viewModelScope.launch {
            val normalized = ServerPrefs.normalizeUrl(rawUrl)
            if (normalized.isBlank()) {
                onResult(Result.failure(IllegalArgumentException("Enter your homelab URL (e.g. http://192.168.1.37:8090)")))
                return@launch
            }
            api.updateBaseUrl(normalized)
            val result = runCatching { api.health() }
            if (result.isSuccess) {
                prefs.setServerUrl(normalized)
                _state.update {
                    it.copy(
                        serverUrl = normalized,
                        configured = true,
                        activeTab = TvTab.LIVE,
                        counts = result.getOrThrow().counts,
                        error = null,
                    )
                }
                refreshTab(TvTab.LIVE)
            }
            onResult(result)
        }
    }

    fun refreshAll() {
        viewModelScope.launch {
            runCatching { api.health() }.onSuccess { h ->
                _state.update { it.copy(counts = h.counts, error = null) }
            }.onFailure { err ->
                _state.update { it.copy(error = "Cannot reach homelab server: ${err.message}") }
            }
            refreshTab(_state.value.activeTab)
        }
    }

    fun selectTab(tab: TvTab) {
        if (_state.value.activeTab == tab && _state.value.selectedSeries == null) return
        tabJob?.cancel()
        itemsJob?.cancel()
        _state.update {
            it.copy(
                activeTab = tab,
                selectedCategoryId = "all",
                searchQuery = "",
                selectedSeries = null,
                categories = emptyList(),
                items = emptyList(),
                totalItems = 0,
                loading = tab != TvTab.SERVER,
                error = null,
            )
        }
        refreshTab(tab)
    }

    fun selectCategory(categoryId: String) {
        if (_state.value.selectedCategoryId == categoryId) return
        _state.update { it.copy(selectedCategoryId = categoryId, items = emptyList(), loading = true) }
        loadItems()
    }

    fun updateSearch(query: String) {
        _state.update { it.copy(searchQuery = query) }
        loadItems()
    }

    private fun refreshTab(tab: TvTab) {
        tabJob?.cancel()
        when (tab) {
            TvTab.LIVE, TvTab.VOD, TvTab.SERIES -> {
                val kind = tab.kind ?: return
                tabJob = viewModelScope.launch {
                    _state.update { it.copy(loading = true, error = null) }
                    runCatching {
                        val cats = api.getCategories(kind)
                        val res = api.getItems(kind = kind, limit = 150, offset = 0)
                        Pair(cats, res)
                    }.onSuccess { (cats, res) ->
                        if (_state.value.activeTab == tab) {
                            _state.update {
                                it.copy(
                                    categories = cats,
                                    items = res.items,
                                    totalItems = res.total,
                                    loading = false,
                                )
                            }
                        }
                    }.onFailure { err ->
                        if (_state.value.activeTab == tab) {
                            _state.update { it.copy(loading = false, error = err.message) }
                        }
                    }
                }
            }
            TvTab.SAVED -> {
                tabJob = viewModelScope.launch {
                    _state.update { it.copy(loading = true, error = null) }
                    runCatching {
                        val hist = api.getHistory()
                        val favs = api.getFavorites()
                        Pair(hist, favs)
                    }.onSuccess { (hist, favs) ->
                        if (_state.value.activeTab == TvTab.SAVED) {
                            _state.update { it.copy(history = hist, favorites = favs, loading = false) }
                        }
                    }.onFailure { err ->
                        if (_state.value.activeTab == TvTab.SAVED) {
                            _state.update { it.copy(loading = false, error = err.message) }
                        }
                    }
                }
            }
            TvTab.SERVER -> {
                _state.update { it.copy(loading = false) }
            }
        }
    }

    fun loadItems() {
        val tab = _state.value.activeTab
        val kind = tab.kind ?: return
        itemsJob?.cancel()
        itemsJob = viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching {
                api.getItems(
                    kind = kind,
                    categoryId = _state.value.selectedCategoryId,
                    search = _state.value.searchQuery,
                    limit = 150,
                    offset = 0,
                )
            }.onSuccess { res ->
                if (_state.value.activeTab == tab) {
                    _state.update { it.copy(items = res.items, totalItems = res.total, loading = false) }
                }
            }.onFailure { err ->
                if (_state.value.activeTab == tab) {
                    _state.update { it.copy(loading = false, error = err.message) }
                }
            }
        }
    }

    fun openItem(item: MediaItemDto) {
        when (item.kind) {
            "live" -> {
                val queue = _state.value.items.filter { it.kind == "live" }.ifEmpty { listOf(item) }
                playLiveChannel(item, queue)
            }
            "vod" -> {
                val startMs = ((item.positionSec ?: 0.0) * 1000).toLong()
                val req = PlaybackRequest(
                    kind = "vod",
                    item = item,
                    streamUrl = api.buildStreamUrl("vod", item.id, item.containerExt),
                    title = item.name,
                    subtitle = listOfNotNull(item.year, item.categoryName).joinToString(" · "),
                    startPositionMs = if (startMs > 5000) startMs else 0L,
                )
                _state.update { it.copy(playback = req, currentEpg = emptyList()) }
                reportProgress(req, (req.startPositionMs / 1000.0), item.durationSec ?: 0.0)
            }
            "series" -> {
                viewModelScope.launch {
                    _state.update { it.copy(seriesLoading = true, error = null) }
                    runCatching { api.getSeriesDetail(item.id) }
                        .onSuccess { detail ->
                            _state.update {
                                it.copy(
                                    selectedSeries = detail.copy(item = detail.item ?: item),
                                    seriesLoading = false,
                                )
                            }
                        }
                        .onFailure { err ->
                            _state.update { it.copy(seriesLoading = false, error = err.message) }
                        }
                }
            }
        }
    }

    fun closeSeriesDetail() {
        _state.update { it.copy(selectedSeries = null) }
    }

    fun playLiveChannel(channel: MediaItemDto, queue: List<MediaItemDto>) {
        val req = PlaybackRequest(
            kind = "live",
            item = channel,
            streamUrl = api.buildStreamUrl("live", channel.id, "m3u8"),
            title = channel.name,
            subtitle = channel.categoryName,
            channelQueue = queue,
        )
        _state.update { it.copy(playback = req, currentEpg = emptyList()) }
        reportProgress(req, 0.0, 0.0)
        viewModelScope.launch {
            runCatching { api.getEpg(channel.id) }.onSuccess { programs ->
                if (_state.value.playback?.item?.id == channel.id) {
                    _state.update { it.copy(currentEpg = programs) }
                }
            }
        }
    }

    fun zapChannel(delta: Int) {
        val current = _state.value.playback ?: return
        if (current.kind != "live" || current.channelQueue.size <= 1) return
        val idx = current.channelQueue.indexOfFirst { it.id == current.item.id }
        val nextIdx = if (idx == -1) 0 else (idx + delta + current.channelQueue.size) % current.channelQueue.size
        playLiveChannel(current.channelQueue[nextIdx], current.channelQueue)
    }

    fun playEpisode(series: MediaItemDto, episode: SeriesEpisodeDto) {
        val resumeMs = if (series.episodeId == episode.id && (series.positionSec ?: 0.0) > 5.0) {
            ((series.positionSec ?: 0.0) * 1000).toLong()
        } else {
            0L
        }
        val req = PlaybackRequest(
            kind = "series",
            item = series,
            streamUrl = api.buildStreamUrl("series", episode.id, episode.containerExt),
            title = "${series.name} — S${episode.seasonNum.toString().padStart(2, '0')}E${episode.episodeNum.toString().padStart(2, '0')}",
            subtitle = episode.title,
            episode = episode,
            startPositionMs = resumeMs,
        )
        _state.update { it.copy(playback = req, currentEpg = emptyList()) }
        reportProgress(req, resumeMs / 1000.0, 0.0)
    }

    fun closePlayer() {
        _state.update { it.copy(playback = null, currentEpg = emptyList()) }
    }

    fun toggleFavorite(item: MediaItemDto) {
        viewModelScope.launch {
            runCatching { api.toggleFavorite(item.kind, item.id) }
                .onSuccess { isFav ->
                    val v = if (isFav) 1 else 0
                    val updatedItem = item.copy(isFavorite = v)
                    _state.update { st ->
                        val nextFavs = if (isFav) {
                            listOf(updatedItem) + st.favorites.filterNot { it.kind == item.kind && it.id == item.id }
                        } else {
                            st.favorites.filterNot { it.kind == item.kind && it.id == item.id }
                        }
                        st.copy(
                            items = st.items.map { if (it.kind == item.kind && it.id == item.id) it.copy(isFavorite = v) else it },
                            history = st.history.map { if (it.kind == item.kind && it.id == item.id) it.copy(isFavorite = v) else it },
                            favorites = nextFavs,
                            playback = st.playback?.let { pb ->
                                if (pb.item.kind == item.kind && pb.item.id == item.id) {
                                    pb.copy(item = pb.item.copy(isFavorite = v))
                                } else pb
                            },
                        )
                    }
                    showToast(
                        if (isFav) "★ Added ${item.name} to Favorites"
                        else "Removed ${item.name} from Favorites"
                    )
                }
                .onFailure { err ->
                    showToast("Favorite failed: ${err.message}")
                }
        }
    }

    fun reportProgress(req: PlaybackRequest, positionSec: Double, durationSec: Double) {
        viewModelScope.launch {
            api.recordHistory(
                HistoryPayload(
                    kind = req.kind,
                    itemId = req.item.id,
                    episodeId = req.episode?.id,
                    seasonNum = req.episode?.seasonNum,
                    episodeNum = req.episode?.episodeNum,
                    episodeTitle = req.episode?.title,
                    positionSec = positionSec,
                    durationSec = durationSec,
                )
            )
        }
    }
}
