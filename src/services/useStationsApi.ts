import {FormattedStation, Genre, Station} from "../types";
import {formatStations} from "./useStationFormat.ts";
import {clearGenres, readGenre, writeGenre} from "./useStationCache.ts";
import {OTHER_GENRE, stationListPath} from "./otherStations.ts";
import {genreForStation} from "./useGenres.ts";
import {fold, searchBy} from "./search.ts";
import {rememberStationCount} from "./useStationCounts.ts";

/**
 * Station lists come from radio-browser, which is a pool of volunteer mirrors -
 * any single host can be down or slow. We try them in order, and cache each
 * genre so a cold start with no internet still gives a working app.
 *
 * Genres are fetched one at a time, on demand. There are thousands of playable
 * tags, so loading everything up front stopped being possible the moment the
 * genre list stopped being a fixed twelve.
 */

const API_HOSTS = [
    'https://de1.api.radio-browser.info',
    'https://de2.api.radio-browser.info'
];

/**
 * Pauses before going round the mirrors again. The pool shrinks and swells -
 * nl1 and at1 have left DNS entirely, and de1/de2 share one box that answers
 * 503 "No available server" in bursts - so one pass over the list is not
 * enough to call a genre unreachable.
 */
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000];

/**
 * Generous, because a genre is now the whole tag rather than a page of it:
 * "rock" is about six megabytes, and the mirrors do not compress it.
 */
const REQUEST_TIMEOUT_MS = 45_000;

/**
 * The stations with no genre (otherStations.ts) are a quarter of the directory:
 * 17,396 of them, 19.5 megabytes in one answer when measured on 2026-12-08. That
 * needs longer to arrive, and is not something to download again twice a day.
 */
const BIG_LIST_TIMEOUT_MS = 180_000;
const BIG_LIST_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Higher than any tag's station count, which is how you ask for all of them. */
const NO_LIMIT = 100_000;

const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

const isBigList = (genre: Genre) => genre === OTHER_GENRE;

async function fetchFromHost(host: string, genre: Genre): Promise<FormattedStation[]> {
    /*
     * No limit: every station under the tag, most-played first.
     *
     * It used to take the top 200, which quietly put a floor on how obscure a
     * station could be and still be reachable - twelve clicks, in the case of
     * "rock". Sampling proved that floor was not buying quality either: of
     * twenty-five stations with zero clicks, twenty-five answered, against
     * twenty-four of twenty-five from the top of the list. Clicks measure fame,
     * not whether a station works.
     */
    const query = new URLSearchParams({
        // Let the server drop the dead ones so we never even see them.
        hidebroken: 'true',
        order: 'clickcount',
        reverse: 'true',
        // Omitting this does not mean "everything" - radio-browser then applies
        // its own default of 1000, which silently capped "rock" at 908 stations
        // after de-duplication. The ceiling has to be asked for explicitly.
        limit: String(NO_LIMIT)
    });

    const controller = new AbortController();
    const timeout = setTimeout(
        () => controller.abort(),
        isBigList(genre) ? BIG_LIST_TIMEOUT_MS : REQUEST_TIMEOUT_MS
    );

    try {
        const url = `${host}/json/stations/${stationListPath(genre)}?${query}`;
        const response = await fetch(url, {cache: 'no-store', signal: controller.signal});
        if (!response.ok) throw new Error(`${host} responded ${response.status}`);

        const stations = await response.json() as Station[];
        return formatStations(stations, genre);
    } finally {
        clearTimeout(timeout);
        controller.abort();
    }
}

/**
 * Stations for one genre. An empty list means the genre exists but has nothing
 * playable; a throw means no mirror could be reached at all.
 */
export async function fetchGenre(genre: Genre): Promise<FormattedStation[]> {
    let lastError: unknown = new Error('No radio-browser mirror could be reached');

    for (let round = 0; round <= RETRY_DELAYS_MS.length; round++) {
        if (round > 0) await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS_MS[round - 1]));

        for (const host of API_HOSTS) {
            try {
                const stations = await fetchFromHost(host, genre);
                // Not awaited: a megabyte of stations should not hold up playback.
                void writeGenre(genre, stations);
                rememberStationCount(genre, stations.length);
                return stations;
            } catch (error) {
                lastError = error;
            }
        }
    }

    throw lastError;
}

/** Files a station under the genre it should play under, given the one that is open. */
const underItsGenre = (open: Genre) => (station: FormattedStation): FormattedStation =>
    ({...station, type: genreForStation(station, open)});

