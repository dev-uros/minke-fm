import type {Genre} from "../types";

/**
 * How many stations a genre really has, once it has been loaded.
 *
 * The directory's own counts are for something else than what is played. Its tag
 * count is for the exact tag - "rock", 2,845 - while a genre's list is every station
 * with a tag containing the word ("classic rock", "pop rock"), less the duplicates:
 * about 4,400. So the picker said one number and the deck another. The directory's
 * count is still the first guess, and what orders the picker; once a list has
 * actually arrived, its real length is remembered here and shown instead.
 *
 * It also gives the two "Other" lists a count at all: the directory has none for them.
 */

const KEY = 'minke-fm:station-counts:v1';

let counts: Record<Genre, number> | null = null;

function load(): Record<Genre, number> {
    if (counts) return counts;
    try {
        const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}');
        counts = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    } catch {
        counts = {};
    }
    return counts!;
}

/** The number of stations the genre had when it was last loaded, if it ever was. */
export const knownStationCount = (genre: Genre): number | undefined => load()[genre];

/** Called with every full list that arrives: from the directory, or from the cache. */
export function rememberStationCount(genre: Genre, count: number) {
    const all = load();
    if (all[genre] === count) return;
    all[genre] = count;
    try {
        localStorage.setItem(KEY, JSON.stringify(all));
    } catch {
        // Quota or private mode: the count is decoration, and is still held for this session.
    }
}

/** For tests, and for "reset": back to the directory's own numbers. */
export function forgetStationCounts() {
    counts = {};
    try {
        localStorage.removeItem(KEY);
    } catch {
        // Nothing was stored.
    }
}
