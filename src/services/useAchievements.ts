import {computed, ref, watch, type Ref} from "vue";
import type {Genre} from "../types";
import {GENRE_CATALOGUE} from "./useGenres.ts";
import {COUNTRY_PREFIX, countryCodeOf, countryGenre, countryName, isCountryGenre, useCountries} from "./useCountries.ts";
import {OTHER_COUNTRY, OTHER_GENRE} from "./otherStations.ts";
import {listeningStats, type Ledger} from "./useListening.ts";

/**
 * Badges for listening: one for the radio as a whole, one for every genre and one
 * for every country, each with five levels.
 *
 * They are statistics made pleasant to look at, not a competition: nothing is
 * taken away, nothing is timed, and every badge is shown from the start with how
 * far along it is. The time itself comes from the listening ledger
 * (useListening.ts); this only reads it.
 */

const MINUTE = 60;
const HOUR = 3600;

/**
 * Seconds needed for each level of a genre or a country. The first is half an
 * hour on purpose: a spin of the globe and one sitting is a badge, so the long
 * lists fill with first levels instead of staying grey. Each next level is about
 * three times further.
 */
export const LEVELS = [30 * MINUTE, 3 * HOUR, 10 * HOUR, 30 * HOUR, 100 * HOUR];

/** The radio as a whole takes longer: everything listened to counts towards it. */
export const TOTAL_LEVELS = [10 * HOUR, 50 * HOUR, 100 * HOUR, 250 * HOUR, 500 * HOUR];

/** The key of the one badge for all listening. */
export const TOTAL_KEY = 'total';

export type AchievementKind = 'total' | 'genre' | 'country';

export interface Achievement {
    /** "total", a genre's key ("rock") or a country's ("country:rs"). */
    key: string;
    kind: AchievementKind;
    name: string;
    /** A short text for it: a country's code (which is also its flag), a genre's initials. */
    mark: string;
    /** For a genre, the family it is listed under ("Rock"); "Other" when it has none. */
    family?: string;
    seconds: number;
    /** Levels reached, 0 to 5. */
    level: number;
    /** The thresholds this badge goes by. */
    levels: number[];
    /** How far towards the next level, 0 to 1; 1 once every level is reached. */
    progress: number;
    /** When each reached level was reached (ms since epoch), by level. */
    reachedAt: number[];
}

