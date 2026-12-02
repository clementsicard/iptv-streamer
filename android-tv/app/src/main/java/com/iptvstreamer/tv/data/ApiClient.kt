package com.iptvstreamer.tv.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

class ApiClient(private var baseUrl: String) {
    val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
    }

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    fun updateBaseUrl(newUrl: String) {
        baseUrl = ServerPrefs.normalizeUrl(newUrl)
    }

    fun currentBaseUrl(): String = baseUrl

    fun buildStreamUrl(kind: String, id: Long, ext: String?): String {
        val cleanExt = (ext ?: if (kind == "live") "m3u8" else "mp4")
            .replace(Regex("[^a-zA-Z0-9]"), "")
            .ifEmpty { if (kind == "live") "m3u8" else "mp4" }
        return when (kind) {
            "live" -> "$baseUrl/stream/live/$id.m3u8"
            "vod" -> "$baseUrl/stream/vod/$id.$cleanExt"
            else -> "$baseUrl/stream/series/$id.$cleanExt"
        }
    }

    fun buildImageUrl(raw: String?): String? {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty()) return null
        if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) return null
        val encoded = URLEncoder.encode(trimmed, "UTF-8")
        return "$baseUrl/stream/img?u=$encoded"
    }

    private suspend inline fun <reified T> getJson(path: String, query: Map<String, String> = emptyMap()): T =
        withContext(Dispatchers.IO) {
            val base = "$baseUrl$path".toHttpUrlOrNull()
                ?: throw IOException("Invalid server URL: $baseUrl")
            val urlBuilder = base.newBuilder()
            query.forEach { (k, v) -> urlBuilder.addQueryParameter(k, v) }
            val req = Request.Builder().url(urlBuilder.build()).get().build()
            httpClient.newCall(req).execute().use { res ->
                val body = res.body?.string().orEmpty()
                if (!res.isSuccessful) {
                    throw IOException("HTTP ${res.code}: ${body.take(180)}")
                }
                json.decodeFromString<T>(body)
            }
        }

    private suspend inline fun <reified T> postJson(path: String, payload: String? = null): T =
        withContext(Dispatchers.IO) {
            val reqBody = (payload ?: "{}").toRequestBody(jsonMediaType)
            val req = Request.Builder().url("$baseUrl$path").post(reqBody).build()
            httpClient.newCall(req).execute().use { res ->
                val body = res.body?.string().orEmpty()
                if (!res.isSuccessful) {
                    throw IOException("HTTP ${res.code}: ${body.take(180)}")
                }
                json.decodeFromString<T>(body)
            }
        }

    suspend fun health(): HealthResponse = getJson("/api/health")

    suspend fun getCategories(kind: String): List<CategoryDto> =
        getJson<CategoriesResponse>("/api/categories", mapOf("kind" to kind)).categories

    suspend fun getItems(
        kind: String,
        categoryId: String? = null,
        search: String? = null,
        favorites: Boolean = false,
        limit: Int = 120,
        offset: Int = 0,
    ): ItemsResponse {
        val params = mutableMapOf(
            "kind" to kind,
            "limit" to limit.toString(),
            "offset" to offset.toString(),
        )
        if (!categoryId.isNullOrBlank() && categoryId != "all") params["categoryId"] = categoryId
        if (!search.isNullOrBlank()) params["search"] = search.trim()
        if (favorites) params["favorites"] = "1"
        return getJson("/api/items", params)
    }

    suspend fun getEpg(streamId: Long): List<EpgProgramDto> =
        getJson<EpgResponse>("/api/epg/$streamId").programs

    suspend fun getSeriesDetail(seriesId: Long): SeriesDetailResponse =
        getJson("/api/series/$seriesId")

    suspend fun getFavorites(): List<MediaItemDto> =
        getJson<SimpleItemsResponse>("/api/favorites").items

    suspend fun getHistory(): List<MediaItemDto> =
        getJson<SimpleItemsResponse>("/api/history", mapOf("limit" to "30")).items

    suspend fun toggleFavorite(kind: String, id: Long): Boolean =
        postJson<ToggleFavoriteResponse>("/api/favorites/$kind/$id").isFavorite

    suspend fun recordHistory(payload: HistoryPayload) {
        withContext(Dispatchers.IO) {
            val encoded = json.encodeToString(payload)
            val req = Request.Builder()
                .url("$baseUrl/api/history")
                .post(encoded.toRequestBody(jsonMediaType))
                .build()
            runCatching { httpClient.newCall(req).execute().close() }
        }
    }
}
