import {ref, type Ref} from "vue";
import {addPluginListener, invoke} from "@tauri-apps/api/core";
import type {FormattedStation, Genre} from "../types";
import {countryCodeOf, countryGenre, isCountryGenre} from "./useCountries.ts";
import {OTHER_COUNTRY} from "./otherStations.ts";

/**
 * How long the radio has actually been listened to: in all, per genre, per country.
 *
 * Only audible time counts - sound coming out, with the volume above nothing. Not
 * the time a station spent connecting, paused, or playing to nobody at volume zero.
 *
 * The counting itself is done by whatever plays the sound, because only that knows:
 *
 *  - On a phone it is the native player (PlaybackService.kt, PlayerPlugin.swift),
 *    which keeps the ledger in the app's own storage. It has to: with the screen
 *    locked this page's timers stop, and that is when a radio is listened to most.
 *    This side only says what the playing station counts towards, and reads back.
 *  - On the desktop it is the <audio> element's own playhead (useAudioEngine.ts),
 *    which moves only while sound is produced, and the ledger is kept here, in
 *    localStorage.
 *
 * Either way the ledger is the same thing: seconds per *tag*, where a tag says what
 * a station counts towards - `genre|country`, "rock|DE". It is written out every
 * time a minute fills, and when a station is left or paused, so nothing waits.
 */

/** Seconds listened, per tag. */
export type Ledger = Record<string, number>;

/**
 * What a station's time counts towards: the genre it was tuned in under, and the
 * country it broadcasts from - a rock station from Germany fills both.
 *
 * A station reached through a country was not picked for its genre, so it has none.
 * The stations with no country (otherStations.ts) count towards "other".
 */
export function listeningTag(station: Pick<FormattedStation, 'type' | 'countryCode'>): string {
    const byPlace = isCountryGenre(station.type) || station.type === OTHER_COUNTRY;
    const genre = byPlace ? '' : station.type.replace(/\|/g, ' ');
    let country = (station.countryCode ?? '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) {
        country = isCountryGenre(station.type) ? countryCodeOf(station.type)
            : station.type === OTHER_COUNTRY ? 'other' : '';
    }
    return `${genre}|${country}`;
}

export interface ListeningStats {
    /** Seconds in all. */
    total: number;
    /** Seconds per genre, by the genre's key ("rock", "other:genre"). */
    genres: Record<Genre, number>;
    /** Seconds per country, by the country's key ("country:de", "other:country"). */
    countries: Record<Genre, number>;
}

/** The ledger added up the three ways it is shown. */
export function listeningStats(ledger: Ledger): ListeningStats {
    const stats: ListeningStats = {total: 0, genres: {}, countries: {}};
    for (const [tag, seconds] of Object.entries(ledger)) {
        if (!(seconds > 0)) continue;
        const cut = tag.lastIndexOf('|');
        const genre = cut === -1 ? tag : tag.slice(0, cut);
        const country = cut === -1 ? '' : tag.slice(cut + 1);
        stats.total += seconds;
        if (genre) stats.genres[genre] = (stats.genres[genre] ?? 0) + seconds;
        if (country) {
            const key = country === 'other' ? OTHER_COUNTRY : countryGenre(country);
            stats.countries[key] = (stats.countries[key] ?? 0) + seconds;
        }
    }
    return stats;
}

const STORAGE_KEY = 'minke-fm:listening:v1';
const MINUTE = 60;

interface LedgerStore {
    read: () => Ledger;
    write: (ledger: Ledger) => void;
}

const localStore: LedgerStore = {
    read() {
        try {
            const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
            return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
        } catch {
            return {};
        }
    },
    write(ledger) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(ledger));
        } catch {
            // Quota or private mode: the time is still counted for this session.
        }
    }
};

/**
 * The desktop's ledger: audible seconds are added as the playhead moves, and
 * written out each time the current tag fills another minute - and whenever it is
 * left (another station, a pause), so short visits are not lost between minutes.
 */
export function createListeningClock(store: LedgerStore = localStore, onSaved: (ledger: Ledger) => void = () => {}) {
    const ledger = store.read();
    let tag = '';
    let unsaved = false;

    const save = () => {
        if (!unsaved) return;
        unsaved = false;
        store.write(ledger);
        onSaved({...ledger});
    };

    return {
        setTag(next: string) {
            if (next === tag) return;
            save();
            tag = next;
        },
        add(seconds: number) {
            if (!tag || !(seconds > 0)) return;
            const before = ledger[tag] ?? 0;
            // Thousandths are plenty, and keep the stored numbers short.
            ledger[tag] = Math.round((before + seconds) * 1000) / 1000;
            unsaved = true;
            if (Math.floor(ledger[tag] / MINUTE) > Math.floor(before / MINUTE)) save();
        },
        flush: save,
        ledger: () => ({...ledger})
    };
}

/** What has been saved so far; the same for everything that shows it. */
const ledger: Ref<Ledger> = ref({});

/** For the code that plays: where the time goes, and what has been counted. */
export function useListening(mobile: boolean) {
    if (mobile) {
        const refresh = async () => {
            try {
                const answer = await invoke<{entries?: Ledger}>('plugin:player|player_listening');
                if (answer?.entries) ledger.value = answer.entries;
            } catch {
                // An older native half, or the player not up yet: asked again later.
            }
        };
        // Each filled minute, while this page is awake to hear of it.
        void addPluginListener('player', 'listening', (payload: {tag: string, seconds: number}) => {
            ledger.value = {...ledger.value, [payload.tag]: payload.seconds};
        });
        // And everything that was counted while it was not.
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') void refresh();
        });
        void refresh();

        return {
            ledger,
            setTag: (tag: string) => void invoke('plugin:player|player_set_listening_tag', {tag}).catch(() => undefined),
            add: (_seconds: number) => {},
            flush: () => {},
            refresh
        };
    }

    const clock = createListeningClock(localStore, saved => {
        ledger.value = saved;
    });
    ledger.value = clock.ledger();
    window.addEventListener('pagehide', clock.flush);

    return {
        ledger,
        setTag: clock.setTag,
        add: clock.add,
        flush: clock.flush,
        refresh: async () => {}
    };
}

/** The saved ledger, for a screen that only shows it. */
export const listeningLedger = () => ledger;

/**
 * The country of a station that was saved without one: favourites and cached lists
 * from before stations kept their country code. Asked of the directory once per
 * station and remembered, so those stations count towards a country too.
 */
const CODES_KEY = 'minke-fm:station-countries:v1';
const API_HOSTS = ['https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info'];

export async function lookUpCountryCode(stationId: string): Promise<string> {
    let known: Record<string, string> = {};
    try {
        known = JSON.parse(localStorage.getItem(CODES_KEY) ?? '{}') ?? {};
    } catch {
        known = {};
    }
    if (stationId in known) return known[stationId];

    for (const host of API_HOSTS) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10_000);
        try {
            const response = await fetch(`${host}/json/stations/byuuid/${encodeURIComponent(stationId)}`,
                {cache: 'no-store', signal: controller.signal});
            if (!response.ok) continue;
            const found = await response.json() as Array<{countrycode?: string}>;
            const code = (found[0]?.countrycode ?? '').toUpperCase();
            known[stationId] = /^[A-Z]{2}$/.test(code) ? code : '';
            try {
                localStorage.setItem(CODES_KEY, JSON.stringify(known));
            } catch {
                // Asked again next time.
            }
            return known[stationId];
        } catch {
            // The next mirror.
        } finally {
            clearTimeout(timeout);
        }
    }
    return '';
}