/** "Deep House" -> "DH", "rock" -> "ROC", "80s" -> "80S". */
export function genreMark(label: string): string {
    const words = label.replace(/[^\p{L}\p{N} ]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
    return words.slice(0, 3).map(word => word[0]).join('').toUpperCase();
}

const titled = (name: string) => name.replace(/\b\p{L}/gu, letter => letter.toUpperCase());

function measure(seconds: number, levels: number[]): Pick<Achievement, 'level' | 'progress'> {
    const level = levels.filter(needed => seconds >= needed).length;
    if (level === levels.length) return {level, progress: 1};
    const from = level ? levels[level - 1] : 0;
    return {level, progress: Math.min(1, Math.max(0, (seconds - from) / (levels[level] - from)))};
}

/** "under a minute", "42 min", "3 h 05 min", "120 h". */
export function formatListened(seconds: number): string {
    if (seconds < MINUTE) return seconds > 0 ? 'under a minute' : 'not yet';
    const minutes = Math.floor(seconds / MINUTE);
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return hours >= 100 || rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')} min`;
}

/** A level's threshold, as it is named: "30 min", "3 h". */
export const formatLevel = (seconds: number) =>
    seconds < HOUR ? `${Math.round(seconds / MINUTE)} min` : `${Math.round(seconds / HOUR)} h`;

/** The family for stamps that belong to none: "Other" itself, and genres typed by hand. */
export const OTHER_FAMILY = 'Other';

const FAMILY_BY_GENRE = new Map<Genre, string>(GENRE_CATALOGUE.map(option => [option.name, option.family]));

/**
 * The family a genre is listed under. One typed by hand takes the family of the
 * longest catalogue genre its name contains ("melodic death metal" is Metal), so
 * it lands in a section that makes sense, and "Other" when it contains none.
 */
export function familyOf(key: Genre): string {
    const own = FAMILY_BY_GENRE.get(key);
    if (own) return own;
    if (key === OTHER_GENRE) return OTHER_FAMILY;
    let best = '';
    for (const name of FAMILY_BY_GENRE.keys()) {
        if (name.length > best.length && ` ${key} `.includes(` ${name} `)) best = name;
    }
    return best ? FAMILY_BY_GENRE.get(best)! : OTHER_FAMILY;
}

export interface AchievementFamily {
    name: string;
    items: Achievement[];
    /** How many of them have been listened to at all. */
    started: number;
}

/**
 * The genres' stamps as sections, one per family. Families with listening come
 * first, most listened first; the rest follow in the catalogue's order, "Other"
 * last. Inside a section the order given is kept, which is most listened first.
 */
export function groupByFamily(genres: Achievement[]): AchievementFamily[] {
    const order = [...new Set(GENRE_CATALOGUE.map(option => option.family)), OTHER_FAMILY];
    const groups = new Map<string, Achievement[]>(order.map(name => [name, []]));
    for (const item of genres) groups.get(item.family ?? OTHER_FAMILY)?.push(item);

    const seconds = (items: Achievement[]) => items.reduce((sum, item) => sum + item.seconds, 0);
    return order
        .map((name, index) => ({name, index, items: groups.get(name)!}))
        .filter(group => group.items.length)
        .sort((a, b) => seconds(b.items) - seconds(a.items) || a.index - b.index)
        .map(({name, items}) => ({name, items, started: items.filter(item => item.seconds > 0).length}));
}

export interface AchievementSet {
    total: Achievement;
    genres: Achievement[];
    countries: Achievement[];
}

/**
 * Every badge there is, with where it stands.
 *
 * "Every" means: each genre in the catalogue and each country the picker offers
 * (`countryCodes`), the two "Other" lists, and anything else that has actually
 * been listened to - a genre typed by hand, a country that has since dropped off
 * the list. The ones with time come first, most listened first; the rest keep
 * the order they were given in.
 */
export function buildAchievements(
    ledger: Ledger,
    countryCodes: string[],
    reached: Record<string, number[]> = {}
): AchievementSet {
    const stats = listeningStats(ledger);

    const make = (
        key: string, kind: AchievementKind, name: string, mark: string, seconds: number, family?: string
    ): Achievement => {
        const levels = kind === 'total' ? TOTAL_LEVELS : LEVELS;
        return {
            key, kind, name, mark, seconds, levels, ...measure(seconds, levels),
            reachedAt: reached[key] ?? [], ...(family ? {family} : {})
        };
    };

    const byTime = (list: Achievement[]) =>
        list.map((item, index) => ({item, index}))
            .sort((a, b) => b.item.seconds - a.item.seconds || a.index - b.index)
            .map(entry => entry.item);

    const genreKeys = new Map<Genre, string>(GENRE_CATALOGUE.map(option => [option.name, option.label]));
    genreKeys.set(OTHER_GENRE, 'Other');
    for (const key of Object.keys(stats.genres)) if (!genreKeys.has(key)) genreKeys.set(key, titled(key));
    const genres = [...genreKeys].map(([key, label]) =>
        make(key, 'genre', label, key === OTHER_GENRE ? '?' : genreMark(label), stats.genres[key] ?? 0,
            familyOf(key)));

    const countryKeys = new Set<Genre>(countryCodes.map(code => countryGenre(code)));
    countryKeys.add(OTHER_COUNTRY);
    for (const key of Object.keys(stats.countries)) countryKeys.add(key);
    const countries = [...countryKeys].map(key => {
        const code = isCountryGenre(key) ? countryCodeOf(key) : '';
        return make(key, 'country', code ? countryName(code) : 'Other', code || '?', stats.countries[key] ?? 0);
    });

    return {
        total: make(TOTAL_KEY, 'total', 'All listening', 'FM', stats.total),
        genres: byTime(genres),
        countries: byTime(countries)
    };
}

const REACHED_KEY = 'minke-fm:achievements:v1';

function readReached(): Record<string, number[]> {
    try {
        const stored = JSON.parse(localStorage.getItem(REACHED_KEY) ?? '{}');
        return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    } catch {
        return {};
    }
}

/**
 * Notes the moment for every level reached since the last look, and returns those
 * badges. The ledger only knows totals, so the dates are kept here - as of when
 * this page saw them, which on a phone can be a little after the fact: the count
 * goes on with the screen locked, the page does not.
 */
export function noteReached(set: AchievementSet, now = Date.now()): Achievement[] {
    const reached = readReached();
    const fresh: Achievement[] = [];
    for (const item of [set.total, ...set.genres, ...set.countries]) {
        const known = reached[item.key] ?? [];
        if (item.level <= known.length) continue;
        reached[item.key] = [...known, ...Array(item.level - known.length).fill(now)];
        item.reachedAt = reached[item.key];
        fresh.push(item);
    }
    if (fresh.length) {
        try {
            localStorage.setItem(REACHED_KEY, JSON.stringify(reached));
        } catch {
            // Quota or private mode: the level stands, only its date is lost.
        }
    }
    return fresh;
}

/**
 * The badges, kept in step with the ledger. `onReached` hears of each level as it
 * is reached, for a toast.
 */
export function useAchievements(
    ledger: Ref<Ledger>,
    countryCodes: Ref<string[]>,
    onReached: (achievement: Achievement) => void = () => {}
) {
    const achievements = computed(() => buildAchievements(ledger.value, countryCodes.value, readReached()));

    watch(achievements, set => {
        const fresh = noteReached(set);
        // Several at once is the first look at time counted earlier: one toast, not ten.
        if (fresh.length) onReached(fresh.sort((a, b) => b.level - a.level)[0]);
    }, {immediate: true});

    return {achievements};
}

/**
 * Everything the stats window needs, for either app root: the badges, whether the
 * window is open, and the countries to show badges for.
 *
 * The countries are the ones the picker offers, asked for when the window first
 * opens. If the directory does not answer, the ones in the stand-in list shipped
 * with the app are shown instead, so the window is never short of them.
 */
export function useStats(ledger: Ref<Ledger>, onReached: (achievement: Achievement) => void) {
    const {countries, loading: loadingCountries, failed, loadCountries} = useCountries();
    const bundled = ref<string[]>([]);
    const countryCodes = computed(() =>
        countries.value.length ? countries.value.map(option => option.code) : bundled.value);

    const wantCountries = async () => {
        if (countries.value.length) return;
        await loadCountries();
        if (!failed.value || bundled.value.length) return;
        try {
            const list = (await import("../assets/fallback-stations.json")).default as Record<string, unknown>;
            bundled.value = Object.keys(list)
                .filter(key => key.startsWith(COUNTRY_PREFIX))
                .map(key => countryCodeOf(key));
        } catch {
            // Only the countries already listened to are shown.
        }
    };

    const {achievements} = useAchievements(ledger, countryCodes, onReached);
    const statsModal = ref(false);

    return {achievements, statsModal, loadingCountries, wantCountries};
}
