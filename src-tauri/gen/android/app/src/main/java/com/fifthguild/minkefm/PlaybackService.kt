package com.fifthguild.minkefm

import android.app.PendingIntent
import android.content.Intent
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.Uri
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Metadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy
import androidx.media3.extractor.metadata.icy.IcyHeaders
import androidx.media3.extractor.metadata.icy.IcyInfo
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaLibraryService.LibraryParams
import androidx.media3.session.MediaLibraryService.MediaLibrarySession
import androidx.media3.session.MediaSession
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

/**
 * Holds the player, outside the activity.
 *
 * This is the whole reason Android does not simply reuse the webview <audio>
 * element the desktop build uses: a foreground MediaSessionService keeps
 * playing when the app is backgrounded or the screen is locked, and gives the
 * lock screen its transport controls. A webview gets suspended instead.
 *
 * Reconnection lives here for the same reason. The desktop keeps that logic in
 * JavaScript, but a backgrounded webview is throttled or suspended - which is
 * exactly when a radio most needs to recover on its own.
 *
 * A library service rather than a plain session service only so the system
 * can offer playback resumption: once the player has been paused long enough
 * for Android to drop it, or the app is gone altogether, the lock screen and
 * the shade keep a card for the last station instead of nothing. The "library"
 * is just that one station.
 */
class PlaybackService : MediaLibraryService() {

    private var session: MediaLibrarySession? = null
    private var player: ExoPlayer? = null

    /**
     * Whether the current station has ever produced sound.
     *
     * Patience is worth spending on a stream that worked and dropped; on one
     * that never connected it is just a wait before moving to the next station.
     */
    @Volatile
    private var hasPlayed = false
    private var lastUri: String? = null

    private val handler = Handler(Looper.getMainLooper())
    private var retryDelay = FIRST_RETRY_MS
    private var retryPending = false

    private var connectivity: ConnectivityManager? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    /*
     * The sleep timer runs here rather than in the webview for the same reason
     * reconnection does: it matters most with the screen locked, which is when
     * the webview's timers are throttled or stopped.
     *
     * Its own handler, because `resetBackoff` clears every callback on the
     * retry handler and would take the timer with it.
     */
    private val sleepHandler = Handler(Looper.getMainLooper())
    /** `elapsedRealtime` at which to pause, or 0 while off. */
    private var sleepEndsAt = 0L
    /** The volume before the fade began, to put back afterwards; null until it begins. */
    private var volumeBeforeFade: Float? = null

    override fun onCreate() {
        super.onCreate()
        instance = this

        // ExoPlayer does not ask for Icecast metadata on its own: without this
        // header the station simply never sends track titles, so nothing
        // downstream - artist, album, artwork, lyrics - can ever appear.
        val http = DefaultHttpDataSource.Factory()
            .setUserAgent("minke-fm/0.1")
            .setDefaultRequestProperties(
                mapOf(
                    IcyHeaders.REQUEST_HEADER_ENABLE_METADATA_NAME to
                        IcyHeaders.REQUEST_HEADER_ENABLE_METADATA_VALUE
                )
            )
            // Stations redirect between http and https constantly; ExoPlayer
            // refuses to follow that by default and the stream just fails.
            .setAllowCrossProtocolRedirects(true)
            .setReadTimeoutMs(15_000)

        /*
         * The connect timeout is the whole cost of a broken station, and it is
         * paid twice before moving on - measured at 8s each against a host that
         * accepts packets and never completes the handshake. So it is chosen
         * per situation: short while hunting for something that plays, patient
         * once a station has earned it. The factory is re-configured on each
         * load rather than fixed up front, since the answer changes.
         */
        val sources = DefaultMediaSourceFactory(
            DataSource.Factory {
                http.setConnectTimeoutMs(
                    if (hasPlayed) RECONNECT_TIMEOUT_MS else CONNECT_TIMEOUT_MS
                )
                http.createDataSource()
            }
        ).setLoadErrorHandlingPolicy(LivePolicy())

        val exo = ExoPlayer.Builder(this)
            .setMediaSourceFactory(sources)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                    .build(),
                // true: let ExoPlayer handle audio focus, so a phone call pauses
                // us and a notification ducks us without any work here.
                true
            )
            // Unplugging headphones should pause, not blast out of the speaker.
            .setHandleAudioBecomingNoisy(true)
            .build()

