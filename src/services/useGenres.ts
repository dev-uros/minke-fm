import {ref, type Ref} from "vue";
import type {Genre, GenreOption} from "../types";
import {countryCodeOf, countryName, isCountryGenre} from "./useCountries.ts";
import {isOther, OTHER_GENRE} from "./otherStations.ts";
import {knownStationCount} from "./useStationCounts.ts";

/**
 * The browsable genre catalogue.
 *
 * radio-browser's own tag list cannot be used directly: sorted by popularity it
 * is mostly not genres at all - "news", "radio", "fm", "méxico", "entretenimiento",
 * "full service", "moi merino" - and filtering that by rule drops real genres
 * ("80s", "regional mexican") while still letting junk through. So the catalogue
 * below is curated, and the directory is asked only for the station counts.
 *
 * This is not a limit on what can be played. Any tag typed into the search is
 * tuned into directly, so a genre missing here is still one keystroke away.
 */

const CATALOGUE: Array<[family: string, genres: string[]]> = [
    ['Chill', [
        'lofi', 'lofi hip hop', 'chillhop', 'jazzhop', 'chillout', 'chill', 'downtempo',
        'ambient', 'ambient lounge', 'lounge', 'easy listening', 'new age', 'meditation',
        'relaxation', 'sleep', 'study', 'nature'
    ]],
    ['Synth', [
        'synthwave', 'retrowave', 'vaporwave', 'chillwave', 'darkwave', 'outrun',
        'cyberpunk', 'synthpop', 'chiptune'
    ]],
    ['Electronic', [
        'electronic', 'electronica', 'edm', 'house', 'deep house', 'tech house',
        'progressive house', 'techno', 'ambient techno', 'trance', 'psytrance',
        'drum and bass', 'dubstep', 'breakbeat', 'jungle', 'garage', 'idm', 'minimal',
        'acid', 'hardstyle', 'eurodance', 'dance', 'dance pop', 'disco'
    ]],
    ['Rock', [
        'rock', 'classic rock', 'alternative', 'alternative rock', 'indie', 'indie rock',
        'hard rock', 'soft rock', 'pop rock', 'punk', 'punk rock', 'post punk', 'grunge',
        'psychedelic rock', 'progressive rock', 'garage rock', 'southern rock',
        'rock and roll', 'shoegaze', 'post rock', 'emo', 'hardcore', 'experimental',
        'noise', 'industrial'
    ]],
    ['Metal', [
        'metal', 'heavy metal', 'death metal', 'black metal', 'doom metal', 'power metal',
        'thrash metal', 'metalcore', 'nu metal', 'folk metal', 'symphonic metal',
        'gothic metal'
    ]],
    ['Jazz & Blues', [
        'jazz', 'smooth jazz', 'vocal jazz', 'jazz funk', 'acid jazz', 'bebop', 'swing',
        'big band', 'fusion', 'blues', 'chicago blues', 'rhythm and blues', 'soul',
        'funk', 'motown'
    ]],
    ['Hip-Hop', [
        'hip hop', 'rap', 'trap', 'old school', 'boom bap', 'grime', 'drill'
    ]],
    ['Pop', [
        'pop', 'indie pop', 'teen pop', 'power pop', 'k-pop', 'j-pop', 'anime'
    ]],
    ['Country & Folk', [
        'country', 'bluegrass', 'americana', 'folk', 'singer-songwriter', 'acoustic',
        'celtic'
    ]],
    ['Classical', [
        'classical', 'opera', 'baroque', 'orchestral', 'symphonic', 'choral',
        'chamber music', 'contemporary classical', 'piano'
    ]],
    ['Reggae', [
        'reggae', 'roots reggae', 'dub', 'ska', 'dancehall'
    ]],
    ['Latin', [
        'latin pop', 'latin salsa', 'bachata', 'merengue', 'cumbia', 'reggaeton', 'tango',
        'bossa nova', 'samba', 'flamenco'
    ]],
    ['World', [
        'world music', 'afrobeat', 'afrobeats', 'highlife', 'arabic', 'indian', 'bollywood',
        'greek', 'balkan', 'gypsy'
    ]],
    ['Screen', [
        'soundtrack', 'film music', 'video game music'
    ]],
    ['Spiritual', [
        'gospel', 'christian rock', 'worship', 'spiritual'
    ]],
    ['Eras', [
        'oldies', '60s', '70s', '80s', '90s', '2000s', 'retro', 'classic hits'
    ]]
];

/** Tags are lowercase; these read better with their own capitalisation. */
const LABELS: Record<string, string> = {
    'lofi': 'LoFi',
    'lofi hip hop': 'LoFi Hip Hop',
    'chillhop': 'ChillHop',
    'jazzhop': 'JazzHop',
    'synthwave': 'SynthWave',
    'retrowave': 'RetroWave',
    'vaporwave': 'VaporWave',
    'chillwave': 'ChillWave',
    'darkwave': 'DarkWave',
    'edm': 'EDM',
    'idm': 'IDM',
    'k-pop': 'K-Pop',
    'j-pop': 'J-Pop',
    'r&b': 'R&B',
    'rhythm and blues': 'Rhythm & Blues',
    'drum and bass': 'Drum & Bass'
};

const label = (name: string) =>
    LABELS[name] ?? name.replace(/\b[a-z]/g, letter => letter.toUpperCase());

/**
 * What the deck and the lock screen call the current genre. A tag is shown as it is
 * (each deck styles it its own way); a country (useCountries.ts) by its name, "Serbia",
 * never by its key, "country:rs". Both "Other" lists (otherStations.ts) read the same.
 */
