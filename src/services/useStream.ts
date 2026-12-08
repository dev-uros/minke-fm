import {computed, ref, Ref, watch} from "vue";
import {invoke} from "@tauri-apps/api/core";
import {FormattedStation, Genre} from "../types";
import {getRandomStation} from "./useRandomStation.ts";
import {useConnectivity} from "./useConnectivity.ts";
import {AudioEngine, useAudioEngine} from "./useAudioEngine.ts";
import {useNativePlayer} from "./useNativePlayer.ts";
import {useNowPlaying} from "./useNowPlaying.ts";
import {DEFAULT_GENRE, genreLabel} from "./useGenres.ts";
import {clearStationCache, fetchGenre, loadCachedGenre} from "./useStationsApi.ts";
import {fallbackStations} from "./useFallbackStations.ts";
import {refreshFallback} from "./useRemoteFallback.ts";
import {loadLastStation, loadLastVolume, saveLastStation, saveLastVolume} from "./useLastSession.ts";
import {useSleepTimer} from "./useSleepTimer.ts";
import {recordTrack} from "./useTrackHistory.ts";
import {listeningTag, lookUpCountryCode, useListening} from "./useListening.ts";

export function useStream(mobile = false) {

    const connectivity = useConnectivity();
    const online = connectivity.online;

    /** Only genres the user has actually visited are held in memory. */
    const stations: Ref<Record<Genre, FormattedStation[]>> = ref({});
    const currentGenre: Ref<Genre> = ref(DEFAULT_GENRE);
    const currentlyPlaying: Ref<FormattedStation | null> = ref(null);
    /**
     * Stations played before the current one, most recent last, so "previous"
     * can keep walking back instead of bouncing between the last two. Nothing
     * on screen shows it, so it is a plain array rather than a ref.
     */
    let history: FormattedStation[] = [];
    const streamVolume = ref(loadLastVolume() ?? 1);
    const shuffle = ref(false);

    const genreLoading = ref(false);
    /** Set when a genre was reachable but had nothing playable in it. */
    const genreEmpty = ref(false);
    /** Set when no mirror could hand over the genre's list - not the same as empty. */
    const genreUnreachable = ref(false);
    /** Set when the directory failed and the genre is down to its bundled stand-in. */
    const genreFallback = ref(false);

    const genreList = (genre: Genre | undefined): FormattedStation[] =>
        genre ? stations.value[genre] ?? [] : [];

    const stationListByGenre = computed(() => genreList(currentGenre.value));
    const stationsCount = computed(() => stationListByGenre.value.length);
    /** The genre as the deck shows it: a country by its name, not its key. */
    const currentGenreLabel = computed(() => genreLabel(currentGenre.value));

    /** Listening time: counted by the player, filed under what the station is (useListening.ts). */
    const listening = useListening(mobile);

    // Same interface either way. On Android playback lives in a Kotlin service
    // so it survives the screen locking; on desktop it is a webview <audio>.
    const shared = {
        isOnline: () => connectivity.online.value,
        onReachable: connectivity.reportReachable,
        onUnreachable: connectivity.reportUnreachable,
        onStationDead: (dead: {id: string}, everPlayed: boolean) =>
            skipDeadStation(dead.id, everPlayed)
    };

    const engine: AudioEngine = mobile
        ? useNativePlayer({
            ...shared,
            // The lock screen's skip buttons reach the service, which has no
            // idea what the station list looks like.
            onSkip: forward => (forward ? playNextStation() : playPreviousStation()),
            // `sleepTimer` is created below; this only runs once it exists.
            onSleepTimerOver: () => sleepTimer.clear()
        })
        : useAudioEngine({...shared, onAudible: listening.add});

    /** Only the very first connect blanks the UI; reconnects keep the station visible. */
    const streamLoading = computed(() => engine.state.value === 'connecting');
    const reconnecting = computed(() => engine.state.value === 'reconnecting');
    const isPlaying = computed(() => engine.state.value === 'playing');
    const needsGesture = computed(() => engine.state.value === 'blocked');
    const reconnectAttempt = computed(() => engine.attempt.value);

    const {
        nowPlaying,
        lyrics,
        stationHasMetadata,
        reset: resetNowPlaying,
        dispose: disposeNowPlaying
    } = useNowPlaying(() => currentlyPlaying.value?.name ?? null);

    /**
     * Route the stream through the Rust ICY proxy so we can read track metadata.
     * If the proxy is unavailable we play the station directly - that costs the
     * track title, never the audio.
     */
    const resolveStreamUrl = async (url: string): Promise<string> => {
        // ExoPlayer parses Icecast metadata natively, so routing through the
        // proxy on Android would only strip the very titles we want.
        if (mobile) return url;
        try {
            return await invoke<string>('prepare_stream', {url});
        } catch {
            return url;
        }
    };

    /** Guards against an earlier, slower resolve landing after a later one. */
    let playRequest = 0;

    /** Enough to retrace an evening's channel surfing, not a log of it. */
    const HISTORY_LIMIT = 20;

    /**
     * `remember` is false only when stepping back through the history itself -
     * otherwise going back would push the station we left, and "previous"
     * would ping-pong between two stations again.
     */
    const playStation = async (station: FormattedStation | undefined, remember = true) => {
        if (!station) return;
        const leaving = currentlyPlaying.value;
        if (remember && leaving && leaving.id !== station.id && history[history.length - 1]?.id !== leaving.id) {
            history.push(leaving);
            if (history.length > HISTORY_LIMIT) history.shift();
        }
        // Set it up front rather than waiting for a 'play' event, so the UI is
        // honest about what we are trying to play even while reconnecting.
        currentlyPlaying.value = station;
        currentGenre.value = station.type;
        resetNowPlaying();
        if (genreList(station.type).length === 0) void showGenreOf(station);

        const request = ++playRequest;
        const url = await resolveStreamUrl(station.url);
        if (request !== playRequest) return;

        // From here on, what is heard counts towards this station's genre and country.
        listening.setTag(listeningTag(station));
        if (!station.countryCode) void fileUnderCountry(station);

        engine.play({
            id: station.id,
            url,
            // Ignored by the desktop engine; this is what a lock screen shows.
            title: station.name,
            artist: genreLabel(station.type)
        });
    };

    /**
     * A station saved before stations kept their country - an old favourite, a
     * cached list - is looked up once, so its time reaches the country as well.
     */
    const fileUnderCountry = async (station: FormattedStation) => {
        const countryCode = await lookUpCountryCode(station.id);
        // By id: `currentlyPlaying` hands back a reactive copy, never `station` itself.
        if (!countryCode || currentlyPlaying.value?.id !== station.id) return;
        listening.setTag(listeningTag({...station, countryCode}));
    };

    /**
     * The station could not be reached while our own connection was fine, so
     * move on. A station that never produced a byte is a bad entry and gets
     * pruned; one that worked and has since gone down stays in the list, since
     * it is probably a temporary outage on their side.
     */
    async function skipDeadStation(stationId: string, everPlayed: boolean) {
        const current = currentlyPlaying.value;
        if (!current) return;

        // Whether it never answered or has gone down, stepping back onto it
        // would only land on the same silence.
        history = history.filter(station => station.id !== stationId);

        // A station resumed from last time, or played from favourites, arrives
        // without its genre's list. Fetch it rather than declaring the genre
        // empty just because nothing had loaded it yet.
        await ensureStations(current.type);
        if (currentlyPlaying.value !== current) return;

        // Read back through the ref: a freshly fetched list comes back raw, and
        // the splice below has to be seen by the station count.
        const list = genreList(current.type);
        const index = list.findIndex(station => station.id === stationId);

        if (!everPlayed && index !== -1) {
            list.splice(index, 1);
        }

        if (list.length === 0) {
            console.error(`No stations left for genre: ${current.type}`);
            currentlyPlaying.value = null;
            genreEmpty.value = true;
            return;
        }

        if (shuffle.value) {
            void playStation(getRandomStation(list, stationId));
            return;
        }

        if (index === -1) {
            void playStation(list[0]);
            return;
        }

        // After a splice `index` already points at the next station; without one
        // we still have to step past the station we just gave up on.
        const nextIndex = everPlayed ? index + 1 : index;
        void playStation(list[nextIndex % list.length]);
    }

    /** Guards against a slow genre load landing after the user moved on. */
    let genreRequest = 0;

    /**
     * Load a genre's stations, serving whatever is already on the device first
     * so switching feels instant, then refreshing in the background when that
     * is stale.
     *
     * "On the device" is the IndexedDB cache, or for a genre never cached, the
     * favourites and bundled top stations from `fallbackStations`. Those stand
     * in until the full list arrives - a whole tag can take over a minute to
     * download - and stay if the directory is down, which is what they are for.
     */
    const loadGenre = async (genre: Genre): Promise<FormattedStation[]> => {
        const request = ++genreRequest;
        // A refresh still running for the genre we left would otherwise leave
        // this set, since only the current request may clear it.
        genreLoading.value = false;

        const cached = await loadCachedGenre(genre);
        if (cached?.fresh) {
            stations.value = {...stations.value, [genre]: cached.stations};
            return cached.stations;
        }

        const standIn = cached?.stations ?? await fallbackStations(genre);
        if (standIn.length === 0) return refreshGenre(genre, request, 'none');

        stations.value = {...stations.value, [genre]: standIn};
        void refreshGenre(genre, request, cached ? 'cache' : 'bundle');
        return standIn;
    };

    /**
     * Fetch the full list. `standIn` is what is already playing meanwhile: with
     * one, a failure keeps it (and says so, if it is only the bundled list);
     * with none, the failure is the caller's to show.
     */
    const refreshGenre = async (
        genre: Genre,
        request: number,
        standIn: 'none' | 'cache' | 'bundle'
    ): Promise<FormattedStation[]> => {
        // A stale cache is thousands of stations already; only a short list is
        // worth announcing that more are on the way.
        if (standIn !== 'cache') genreLoading.value = true;
        try {
            const fresh = await fetchGenre(genre);
            stations.value = {...stations.value, [genre]: fresh};
            if (request === genreRequest) genreFallback.value = false;
            return fresh;
        } catch (error) {
            connectivity.reportUnreachable();
            if (standIn === 'none') throw error;
            if (request === genreRequest && standIn === 'bundle') genreFallback.value = true;
            return genreList(genre);
        } finally {
            if (request === genreRequest) genreLoading.value = false;
        }
    };

    /** "Try again" while on a bundled stand-in: go back for the full list. */
    const retryGenre = () => {
        genreFallback.value = false;
        void refreshGenre(currentGenre.value, ++genreRequest, 'bundle');
    };

    const changeGenre = async (genre: Genre) => {
        if (genre === currentGenre.value && stationsCount.value > 0) return;

        currentGenre.value = genre;
        genreEmpty.value = false;
        genreUnreachable.value = false;
        genreFallback.value = false;

        let list: FormattedStation[];
        try {
            list = await loadGenre(genre);
        } catch {
            if (currentGenre.value === genre) genreUnreachable.value = true;
            return;
        }
        if (currentGenre.value !== genre) return;

        if (list.length === 0) {
            genreEmpty.value = true;
            return;
        }

        await playStation(shuffle.value ? getRandomStation(list, '') : list[0]);
    };

    /**
     * Startup: back to the station that was playing when the app was closed,
     * or the default genre on a first run.
     *
     * The remembered station starts first, then its genre's list loads behind
     * it - a start always loaded a genre, so this costs no more data than it
     * did, and without it the deck reads "(0)" stations until something asks.
     */
    const getStations = async () => {
        // Once the radio has had a moment to start: this week's stand-in stations,
        // if the ones on the device are older than that.
        setTimeout(() => void refreshFallback(), 20_000);

        const last = loadLastStation();
        if (last) {
            await playStation(last);
            void ensureStations(last.type);
            return;
        }
        await changeGenre(DEFAULT_GENRE);
    };

    /**
     * Back to how the app starts on a clean machine.
     *
     * Not a reload of the current genre: `changeGenre` deliberately does nothing
     * when asked for the genre already playing, so reset has to clear the state
     * out first. The station cache goes too, otherwise "reset" would hand back
     * the same list this session had already pruned dead stations from.
     *
     * Favourites and volume are left alone - those are the user's, not the
     * radio's.
     */
    const resetAll = async () => {
        engine.stop();
        await clearStationCache();

        stations.value = {};
        currentlyPlaying.value = null;
        history = [];
        shuffle.value = false;
        genreEmpty.value = false;
        genreUnreachable.value = false;
        genreFallback.value = false;
        currentGenre.value = DEFAULT_GENRE;
        resetNowPlaying();

        await changeGenre(DEFAULT_GENRE);
    };

    /**
     * The current genre's stations, fetched now if they are not already here.
     *
     * Playing a favourite switches the genre without loading its list: pulling a
     * whole tag - megabytes for something like rock - to play one station nobody
     * asked to browse would spend a lot of someone's mobile data for nothing. So
     * the list is fetched at the moment it is actually needed instead, which is
     * opening the station list or stepping to the next station. Before this, a
     * favourite from an unvisited genre left `next` and `previous` silently
     * doing nothing and the search list empty.
     */
    const ensureStations = async (genre: Genre): Promise<FormattedStation[]> => {
        const existing = genreList(genre);
        if (existing.length > 0) return existing;

        try {
            return await loadGenre(genre);
        } catch {
            return [];
        }
    };

    /**
     * A station played without its genre's list - a favourite, mostly - left the
     * deck reading "rock (0)". What the device already has is shown at once, and
     * costs nothing. With nothing cached, the desktop fetches the list; the phone
     * still waits until it is needed (above), since that is someone's mobile data.
     */
    const showGenreOf = async (station: FormattedStation) => {
        const genre = station.type;
        const cached = await loadCachedGenre(genre).catch(() => null);
        if (genreList(genre).length > 0) return;
        if (cached?.stations.length) {
            stations.value = {...stations.value, [genre]: cached.stations};
            return;
        }
        // By id: `currentlyPlaying` hands back a reactive copy, never `station` itself.
        if (!mobile && currentlyPlaying.value?.id === station.id) void ensureStations(genre);
    };

    /** For the callers that only know they are about to show the list. */
    const ensureCurrentStations = () => ensureStations(currentGenre.value);

    const playNextStation = async () => {
        const current = currentlyPlaying.value;
        if (!current) return;

        const list = await ensureStations(current.type);
        if (list.length === 0) return;

        if (shuffle.value) {
            void playStation(getRandomStation(list, current.id));
            return;
        }

        const index = list.findIndex(station => station.id === current.id);
        void playStation(list[(index + 1) % list.length]);
    };

    const playPreviousStation = () => {
        const previous = history.pop();
        if (previous) void playStation(previous, false);
    };

    const streamStation = (station: FormattedStation) => void playStation(station);

    const reloadStream = () => {
        if (currentlyPlaying.value) {
            void playStation(currentlyPlaying.value);
        }
    };

    const toggleStream = () => engine.toggle();
    const toggleShuffle = () => {
        shuffle.value = !shuffle.value;
    };

    const sleepTimer = useSleepTimer({
        pause: () => engine.pause(),
        native: engine.setSleepTimer
    });

    /** What is actually heard: the setting, scaled down while the sleep timer fades out. */
    const effectiveVolume = computed(() => streamVolume.value * sleepTimer.fade.value);

    watch(effectiveVolume, value => engine.setVolume(value), {immediate: true});
    watch(streamVolume, saveLastVolume);

    // Saved once it actually plays, not when picked, so a station that never
    // answered is not what the next start tries first.
    watch(isPlaying, playing => {
        if (playing && currentlyPlaying.value) saveLastStation(currentlyPlaying.value);
        // Paused, dropped or stopped: what was heard so far is written down now,
        // rather than waiting for a minute that may never fill.
        if (!playing) listening.flush();
    });

    // Into the history as soon as it is confirmed, and again when its album
    // lands. 'sync' so two titles arriving in one tick - a backgrounded webview
    // catching up - are not batched into one.
    watch(nowPlaying, track => {
        const station = currentlyPlaying.value?.name;
        if (track && station) recordTrack(track, station);
    }, {flush: 'sync'});

    // A confirmed track replaces the station name on the lock screen. Only the
    // native player implements this; on desktop the call simply is not there.
    watch(nowPlaying, track => {
        if (!engine.setMetadata) return;
        engine.setMetadata(
            track
                ? {title: track.song, artist: track.artist, artwork: track.artwork}
                : {title: currentlyPlaying.value?.name, artist: genreLabel(currentGenre.value)}
        );
    });

    const dispose = () => {
        sleepTimer.dispose();
        engine.destroy();
        connectivity.dispose();
        disposeNowPlaying();
    };

    return {
        nowPlaying,
        lyrics,
        stationHasMetadata,
        currentlyPlaying,
        currentGenre,
        currentGenreLabel,
        genreLoading,
        genreEmpty,
        genreUnreachable,
        genreFallback,
        streamVolume,
        stationsCount,
        streamLoading,
        reconnecting,
        isPlaying,
        needsGesture,
        reconnectAttempt,
        shuffle,
        stationListByGenre,
        ensureCurrentStations,
        getStations,
        resetAll,
        toggleStream,
        unload: dispose,
        playNextStation,
        changeGenre,
        retryGenre,
        toggleShuffle,
        playPreviousStation,
        streamStation,
        reloadStream,
        effectiveVolume,
        listeningLedger: listening.ledger,
        sleepTimeLeft: sleepTimer.timeLeft,
        cycleSleepTimer: sleepTimer.cycle,
        cancelSleepTimer: sleepTimer.cancel,
        wakeSleepTimer: sleepTimer.wake,
        online
    };
}