        exo.addListener(object : Player.Listener {
            // In-band Icecast titles are an ExoPlayer-level callback: a
            // MediaController does not receive `onMetadata`, because the
            // MediaSession protocol does not carry it. Listening here, on the
            // real player, is the only place it arrives.
            override fun onMetadata(metadata: Metadata) {
                for (i in 0 until metadata.length()) {
                    val entry = metadata.get(i)
                    if (entry is IcyInfo) {
                        entry.title?.takeIf { it.isNotBlank() }?.let { onIcyTitle?.invoke(it) }
                    }
                }
            }

            override fun onMediaItemTransition(item: MediaItem?, reason: Int) {
                val uri = item?.localConfiguration?.uri?.toString()
                // `replaceMediaItem`, used to refresh the notification's track
                // info, fires this with the same URI. Only a real station
                // change starts the patience over.
                if (uri != lastUri) {
                    lastUri = uri
                    hasPlayed = false
                    resetBackoff()
                    // At this point the item still carries the station rather
                    // than a track title, which is what a resumption card
                    // should show hours later.
                    item?.let { rememberStation(it) }
                }
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                // Sound is coming out, so whatever went wrong is behind us.
                if (isPlaying) {
                    hasPlayed = true
                    resetBackoff()
                }
                // Sound started or stopped: the listening time turns on or off with it.
                ListeningLedger.sync()
            }

            // Turned down to nothing, by the page or by the sleep timer's fade,
            // is not listening.
            override fun onVolumeChanged(volume: Float) = ListeningLedger.sync()

            override fun onPlayerError(error: PlaybackException) {
                // The load policy's own retries are already spent by the time
                // this fires. Going idle here is what would leave a station
                // silently dead until someone opened the app; instead the
                // service keeps trying on its own schedule, indefinitely.
                scheduleRetry()
            }
        })

        player = exo

        // Listening time is counted here, where the sound is (ListeningLedger.kt).
        val audio = getSystemService(AudioManager::class.java)
        ListeningLedger.attach(this, { exo.isPlaying }) {
            exo.isPlaying && exo.volume > 0f &&
                (audio == null || audio.getStreamVolume(AudioManager.STREAM_MUSIC) > 0)
        }

        // Tapping the player on the lock screen or in the shade opens the app.
        val openApp = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        session = MediaLibrarySession.Builder(this, StationPlayer(exo), LibraryCallback())
            .setSessionActivity(openApp)
            .build()

        watchNetwork()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

