package com.iptvstreamer.tv

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.lifecycle.viewmodel.compose.viewModel
import com.iptvstreamer.tv.ui.*

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            TunerTheme {
                val vm: TvViewModel = viewModel()
                val state by vm.state.collectAsState()

                val playback = state.playback
                val seriesDetail = state.selectedSeries

                when {
                    !state.configured -> SetupScreen(
                        initialUrl = state.serverUrl,
                        onConnect = vm::testAndSaveServer,
                    )

                    playback != null -> PlayerScreen(
                        request = playback,
                        epg = state.currentEpg,
                        httpClient = vm.api.httpClient,
                        onZap = vm::zapChannel,
                        onToggleFavorite = { vm.toggleFavorite(playback.item) },
                        onReportProgress = { pos, dur -> vm.reportProgress(playback, pos, dur) },
                        onClose = vm::closePlayer,
                    )

                    seriesDetail != null -> SeriesDetailScreen(
                        detail = seriesDetail,
                        onPlayEpisode = vm::playEpisode,
                        onBack = vm::closeSeriesDetail,
                    )

                    else -> HomeScreen(
                        state = state,
                        api = vm.api,
                        onSelectTab = vm::selectTab,
                        onSelectCategory = vm::selectCategory,
                        onSearch = vm::updateSearch,
                        onOpenItem = vm::openItem,
                        onToggleFavorite = vm::toggleFavorite,
                        onConnectServer = vm::testAndSaveServer,
                    )
                }
            }
        }
    }
}