const SEARCH_TIMEOUT_MS = 15_000;
/** Asked of the directory per search; the best of them are then ranked here. */
const SEARCH_LIMIT = 300;
/** Shorter than this and "name contains" matches half the directory. */
export const SEARCH_MIN_LENGTH = 3;

/**
 * Stations from the whole directory whose name matches `query`, best match first.
 *
 * For finding one station by name without knowing where it is filed: a genre's own
 * list only has what carries that tag, and a station that lost its tags (Antenne
 * Vorarlberg Classic Rock did, in October 2026) drops out of every genre while still
 * broadcasting. The directory is not downloaded for this - it is 67,000 stations -
 * it is asked.
 *
 * The directory only knows "the name contains this text", so it gets the longest
 * word typed, the one that narrows most, and the forgiving part - word order,
 * accents, the other words - is done here by the same search the lists use.
 *
 * A station that belongs to `genre`, the one being browsed, comes back filed under
 * it, so playing it does not switch genre. Any other comes back under its own
 * (`genreForStation`): the search reaches the whole directory, and a rock station
 * found from "classical" used to play with the deck still reading "classical".
 */
export async function searchStationsByName(query: string, genre: Genre): Promise<FormattedStation[]> {
    const word = fold(query).split(' ').sort((a, b) => b.length - a.length)[0] ?? '';
    if (word.length < SEARCH_MIN_LENGTH) return [];

    const params = new URLSearchParams({
        name: word,
        hidebroken: 'true',
        order: 'clickcount',
        reverse: 'true',
        limit: String(SEARCH_LIMIT)
    });

    let lastError: unknown = new Error('No radio-browser mirror could be reached');
    for (const host of API_HOSTS) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
        try {
            const response = await fetch(`${host}/json/stations/search?${params}`, {cache: 'no-store', signal: controller.signal});
            if (!response.ok) throw new Error(`${host} responded ${response.status}`);
            const found = formatStations(await response.json() as Station[], genre).map(underItsGenre(genre));
            return searchBy(found, query, station => [station.name]);
        } catch (error) {
            lastError = error;
        } finally {
            clearTimeout(timeout);
        }
    }
    throw lastError;
}

/**
 * One station by its directory id - what a shared link carries (useSharedStation.ts).
 *
 * Null when the directory answered and has no such station, or has it marked as
 * not working; a throw when no mirror answered at all. Filed as a station found
 * by search is (`genreForStation`): under `genre`, the one being browsed, when it
 * belongs there, and under its own otherwise.
 */
export async function fetchStationById(id: string, genre: Genre): Promise<FormattedStation | null> {
    let lastError: unknown = new Error('No radio-browser mirror could be reached');
    // Round the mirrors more than once, as for a genre: they answer 503 in bursts,
    // and a link someone was sent should not come to nothing because of one.
    for (let round = 0; round <= LOOKUP_RETRY_DELAYS_MS.length; round++) {
        if (round > 0) await new Promise(resolve => setTimeout(resolve, LOOKUP_RETRY_DELAYS_MS[round - 1]));

        for (const host of API_HOSTS) {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
            try {
                const response = await fetch(`${host}/json/stations/byuuid/${encodeURIComponent(id)}`,
                    {cache: 'no-store', signal: controller.signal});
                if (!response.ok) throw new Error(`${host} responded ${response.status}`);
                const found = formatStations(await response.json() as Station[], genre)[0];
                return found ? underItsGenre(genre)(found) : null;
            } catch (error) {
                lastError = error;
            } finally {
                clearTimeout(timeout);
            }
        }
    }
    throw lastError;
}

/** Shorter than a genre's: someone is looking at the screen, waiting for one station. */
const LOOKUP_RETRY_DELAYS_MS = [2_000, 4_000];

export interface CachedStations {
    stations: FormattedStation[];
    fresh: boolean;
}

export async function loadCachedGenre(genre: Genre): Promise<CachedStations | null> {
    const entry = await readGenre(genre);
    if (!entry) return null;
    // A genre cached before counts were kept gets its number without a download.
    rememberStationCount(genre, entry.stations.length);

    return {
        stations: entry.stations,
        fresh: Date.now() - entry.savedAt < (isBigList(genre) ? BIG_LIST_TTL_MS : CACHE_TTL_MS)
    };
}

/**
 * Drops every cached genre, so the next load genuinely goes to the network.
 *
 * Also sweeps the localStorage entries the previous cache format left behind:
 * they are never read and never expire, so a reset is the one chance to be rid
 * of them.
 */
export async function clearStationCache() {
    await clearGenres();
}
