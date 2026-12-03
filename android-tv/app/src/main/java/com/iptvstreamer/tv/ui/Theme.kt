package com.iptvstreamer.tv.ui

import android.view.KeyEvent
import androidx.compose.animation.animateColor
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

object TunerColors {
    val Bg = Color(0xFF0B0C0F)
    val Surface = Color(0xFF12141A)
    val SurfaceRaised = Color(0xFF1A1D26)
    val SurfaceFocus = Color(0xFF232735)
    val SkeletonBase = Color(0xFF141721)
    val SkeletonHighlight = Color(0xFF212636)
    val Border = Color(0xFF242836)
    val Ink = Color(0xFFEEF0F4)
    val InkMuted = Color(0xFF8E95A6)
    val Accent = Color(0xFFE5A93C)
    val AccentSoft = Color(0x26E5A93C)
    val AccentInk = Color(0xFF12100A)
    val Live = Color(0xFFEF4444)
    val Ok = Color(0xFF34D399)
    val Err = Color(0xFFF87171)
}

private val TunerDarkScheme = darkColorScheme(
    primary = TunerColors.Accent,
    onPrimary = TunerColors.AccentInk,
    background = TunerColors.Bg,
    onBackground = TunerColors.Ink,
    surface = TunerColors.Surface,
    onSurface = TunerColors.Ink,
    surfaceVariant = TunerColors.SurfaceRaised,
    onSurfaceVariant = TunerColors.InkMuted,
    outline = TunerColors.Border,
    error = TunerColors.Err,
)

@Composable
fun TunerTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = TunerDarkScheme,
        content = content,
    )
}

@Composable
fun rememberSkeletonColor(): Color {
    val transition = rememberInfiniteTransition(label = "skeleton")
    val color by transition.animateColor(
        initialValue = TunerColors.SkeletonBase,
        targetValue = TunerColors.SkeletonHighlight,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 850, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "skeletonColor",
    )
    return color
}

@OptIn(ExperimentalFoundationApi::class)
fun Modifier.tvSelectable(
    selected: Boolean = false,
    radius: Dp = 10.dp,
    onFocused: (() -> Unit)? = null,
    onLongClick: (() -> Unit)? = null,
    onClick: () -> Unit,
): Modifier = composed {
    var focused by remember { mutableStateOf(false) }
    var downTimestamp by remember { mutableLongStateOf(0L) }
    var longPressConsumed by remember { mutableStateOf(false) }

    val shape = RoundedCornerShape(radius)
    val bg = when {
        focused -> TunerColors.SurfaceFocus
        selected -> TunerColors.AccentSoft
        else -> TunerColors.Surface
    }
    val borderColor = when {
        focused -> TunerColors.Accent
        selected -> TunerColors.Accent.copy(alpha = 0.45f)
        else -> TunerColors.Border
    }

    val base = this
        .clip(shape)
        .background(bg)
        .border(BorderStroke(if (focused) 2.dp else 1.dp, borderColor), shape)
        .onFocusChanged { fs ->
            focused = fs.isFocused
            if (fs.isFocused) onFocused?.invoke()
        }

    val withKeyHandling = if (onLongClick != null) {
        base.onPreviewKeyEvent { keyEvent ->
            val native = keyEvent.nativeKeyEvent
            val isConfirm = native.keyCode == KeyEvent.KEYCODE_DPAD_CENTER ||
                native.keyCode == KeyEvent.KEYCODE_ENTER ||
                native.keyCode == KeyEvent.KEYCODE_NUMPAD_ENTER
            if (!isConfirm) return@onPreviewKeyEvent false

            when (native.action) {
                KeyEvent.ACTION_DOWN -> {
                    if (native.repeatCount == 0) {
                        downTimestamp = native.eventTime
                        longPressConsumed = false
                        false
                    } else {
                        val heldMs = native.eventTime - downTimestamp
                        if (!longPressConsumed && (native.isLongPress || heldMs >= 500L || native.repeatCount >= 4)) {
                            longPressConsumed = true
                            onLongClick()
                        }
                        true
                    }
                }
                KeyEvent.ACTION_UP -> {
                    if (longPressConsumed) {
                        longPressConsumed = false
                        true
                    } else if (downTimestamp > 0L && (native.eventTime - downTimestamp) >= 550L) {
                        downTimestamp = 0L
                        onLongClick()
                        true
                    } else {
                        downTimestamp = 0L
                        false
                    }
                }
                else -> false
            }
        }
    } else {
        base
    }

    withKeyHandling
        .focusable()
        .combinedClickable(
            onClick = onClick,
            onLongClick = onLongClick,
        )
}