    /**
     * What System UI and Bluetooth need for playback resumption: a root, the
     * last station as its only child, and that station again when asked to
     * resume. Everything is answered from local storage, since the call can
     * come at boot, before there is any network.
     */
    private inner class LibraryCallback : MediaLibrarySession.Callback {

        override fun onGetLibraryRoot(
            session: MediaLibrarySession,
            browser: MediaSession.ControllerInfo,
            params: LibraryParams?
        ): ListenableFuture<LibraryResult<MediaItem>> {
            val root = MediaItem.Builder()
                .setMediaId(ROOT_ID)
                .setMediaMetadata(
                    MediaMetadata.Builder().setIsBrowsable(true).setIsPlayable(false).build()
                )
                .build()
            return Futures.immediateFuture(LibraryResult.ofItem(root, params))
        }

        override fun onGetChildren(
            session: MediaLibrarySession,
            browser: MediaSession.ControllerInfo,
            parentId: String,
            page: Int,
            pageSize: Int,
            params: LibraryParams?
        ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
            val children = if (parentId == ROOT_ID) listOfNotNull(lastStation()) else emptyList()
            return Futures.immediateFuture(LibraryResult.ofItemList(children, params))
        }

        override fun onPlaybackResumption(
            mediaSession: MediaSession,
            controller: MediaSession.ControllerInfo,
            isForPlayback: Boolean
        ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> {
            val station = lastStation()
                ?: return Futures.immediateFailedFuture(IllegalStateException("nothing played yet"))
            return Futures.immediateFuture(
                MediaSession.MediaItemsWithStartPosition(listOf(station), 0, C.TIME_UNSET)
            )
        }
    }

    private fun rememberStation(item: MediaItem) {
        val uri = item.localConfiguration?.uri ?: return
        val metadata = item.mediaMetadata
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putString(KEY_URL, uri.toString())
            .putString(KEY_TITLE, metadata.title?.toString())
            .putString(KEY_ARTIST, metadata.artist?.toString())
            .putString(KEY_ARTWORK, metadata.artworkUri?.toString())
            .apply()
    }

    private fun lastStation(): MediaItem? {
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        val url = prefs.getString(KEY_URL, null) ?: return null
        val metadata = MediaMetadata.Builder()
            .setTitle(prefs.getString(KEY_TITLE, null))
            .setArtist(prefs.getString(KEY_ARTIST, null))
            .setIsBrowsable(false)
            .setIsPlayable(true)
            .apply { prefs.getString(KEY_ARTWORK, null)?.let { setArtworkUri(Uri.parse(it)) } }
            .build()
        // A library item needs an id; the stream URL is as unique as anything.
        return MediaItem.Builder().setMediaId(url).setUri(url).setMediaMetadata(metadata).build()
    }

    /**
     * Retry policy for a live stream, and it depends entirely on whether the
     * station has played yet.
     *
     * Once a stream is established a load error is nearly always the network
     * wobbling, and the default three attempts give up long before a lift or a
     * tunnel is over. Before the first byte of audio it is the opposite: the
     * station is most likely simply broken, and every retry here is multiplied
     * by the outer backoff and by the JS attempt counter above it - which is
     * what made a dead station take minutes to be skipped instead of seconds.
     */
    private inner class LivePolicy : DefaultLoadErrorHandlingPolicy() {
        override fun getMinimumLoadableRetryCount(dataType: Int): Int =
            if (hasPlayed) LOAD_RETRIES_PLAYING else LOAD_RETRIES_CONNECTING

        override fun getRetryDelayMsFor(info: LoadErrorHandlingPolicy.LoadErrorInfo): Long {
            // 1s, 2s, 4s... rather than the default's flat short waits.
            val step = (info.errorCount - 1).coerceIn(0, 4)
            return (FIRST_RETRY_MS shl step).coerceAtMost(MAX_RETRY_MS)
        }
    }

    /** Queues another attempt, backing off so a dead host is not hammered. */
    private fun scheduleRetry() {
        if (retryPending) return
        retryPending = true

        handler.postDelayed({
            retryPending = false
            val target = player ?: return@postDelayed
            // Only if playback is still wanted: a user pause must not be undone
            // by a reconnect that was already in flight.
            if (target.playWhenReady) target.prepare()
        }, retryDelay)

        retryDelay = (retryDelay * 2).coerceAtMost(MAX_RETRY_MS)
    }

    private fun resetBackoff() {
        retryDelay = FIRST_RETRY_MS
        handler.removeCallbacksAndMessages(null)
        retryPending = false
    }

    /**
     * Recover the moment the network comes back.
     *
     * Without this the stream would sit out whatever backoff it had reached -
     * up to half a minute of silence after the signal returned. It also covers
     * the handover between wifi and mobile data, which has no desktop
     * equivalent: the old connection dies and a different one appears.
     */
    private fun watchNetwork() {
        val manager = getSystemService(ConnectivityManager::class.java) ?: return

        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                handler.post {
                    val target = player ?: return@post
                    if (target.playerError != null && target.playWhenReady) {
                        resetBackoff()
                        target.prepare()
                    }
                }
            }
        }

        val request = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()

