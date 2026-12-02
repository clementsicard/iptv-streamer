package com.iptvstreamer.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.iptvstreamer.tv.data.HealthResponse

@Composable
fun SetupScreen(
    initialUrl: String,
    onConnect: (String, (Result<HealthResponse>) -> Unit) -> Unit,
) {
    var url by remember { mutableStateOf(initialUrl.ifBlank { "http://100.x.y.z:8090" }) }
    var testing by remember { mutableStateOf(false) }
    var feedback by remember { mutableStateOf<String?>(null) }
    var isError by remember { mutableStateOf(false) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(TunerColors.Bg)
            .padding(48.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 560.dp)
                .background(TunerColors.Surface, RoundedCornerShape(14.dp))
                .padding(32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(
                text = "Connect to Tuner Server",
                color = TunerColors.Ink,
                fontSize = 26.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = "Enter your homelab server URL over Tailscale or LAN. Favorites, pinned categories, and watch progress stay synced with your phone and laptop.",
                color = TunerColors.InkMuted,
                fontSize = 15.sp,
            )

            OutlinedTextField(
                value = url,
                onValueChange = { url = it },
                label = { Text("Homelab Server URL") },
                placeholder = { Text("http://100.x.y.z:8090 or https://iptv.tailnet.ts.net") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = TunerColors.Accent,
                    unfocusedBorderColor = TunerColors.Border,
                    focusedTextColor = TunerColors.Ink,
                    unfocusedTextColor = TunerColors.Ink,
                    focusedLabelColor = TunerColors.Accent,
                    unfocusedLabelColor = TunerColors.InkMuted,
                ),
            )

            feedback?.let { msg ->
                Text(
                    text = msg,
                    color = if (isError) TunerColors.Err else TunerColors.Ok,
                    fontSize = 14.sp,
                )
            }

            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Button(
                    onClick = {
                        testing = true
                        feedback = "Testing connection…"
                        isError = false
                        onConnect(url) { res ->
                            testing = false
                            res.onSuccess { h ->
                                isError = false
                                feedback = "Connected (${h.counts.live} live · ${h.counts.vod} movies · ${h.counts.series} series)"
                            }.onFailure { err ->
                                isError = true
                                feedback = err.message ?: "Unable to reach server"
                            }
                        }
                    },
                    enabled = !testing,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = TunerColors.Accent,
                        contentColor = TunerColors.AccentInk,
                    ),
                    shape = RoundedCornerShape(8.dp),
                ) {
                    Text(if (testing) "Connecting…" else "Connect", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}
