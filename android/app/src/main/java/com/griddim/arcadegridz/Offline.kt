/*! Copyright (c) 2026 BDC / ArcadeGridz / GRiDDiM. All rights reserved. Do not copy, redistribute or use for AI training. */
package com.griddim.arcadegridz

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceResponse
import java.io.FileNotFoundException

/**
 * Offline games: web games whose files ship inside the APK (assets/offline/ mirrors the site's paths), served to the
 * game WebView from https://appassets.androidplatform.net/ so they play with no connection.
 * Online, the app still plays them from arcadegridz.com (newest version, scores post); offline it falls back to the
 * bundled copy. Offline-ready games stay in the grid while offline even when BETAS & ALPHAS is off, because they are
 * the only games that can run then.
 * To add a game: copy its files (plus anything shared it loads, e.g. /arcade-shell.js) into assets/offline/ at the same
 * paths as on the site, and add an entry to [OFFLINE_GAMES].
 */
object Offline {
    const val HOST = "appassets.androidplatform.net"
    const val ORIGIN = "https://$HOST"

    /** game id -> page inside assets/offline/ */
    val OFFLINE_GAMES = mapOf("ugly-pets" to "uglypets/index.html")

    /** catalog entries used when the saved catalog doesn't have the game yet (first run offline, old cache) */
    val BUILTIN = listOf(
        GameEntry(
            "ugly-pets", "UGLY PETS", "strategy", "3V3 PET BATTLES", "beta",
            "The pet battle minigame from BDC's Ugly Pets Pack, made for phones. Pick a team of three from twenty pets, swap them mid-battle, run the GAUNTLET or take on three bosses. Plays offline.",
            "$SITE/assets/game-cards/ugly-pets-art-v1.jpg", "green", "UP",
            potato = true, touch = true, playable = true, trailer = false, released = "2026-12-16", multiplayer = "",
            runtimeType = "web", url = "$SITE/?host=winapp&play=ugly-pets"
        )
    )

    fun has(id: String) = OFFLINE_GAMES.containsKey(id)

    /** the bundled copy of [g], or null if it has none */
    fun bundled(g: GameEntry): GameEntry? = OFFLINE_GAMES[g.id]?.let { g.copy(url = "$ORIGIN/$it?host=winapp&play=${g.id}&offline=1") }

    fun withBuiltins(list: List<GameEntry>): List<GameEntry> = list + BUILTIN.filter { b -> list.none { it.id == b.id } }

    private val MIME = mapOf(
        "html" to "text/html", "htm" to "text/html", "js" to "text/javascript", "mjs" to "text/javascript", "json" to "application/json",
        "css" to "text/css", "webp" to "image/webp", "png" to "image/png", "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "gif" to "image/gif",
        "svg" to "image/svg+xml", "ico" to "image/x-icon", "ogg" to "audio/ogg", "mp3" to "audio/mpeg", "wav" to "audio/wav",
        "woff" to "font/woff", "woff2" to "font/woff2", "ttf" to "font/ttf", "txt" to "text/plain"
    )

    /** WebView request for the offline host -> the asset, or a 404 (never the network) */
    fun respond(ctx: Context, uri: Uri): WebResourceResponse? {
        if (uri.host != HOST) return null
        var path = (uri.path ?: "/").trimStart('/')
        if (path.isEmpty() || path.endsWith("/")) path += "index.html"
        if (path.contains("..")) return notFound()
        val ext = path.substringAfterLast('.', "").lowercase()
        val mime = MIME[ext] ?: "application/octet-stream"
        return try {
            val stream = ctx.assets.open("offline/$path")
            WebResourceResponse(mime, if (mime.startsWith("text/") || ext == "json") "utf-8" else null, 200, "OK",
                mapOf("Access-Control-Allow-Origin" to "*", "Cache-Control" to "no-cache"), stream)
        } catch (_: FileNotFoundException) { notFound() } catch (_: Exception) { notFound() }
    }

    private fun notFound() = WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), "not found".byteInputStream())

    /** card art etc. that also ships in the APK: arcadegridz.com/<path> -> assets/offline/<path> */
    fun assetBytes(ctx: Context, url: String): ByteArray? {
        if (!url.startsWith("$SITE/")) return null
        val path = url.removePrefix("$SITE/").substringBefore('?')
        return try { ctx.assets.open("offline/$path").use { it.readBytes() } } catch (_: Exception) { null }
    }
}