        runCatching { manager.registerNetworkCallback(request, callback) }
            .onSuccess {
                connectivity = manager
                networkCallback = callback
            }
    }

    /**
     * A radio has no playlist, so the notification's next/previous buttons must
     * mean "next station". Media3 hides those buttons unless the player claims
     * the commands, so they are advertised here and the actual seek is replaced
     * by a callback the plugin turns into an event.
     */
    private inner class StationPlayer(player: Player) : ForwardingPlayer(player) {

        override fun getAvailableCommands(): Player.Commands =
            super.getAvailableCommands()
                .buildUpon()
                .addAll(COMMAND_SEEK_TO_NEXT, COMMAND_SEEK_TO_PREVIOUS)
                .build()

        override fun isCommandAvailable(command: Int): Boolean = when (command) {
            COMMAND_SEEK_TO_NEXT, COMMAND_SEEK_TO_PREVIOUS -> true
            else -> super.isCommandAvailable(command)
        }

        override fun seekToNext() {
            wakeIfFading()
            onStationChange?.invoke(true)
        }

        override fun seekToNextMediaItem() {
            wakeIfFading()
            onStationChange?.invoke(true)
        }

        override fun seekToPrevious() {
            wakeIfFading()
            onStationChange?.invoke(false)
        }

        override fun seekToPreviousMediaItem() {
            wakeIfFading()
            onStationChange?.invoke(false)
        }

        /*
         * A stream this player has no source for (a manifest format it lacks a module for)
         * throws while the item is being set, before anything replaces the station that is
         * playing. Left alone, the old station played on under the new one's name and nothing
         * told the app. Instead: stop, clear, and report it, so the app moves on.
         */
        private fun settingItems(items: List<MediaItem>, set: () -> Unit) {
            try {
                set()
            } catch (e: IllegalStateException) {
                wrappedPlayer.stop()
                wrappedPlayer.clearMediaItems()
                onUnplayable?.invoke(items.firstOrNull()?.localConfiguration?.uri?.toString() ?: "")
            }
        }

        override fun setMediaItem(mediaItem: MediaItem) =
            settingItems(listOf(mediaItem)) { super.setMediaItem(mediaItem) }

        override fun setMediaItem(mediaItem: MediaItem, resetPosition: Boolean) =
            settingItems(listOf(mediaItem)) { super.setMediaItem(mediaItem, resetPosition) }

        override fun setMediaItem(mediaItem: MediaItem, startPositionMs: Long) =
            settingItems(listOf(mediaItem)) { super.setMediaItem(mediaItem, startPositionMs) }

        override fun setMediaItems(mediaItems: MutableList<MediaItem>) =
            settingItems(mediaItems) { super.setMediaItems(mediaItems) }

        override fun setMediaItems(mediaItems: MutableList<MediaItem>, resetPosition: Boolean) =
            settingItems(mediaItems) { super.setMediaItems(mediaItems, resetPosition) }

        override fun setMediaItems(mediaItems: MutableList<MediaItem>, startIndex: Int, startPositionMs: Long) =
            settingItems(mediaItems) { super.setMediaItems(mediaItems, startIndex, startPositionMs) }

        override fun play() {
            wakeIfFading()
            super.play()
        }

        override fun pause() {
            wakeIfFading()
            super.pause()
        }

        override fun setPlayWhenReady(playWhenReady: Boolean) {
            wakeIfFading()
            super.setPlayWhenReady(playWhenReady)
        }
    }

    private fun startSleep(durationMs: Long) {
        restoreFadedVolume()
        sleepHandler.removeCallbacksAndMessages(null)
        sleepEndsAt = SystemClock.elapsedRealtime() + durationMs
        sleepHandler.post(sleepTick)
    }

    /** Off, with the sound back where it was. Returns whether a timer was running. */
    private fun cancelSleep(): Boolean {
        if (sleepEndsAt == 0L) return false
        sleepHandler.removeCallbacksAndMessages(null)
        sleepEndsAt = 0L
        restoreFadedVolume()
        return true
    }

    private fun restoreFadedVolume() {
        volumeBeforeFade?.let { player?.volume = it }
        volumeBeforeFade = null
    }

    private val sleepTick = object : Runnable {
        override fun run() {
            val target = player ?: return
            val left = sleepEndsAt - SystemClock.elapsedRealtime()

            if (left <= 0) {
                // Paused before the volume goes back, or the last instant of
                // the station would come back at full volume.
                target.pause()
                cancelSleep()
                onSleepTimerOver?.invoke(true)
                return
            }

            if (left < SLEEP_FADE_MS) {
                val base = volumeBeforeFade ?: target.volume.also { volumeBeforeFade = it }
                target.volume = base * (left.toFloat() / SLEEP_FADE_MS)
            }

            // Handler delays stop while the CPU sleeps, so a long one could
            // overshoot; the cap keeps any drift under a minute, and `left` is
            // measured on the real clock each time anyway.
            val next = if (left < SLEEP_FADE_MS) SLEEP_FADE_TICK_MS
            else minOf(left - SLEEP_FADE_MS, SLEEP_IDLE_TICK_MS).coerceAtLeast(SLEEP_FADE_TICK_MS)
            sleepHandler.postDelayed(this, next)
        }
    }

    /**
     * Someone pressed a lock screen, notification or headphone button during
     * the fade - they are awake. Mirrors what touching the app does on desktop.
     * Before the fade the timer is left alone: setting it and then changing
     * station is the normal order.
     */
    private fun wakeIfFading() {
        if (volumeBeforeFade == null) return
        if (cancelSleep()) onSleepTimerOver?.invoke(false)
    }

    override fun onDestroy() {
        ListeningLedger.detach()
        sleepHandler.removeCallbacksAndMessages(null)
        handler.removeCallbacksAndMessages(null)
        networkCallback?.let { callback ->
            runCatching { connectivity?.unregisterNetworkCallback(callback) }
        }
        networkCallback = null
        connectivity = null

        session?.run {
            player.release()
            release()
        }
        session = null
        player = null
        if (instance === this) instance = null
        super.onDestroy()
    }

    companion object {
        private const val ROOT_ID = "root"

        /** Where the last station is kept for resumption. */
        private const val PREFS = "playback"
        private const val KEY_URL = "url"
        private const val KEY_TITLE = "title"
        private const val KEY_ARTIST = "artist"
        private const val KEY_ARTWORK = "artwork"

        /**
         * Waiting on a first connect. A radio server that cannot complete a TCP
         * handshake in five seconds is not going to stream well, and every
         * second here is silence while hunting for a station that works.
         */
        private const val CONNECT_TIMEOUT_MS = 5_000

        /**
         * Waiting on a station that has already played. Worth more patience:
         * this is a phone on a bad connection, not a dead host.
         */
        private const val RECONNECT_TIMEOUT_MS = 12_000

        /** How long the first retry waits; each further one doubles it. */
        private const val FIRST_RETRY_MS = 1_000L

        /** Ceiling on the backoff. The network callback usually beats it. */
        private const val MAX_RETRY_MS = 30_000L

        /**
         * Load retries once the stream is running: these ride out a blip inside
         * a connected stream, while riding out a real outage is the retry
         * loop's job.
         */
        private const val LOAD_RETRIES_PLAYING = 3

        /**
         * And none at all before the first sound. The layer above already
         * allows a second attempt, so a station still gets two chances to
         * connect - it just gets them in seconds rather than minutes.
         */
        private const val LOAD_RETRIES_CONNECTING = 0

        /**
         * Set by the plugin. `true` means next station, `false` previous.
         * Lives here because the notification's buttons reach the service, not
         * the activity, and the activity may not even exist.
         */
        @Volatile
        var onStationChange: ((Boolean) -> Unit)? = null

        /** Set by the plugin. A station's stream is one this player cannot play at all. */
        @Volatile
        var onUnplayable: ((String) -> Unit)? = null

        /** Set by the plugin. Carries the station's announced track title. */
        @Volatile
        var onIcyTitle: ((String) -> Unit)? = null

        /**
         * Set by the plugin. The sleep timer is over: `true` when it ran out and
         * paused playback, `false` when a button press during the fade called
         * it off.
         */
        @Volatile
        var onSleepTimerOver: ((Boolean) -> Unit)? = null

        /** The fade over the sleep timer's last stretch; matches the desktop. */
        private const val SLEEP_FADE_MS = 30_000L

        /** Often enough during the fade that it sounds smooth rather than stepped. */
        private const val SLEEP_FADE_TICK_MS = 250L

        /** Before the fade there is nothing to do, so wake up rarely. */
        private const val SLEEP_IDLE_TICK_MS = 60_000L

        /** Starts the sleep timer, or with 0 turns it off. Main thread only. */
        fun setSleepTimer(durationMs: Long) {
            val service = instance ?: return
            if (durationMs > 0) service.startSleep(durationMs) else service.cancelSleep()
        }

        @Volatile
        private var instance: PlaybackService? = null

        /**
         * Ends playback for good.
         *
         * `stopService` alone does nothing while a controller is bound, so the
         * caller releases that first; this then silences the player and lets
         * the service go, taking the notification with it.
         */
        fun shutdown() {
            instance?.let { service ->
                service.resetBackoff()
                service.session?.player?.stop()
                service.stopSelf()
            }
        }
    }
}
