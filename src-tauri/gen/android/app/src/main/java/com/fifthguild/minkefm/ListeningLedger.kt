package com.fifthguild.minkefm

import android.content.Context
import android.content.SharedPreferences
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import org.json.JSONObject

/**
 * How long the radio has actually been listened to, per *tag*.
 *
 * A tag is whatever the page says the playing station counts towards - a genre
 * and a country, "rock|DE" - and means nothing here; the page adds the tags up
 * (src/services/useListening.ts). This only measures and keeps.
 *
 * It is here rather than in the page for the reason the sleep timer and the
 * reconnecting are: a radio is listened to with the screen locked, and that is
 * exactly when the webview's timers stop. The service is alive whenever there is
 * sound, so it does the counting.
 *
 * Only audible time counts: the player really producing sound, with its own
 * volume and the phone's media volume both above nothing. Time is taken from
 * `elapsedRealtime` between one look and the next, never from how often a timer
 * fired, so a delayed tick costs nothing.
 *
 * Written to storage every time a minute fills, and whenever the sound stops or
 * the tag changes, so nothing is left waiting in memory. Main thread only.
 */
object ListeningLedger {

    private const val PREFS = "listening"
    private const val KEY_LEDGER = "ledger"
    private const val KEY_TAG = "tag"

    private const val MINUTE_MS = 60_000L

    /** How often to look while there is sound: this is how late a phone muted by its volume keys is noticed. */
    private const val TICK_MS = 10_000L

    /** No stretch between two looks is believed to be longer than this. */
    private const val MAX_STRETCH_MS = 5 * 60_000L

    private var prefs: SharedPreferences? = null

    /** Milliseconds listened, per tag. */
    private val listened = HashMap<String, Long>()
    private var tag = ""

    private var audible = false
    private var since = 0L
    private var unsaved = false

    /** Set by the service: is sound coming out right now? */
    private var isAudible: (() -> Boolean)? = null

    /** Set by the service: is the player playing at all, heard or not? */
    private var isPlaying: (() -> Boolean)? = null

    /** Its own handler: the service's retry handler is cleared on every reconnect. */
    private val handler = Handler(Looper.getMainLooper())
    private val tick = Runnable { sync() }

    /** Set by the plugin: a tag has just filled another minute. Seconds in all for it. */
    @Volatile
    var onMinute: ((String, Long) -> Unit)? = null

    /** Safe to call from both the service and the plugin; whichever comes first loads it. */
    fun init(context: Context) {
        if (prefs != null) return
        val store = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs = store
        // The tag is kept too: the system can resume the last station from the
        // lock screen with no page there to say what it is.
        tag = store.getString(KEY_TAG, "") ?: ""
        runCatching {
            val saved = JSONObject(store.getString(KEY_LEDGER, "{}") ?: "{}")
            for (key in saved.keys()) listened[key] = saved.optLong(key, 0L)
        }
    }

    fun attach(context: Context, playingNow: () -> Boolean, audibleNow: () -> Boolean) {
        init(context)
        isPlaying = playingNow
        isAudible = audibleNow
        sync()
    }

    fun detach() {
        sync()
        isAudible = null
        isPlaying = null
        audible = false
        handler.removeCallbacks(tick)
        save()
    }

    /**
     * Credits the time since the last look, if there was sound through it, and
     * looks again. Called whenever anything that decides audibility changes, and
     * on a slow tick in between.
     */
    fun sync() {
        val now = SystemClock.elapsedRealtime()
        if (audible && tag.isNotEmpty()) {
            val stretch = (now - since).coerceIn(0L, MAX_STRETCH_MS)
            if (stretch > 0) {
                val before = listened[tag] ?: 0L
                val after = before + stretch
                listened[tag] = after
                unsaved = true
                if (after / MINUTE_MS > before / MINUTE_MS) {
                    save()
                    onMinute?.invoke(tag, after / 1000)
                }
            }
        }

        val was = audible
        audible = isAudible?.invoke() ?: false
        since = now
        // The sound stopped: what was heard is written down now.
        if (was && !audible) save()

        // Keep looking for as long as it plays, heard or not: the phone's volume
        // keys announce nothing, so a phone turned back up from zero is only
        // noticed by looking. Stopping at "not audible" left the count off for good.
        handler.removeCallbacks(tick)
        if (isPlaying?.invoke() == true) handler.postDelayed(tick, TICK_MS)
    }

    /** What the time counts towards from now on. */
    fun setTag(next: String) {
        if (next == tag) return
        sync()
        tag = next
        unsaved = true
        save()
    }

    /** Seconds per tag, as of this moment. */
    fun snapshot(): JSONObject {
        sync()
        val entries = JSONObject()
        for ((key, millis) in listened) entries.put(key, millis / 1000.0)
        return entries
    }

    private fun save() {
        if (!unsaved) return
        val store = prefs ?: return
        unsaved = false
        val ledger = JSONObject()
        for ((key, millis) in listened) ledger.put(key, millis)
        store.edit().putString(KEY_LEDGER, ledger.toString()).putString(KEY_TAG, tag).apply()
    }
}
