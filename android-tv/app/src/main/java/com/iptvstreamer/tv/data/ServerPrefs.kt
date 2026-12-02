package com.iptvstreamer.tv.data

import android.content.Context

class ServerPrefs(context: Context) {
    private val prefs = context.getSharedPreferences("tuner_tv_prefs", Context.MODE_PRIVATE)

    fun getServerUrl(): String {
        return prefs.getString(KEY_SERVER_URL, "") ?: ""
    }

    fun setServerUrl(url: String) {
        val cleaned = normalizeUrl(url)
        prefs.edit().putString(KEY_SERVER_URL, cleaned).apply()
    }

    companion object {
        private const val KEY_SERVER_URL = "server_url"

        fun normalizeUrl(raw: String): String {
            val trimmed = raw.trim().trimEnd('/')
            if (trimmed.isEmpty()) return ""
            return if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
                trimmed
            } else {
                "http://$trimmed"
            }
        }
    }
}