export const genreLabel = (genre: Genre): string => {
    if (isOther(genre)) return 'other';
    return isCountryGenre(genre) ? countryName(countryCodeOf(genre)) : genre;
};

export const GENRE_CATALOGUE: GenreOption[] = CATALOGUE.flatMap(([family, genres]) =>
    genres.map(name => ({name, label: label(name), family}))
);

export const DEFAULT_GENRE: Genre = 'lofi';

const TAGS_URL =
    'https://de1.api.radio-browser.info/json/tags?order=stationcount&reverse=true&limit=4000&hidebroken=true';
const REQUEST_TIMEOUT_MS = 10_000;
const COUNTS_CACHE_KEY = 'minke-fm:tag-counts:v1';
const COUNTS_TTL_MS = 24 * 60 * 60 * 1000;

interface TagCount {
    name: string;
    stationcount: number;
}

interface CachedCounts {
    savedAt: number;
    counts: Record<string, number>;
}

function readCache(): Record<string, number> | null {
    try {
        const raw = localStorage.getItem(COUNTS_CACHE_KEY);
        if (!raw) return null;
        const payload = JSON.parse(raw) as CachedCounts;
        if (!payload?.counts) return null;
        if (Date.now() - payload.savedAt > COUNTS_TTL_MS) return null;
        return payload.counts;
    } catch {
        return null;
    }
}

function writeCache(counts: Record<string, number>) {
    try {
        localStorage.setItem(
            COUNTS_CACHE_KEY,
            JSON.stringify({savedAt: Date.now(), counts} satisfies CachedCounts)
        );
    } catch {
        // Quota or private mode - counts are decoration, not a requirement.
    }
}

export function useGenres() {
    const genres: Ref<GenreOption[]> = ref([...GENRE_CATALOGUE]);

    const applyCounts = (counts: Record<string, number>) => {
        genres.value = GENRE_CATALOGUE
            // The real number where the genre has been loaded (useStationCounts.ts);
            // the directory's count for the exact tag, which runs low, until then.
            .map(option => ({...option, stationCount: knownStationCount(option.name) ?? counts[option.name]}))
            // A genre the directory has never heard of is not worth offering,
            // but one it simply did not index stays - the count is only a hint.
            .sort((a, b) => (b.stationCount ?? 0) - (a.stationCount ?? 0));
    };

    /** Station counts, so the picker can lead with genres that have content. */
    const loadCounts = async () => {
        const cached = readCache();
        if (cached) {
            applyCounts(cached);
            return;
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
            const response = await fetch(TAGS_URL, {cache: 'no-store', signal: controller.signal});
            if (!response.ok) return;

            const tags = await response.json() as TagCount[];
            const counts: Record<string, number> = {};
            for (const tag of tags) {
                counts[tag.name.toLowerCase()] = tag.stationcount;
            }
            writeCache(counts);
            applyCounts(counts);
        } catch {
            // Without counts the catalogue still works, just unsorted.
        } finally {
            clearTimeout(timeout);
            controller.abort();
        }
    };

    return {genres, loadCounts};
}

const CATALOGUE_GENRES = new Set(GENRE_CATALOGUE.map(option => option.name));

/**
 * The genre to file a station under when it did not come from a genre's list - one
 * that arrived as a shared link, or was found by searching the whole directory.
 * `tags` are the station's own, comma separated, as the directory lists them.
 *
 * The first of its tags that the picker offers: a genre with a name and a list
 * worth stepping through. A tag that only contains one counts too ("classic rock
 * radio"), the longest such genre winning. With none, "Other".
 *
 * Not simply its first tag: stations tag themselves with anything. Radio Paradise
 * is "california, eclectic, free, internet, non-commercial, paradise, radio", and
 * filed by its first tag the deck read "california (0)".
 */
export function genreOfTags(tags: string | undefined): Genre {
    const own = (tags ?? '').split(',').map(normalizeGenreInput).filter(Boolean);
    const exact = own.find(tag => CATALOGUE_GENRES.has(tag));
    if (exact) return exact;
    for (const tag of own) {
        const words = ` ${tag} `;
        const within = GENRE_CATALOGUE
            .map(option => option.name)
            .filter(name => words.includes(` ${name} `))
            .sort((a, b) => b.length - a.length)[0];
        if (within) return within;
    }
    return OTHER_GENRE;
}

/**
 * The genre a station plays under when it was not picked from a genre's own list:
 * one found by searching the whole directory, or one that arrived as a link.
 *
 * It stays under `open`, the genre or country being browsed, when it belongs
 * there - a rock station found while in rock, a Serbian one found while in Serbia -
 * so next and previous carry on from where the listener was. Otherwise it goes
 * under its own genre (`genreOfTags`): the deck has to name what is playing, and
 * its listening time has to count towards that, not towards whatever was open.
 */
export function genreForStation(station: {tags?: string, countryCode?: string}, open: Genre): Genre {
    const own = (station.tags ?? '').split(',').map(normalizeGenreInput).filter(Boolean);
    const code = (station.countryCode ?? '').toUpperCase();
    if (open) {
        if (isCountryGenre(open)) {
            if (code && code === countryCodeOf(open)) return open;
        } else if (isOther(open)) {
            // "Other" holds the stations with no genre, or with no country.
            if (open === OTHER_GENRE ? own.length === 0 : !code) return open;
        } else if (own.some(tag => tag.includes(open))) {
            // The directory files a station under a genre when any of its tags contains the word.
            return open;
        }
    }
    return genreOfTags(station.tags);
}

/** Anything the user types is a valid tag; this only tidies it. */
export function normalizeGenreInput(value: string): Genre {
    return value.trim().toLowerCase().replace(/\s+/g, ' ');
}
