package com.github.ljarka.earth

import android.util.Log
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/**
 * Serves /live/ to the page: downloads from the original services, but no more often than the data
 * changes, and falls back to the last copy when there is no connection.
 */
class LiveData(private val cacheDir: File) : WebViewAssetLoader.PathHandler {

    private class Source(val url: String, val type: String, val freshFor: Long)

    private val sources = mapOf(
        "clouds.jpg" to Source(
            "https://clouds.matteason.co.uk/images/4096x2048/clouds.jpg", "image/jpeg", TimeUnit.HOURS.toMillis(1),
        ),
        "iss.json" to Source(
            "https://api.wheretheiss.at/v1/satellites/25544/tles", "application/json", TimeUnit.HOURS.toMillis(6),
        ),
    )

    // Called on a background thread of the WebView, so blocking here is fine.
    override fun handle(path: String): WebResourceResponse {
        val source = sources[path] ?: return failure(404, "Not Found")
        val copy = File(cacheDir, path)
        val fresh = synchronized(source) {
            copy.exists() && System.currentTimeMillis() - copy.lastModified() < source.freshFor || download(source, copy)
        }
        if (!fresh && !copy.exists()) return failure(503, "Offline")
        return WebResourceResponse(source.type, null, copy.inputStream())
    }

    private fun download(source: Source, copy: File): Boolean {
        val part = File(cacheDir, "${copy.name}.part")
        val connection = URL(source.url).openConnection() as HttpURLConnection
        return try {
            connection.connectTimeout = 10_000
            connection.readTimeout = 20_000
            if (connection.responseCode != HttpURLConnection.HTTP_OK) throw IOException("HTTP ${connection.responseCode}")
            connection.inputStream.use { input -> part.outputStream().use { input.copyTo(it) } }
            part.renameTo(copy)
        } catch (e: IOException) {
            Log.w("LiveData", "Could not download ${source.url}", e)
            false
        } finally {
            connection.disconnect()
        }
    }

    private fun failure(code: Int, reason: String) =
        WebResourceResponse("text/plain", "utf-8", code, reason, emptyMap(), "".byteInputStream())
}
