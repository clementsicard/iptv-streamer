package com.iptvstreamer.tv.ui

import android.view.KeyEvent
import androidx.activity.compose.BackHandler
import androidx.annotation.OptIn
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.SkipPrevious
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
import com.iptvstreamer.tv.data.EpgProgramDto
import com.iptvstreamer.tv.data.PlaybackRequest
import kotlinx.coroutines.delay
import okhttp3.OkHttpClient

@OptIn(UnstableApi::class)
@Composable
fun PlayerScreen(
    request: PlaybackRequest,
    epg: List<EpgProgramDto>,
    httpClient: OkHttpClient,
    onZap: (Int) -> Unit,
    onToggleFavorite: () -> Unit,
    onReportProgress: (Double, Double) -> Unit,
    onClose: () -> Unit,
) {
    val context = LocalContext.current
    var showOsd by remember { mutableStateOf(true) }
    var osdInteractionNonce by remember { mutableIntStateOf(0) }
    var isBuffering by remember { mutableStateOf(true) }
    var isPlaying by remember { mutableStateOf(true) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var positionMs by remember { mutableLongStateOf(0L) }
    var durationMs by remember { mutableLongStateOf(0L) }
    var reloadNonce by remember { mutableIntStateOf(0) }

    val rootFocusRequester = remember { FocusRequester() }
    val primaryOsdFocusRequester = remember { FocusRequester() }
    val retryFocusRequester = remember { FocusRequester() }

    val exoPlayer = remember(httpClient) {
        val dataSourceFactory = OkHttpDataSource.Factory(httpClient)
        ExoPlayer.Builder(context)
            .setMediaSourceFactory(DefaultMediaSourceFactory(dataSourceFactory))
            .build()
    }

    DisposableEffect(exoPlayer) {
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                isBuffering = playbackState == Player.STATE_BUFFERING
                if (playbackState == Player.STATE_READY) {
                    errorMsg = null
                    durationMs = exoPlayer.duration.coerceAtLeast(0L)
                }
            }

            override fun onIsPlayingChanged(playing: Boolean) {
                isPlaying = playing
            }

            override fun onPlayerError(error: PlaybackException) {
                isBuffering = false
                errorMsg = error.localizedMessage ?: "Stream playback error (${error.errorCodeName})"
            }
        }
        exoPlayer.addListener(listener)
        onDispose {
            exoPlayer.removeListener(listener)
            exoPlayer.release()
        }
    }

    LaunchedEffect(request.streamUrl, reloadNonce) {
        isBuffering = true
        errorMsg = null
        showOsd = true
        osdInteractionNonce++
        val mediaItem = MediaItem.fromUri(request.streamUrl)
        exoPlayer.setMediaItem(mediaItem)
        exoPlayer.prepare()
        if (request.startPositionMs > 5000L && request.kind != "live") {
            exoPlayer.seekTo(request.startPositionMs)
        }
        exoPlayer.playWhenReady = true
    }

    // Keep focus anchored on either the OSD buttons, error Retry button, or root Box so remote keys ALWAYS fire
    LaunchedEffect(showOsd, errorMsg) {
        delay(60)
        runCatching {
            when {
                errorMsg != null -> retryFocusRequester.requestFocus()
                showOsd -> primaryOsdFocusRequester.requestFocus()
                else -> rootFocusRequester.requestFocus()
            }
        }
    }

    // Auto-hide OSD after 6s of inactivity while playing
    LaunchedEffect(showOsd, isPlaying, osdInteractionNonce, errorMsg) {
        if (showOsd && isPlaying && errorMsg == null) {
            delay(6000)
            showOsd = false
        }
    }

    // Periodic progress tracking for VOD / Series
    LaunchedEffect(request.streamUrl) {
        var tick = 0
        while (true) {
            delay(1000)
            positionMs = exoPlayer.currentPosition.coerceAtLeast(0L)
            durationMs = exoPlayer.duration.coerceAtLeast(0L)
            tick++
            if (request.kind != "live" && tick % 15 == 0 && positionMs > 3000L) {
                onReportProgress(positionMs / 1000.0, durationMs / 1000.0)
            }
        }
    }

    BackHandler {
        if (showOsd && errorMsg == null) {
            showOsd = false
        } else {
            if (request.kind != "live" && positionMs > 3000L) {
                onReportProgress(positionMs / 1000.0, durationMs / 1000.0)
            }
            onClose()
        }
    }

    val hasQueue = request.kind == "live" && request.channelQueue.size > 1

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
            .focusRequester(rootFocusRequester)
            .focusable()
            .onPreviewKeyEvent { keyEvent ->
                if (keyEvent.nativeKeyEvent.action != KeyEvent.ACTION_DOWN) return@onPreviewKeyEvent false
                val code = keyEvent.nativeKeyEvent.keyCode

                if (showOsd) {
                    osdInteractionNonce++
                }

                when (code) {
                    KeyEvent.KEYCODE_CHANNEL_UP -> {
                        if (hasQueue) {
                            onZap(-1)
                            true
                        } else false
                    }
                    KeyEvent.KEYCODE_CHANNEL_DOWN -> {
                        if (hasQueue) {
                            onZap(1)
                            true
                        } else false
                    }
                    KeyEvent.KEYCODE_DPAD_DOWN -> {
                        if (!showOsd && errorMsg == null) {
                            showOsd = true
                            osdInteractionNonce++
                            true
                        } else false
                    }
                    KeyEvent.KEYCODE_DPAD_UP -> {
                        if (showOsd && errorMsg == null) {
                            showOsd = false
                            true
                        } else false
                    }
                    KeyEvent.KEYCODE_DPAD_CENTER,
                    KeyEvent.KEYCODE_ENTER,
                    KeyEvent.KEYCODE_NUMPAD_ENTER,
                    KeyEvent.KEYCODE_INFO,
                    KeyEvent.KEYCODE_MENU -> {
                        if (!showOsd && errorMsg == null) {
                            showOsd = true
                            osdInteractionNonce++
                            true
                        } else false
                    }
                    KeyEvent.KEYCODE_DPAD_LEFT -> {
                        if (!showOsd && request.kind != "live") {
                            exoPlayer.seekTo((exoPlayer.currentPosition - 15_000L).coerceAtLeast(0L))
                            showOsd = true
                            osdInteractionNonce++
                            true
                        } else false
                    }
                    KeyEvent.KEYCODE_DPAD_RIGHT -> {
                        if (!showOsd && request.kind != "live") {
                            exoPlayer.seekTo(exoPlayer.currentPosition + 15_000L)
                            showOsd = true
                            osdInteractionNonce++
                            true
                        } else false
                    }
                    KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> {
                        if (exoPlayer.isPlaying) exoPlayer.pause() else exoPlayer.play()
                        showOsd = true
                        osdInteractionNonce++
                        true
                    }
                    KeyEvent.KEYCODE_MEDIA_PLAY -> {
                        exoPlayer.play()
                        showOsd = true
                        osdInteractionNonce++
                        true
                    }
                    KeyEvent.KEYCODE_MEDIA_PAUSE -> {
                        exoPlayer.pause()
                        showOsd = true
                        osdInteractionNonce++
                        true
                    }
                    else -> false
                }
            },
    ) {
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    useController = false
                    isFocusable = false
                    isFocusableInTouchMode = false
                    player = exoPlayer
                    keepScreenOn = true
                }
            },
            modifier = Modifier.fillMaxSize(),
        )

        if (isBuffering && errorMsg == null) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = TunerColors.Accent)
            }
        }

        errorMsg?.let { msg ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xD90B0C0F)),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                    modifier = Modifier.padding(32.dp),
                ) {
                    Text(msg, color = TunerColors.Ink, fontSize = 18.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        OsdButton(
                            label = "Retry",
                            icon = Icons.Default.Refresh,
                            modifier = Modifier.focusRequester(retryFocusRequester),
                        ) { reloadNonce++ }
                        OsdButton("Back", Icons.AutoMirrored.Filled.ArrowBack) { onClose() }
                    }
                }
            }
        }

        AnimatedVisibility(
            visible = showOsd && errorMsg == null,
            enter = fadeIn() + slideInVertically { it / 3 },
            exit = fadeOut() + slideOutVertically { it / 3 },
            modifier = Modifier.align(Alignment.BottomStart),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(Color.Transparent, Color(0xEC0B0C0F), Color(0xFA0B0C0F))
                        )
                    )
                    .padding(horizontal = 40.dp, vertical = 28.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (request.kind == "live") {
                        Box(
                            modifier = Modifier
                                .size(10.dp)
                                .background(TunerColors.Live, CircleShape)
                        )
                    }
                    Text(
                        text = request.title,
                        color = TunerColors.Ink,
                        fontSize = 24.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                request.subtitle?.takeIf { it.isNotBlank() }?.let { sub ->
                    Text(text = sub, color = TunerColors.InkMuted, fontSize = 15.sp)
                }

                if (request.kind == "live" && epg.isNotEmpty()) {
                    val now = epg.firstOrNull()
                    val next = epg.getOrNull(1)
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        now?.let {
                            Text(
                                text = "NOW  ${it.title}",
                                color = TunerColors.Accent,
                                fontSize = 14.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        next?.let {
                            Text(
                                text = "NEXT  ${it.title}",
                                color = TunerColors.InkMuted,
                                fontSize = 13.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }

                if (request.kind != "live" && durationMs > 0L) {
                    val progress = (positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f)
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        LinearProgressIndicator(
                            progress = { progress },
                            modifier = Modifier.fillMaxWidth().height(5.dp),
                            color = TunerColors.Accent,
                            trackColor = TunerColors.Border,
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(formatMs(positionMs), color = TunerColors.InkMuted, fontSize = 12.sp)
                            Text(formatMs(durationMs), color = TunerColors.InkMuted, fontSize = 12.sp)
                        }
                    }
                }

                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (hasQueue) {
                        OsdButton("Prev", Icons.Default.SkipPrevious) {
                            osdInteractionNonce++
                            onZap(-1)
                        }
                    }
                    OsdButton(
                        label = if (isPlaying) "Pause" else "Play",
                        icon = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                        modifier = Modifier.focusRequester(primaryOsdFocusRequester),
                    ) {
                        osdInteractionNonce++
                        if (exoPlayer.isPlaying) exoPlayer.pause() else exoPlayer.play()
                    }
                    if (hasQueue) {
                        OsdButton("Next", Icons.Default.SkipNext) {
                            osdInteractionNonce++
                            onZap(1)
                        }
                    }
                    OsdButton(
                        label = if (request.item.isFavorite == 1) "Saved" else "Favorite",
                        icon = if (request.item.isFavorite == 1) Icons.Default.Star else Icons.Outlined.StarBorder,
                        selected = request.item.isFavorite == 1,
                    ) {
                        osdInteractionNonce++
                        onToggleFavorite()
                    }
                    OsdButton("Reload", Icons.Default.Refresh) {
                        osdInteractionNonce++
                        reloadNonce++
                    }
                    OsdButton("Exit", Icons.AutoMirrored.Filled.ArrowBack) {
                        if (request.kind != "live" && positionMs > 3000L) {
                            onReportProgress(positionMs / 1000.0, durationMs / 1000.0)
                        }
                        onClose()
                    }
                    Spacer(Modifier.weight(1f))
                    Text(
                        text = if (request.kind == "live") "▼ Controls · ▲ Hide · Back Exit" else "▼ Controls · ◀/▶ ±15s · Back Exit",
                        color = TunerColors.InkMuted,
                        fontSize = 12.sp,
                    )
                }
            }
        }
    }
}

@Composable
private fun OsdButton(
    label: String,
    icon: ImageVector,
    selected: Boolean = false,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Row(
        modifier = modifier
            .tvSelectable(selected = selected, radius = 8.dp, onClick = onClick)
            .padding(horizontal = 13.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (selected) TunerColors.Accent else TunerColors.Ink,
            modifier = Modifier.size(18.dp),
        )
        Text(
            text = label,
            color = if (selected) TunerColors.Accent else TunerColors.Ink,
            fontSize = 14.sp,
            fontWeight = FontWeight.Medium,
        )
    }
}

private fun formatMs(ms: Long): String {
    val totalSec = (ms / 1000).coerceAtLeast(0)
    val h = totalSec / 3600
    val m = (totalSec % 3600) / 60
    val s = totalSec % 60
    return if (h > 0) "%d:%02d:%02d".format(h, m, s) else "%02d:%02d".format(m, s)
}
