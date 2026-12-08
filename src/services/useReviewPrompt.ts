import {watch, type Ref} from "vue";
import {invoke} from "@tauri-apps/api/core";
import {getVersion} from "@tauri-apps/api/app";
import {listeningStats, type Ledger} from "./useListening.ts";

/**
 * Asking for a rating in the store, once the app has earned the question.
 *
 * The window itself is the system's (In-App Review on Android,
 * SKStoreReviewController on iOS and the Mac App Store); this only decides when
 * to ask for it. The system then decides whether it is shown at all - it keeps its
 * own quota and tells nobody - so asking is a request, never a promise.
 *
 * Asked only of someone who really listens: three hours in all, on three different
 * days. Once per version of the app, and only in a quiet moment - a station has
 * been playing steadily for half a minute with the app in front and nothing open
 * over it. That rules out the first launch, a station still connecting, and the
 * moments after an error, without a list of them to keep up to date.
 */

export interface ReviewRules {
    /** Listening in all before the question is due. */
    seconds: number;
    /** Different days on which there was listening. */
    days: number;
    /** How long a station has to have been playing undisturbed. */
    steadyMs: number;
}

/**
 * A build made with VITE_REVIEW_TEST set asks after a minute of listening on one
 * day, so the whole path can be walked on an emulator. Never set for a release.
 */
export const REVIEW_RULES: ReviewRules = import.meta.env.VITE_REVIEW_TEST
    ? {seconds: 60, days: 1, steadyMs: 10_000}
    : {seconds: 3 * 3600, days: 3, steadyMs: 30_000};

export interface ReviewState {
    /** The days listening was seen on, as local dates. No more are kept than are needed. */
    days: string[];
    /** The listening total at the last look, to tell when it has grown. */
    total: number;
    /** The app version that last asked; it does not ask again. */
    askedVersion: string;
    askedAt: number;
}

interface ReviewStore {
    read: () => ReviewState;
    write: (state: ReviewState) => void;
}

const STORAGE_KEY = 'minke-fm:review:v1';

const emptyState = (): ReviewState => ({days: [], total: 0, askedVersion: '', askedAt: 0});

const localStore: ReviewStore = {
    read() {
        try {
            const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {};
            return {
                days: Array.isArray(stored.days) ? stored.days.filter((day: unknown) => typeof day === 'string') : [],
                total: Number(stored.total) || 0,
                askedVersion: typeof stored.askedVersion === 'string' ? stored.askedVersion : '',
                askedAt: Number(stored.askedAt) || 0
            };
        } catch {
            return emptyState();
        }
    },
    write(state) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch {
            // Quota or private mode: the days are counted again from here.
        }
    }
};

/** The local calendar day, "2026-12-08": a day is the listener's, not UTC's. */
export function localDay(time: number): string {
    const date = new Date(time);
    const two = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

interface ReviewOptions {
    /** The running app's version, or '' when it is not known - then nothing is asked. */
    version: string;
    /** Whether this very moment is a quiet one: playing, in front, nothing open. */
    calm: () => boolean;
    /** Hands the request to the system. True when the system took it. */
    request: () => Promise<boolean>;
    rules?: ReviewRules;
    store?: ReviewStore;
    now?: () => number;
}

/** How long between two looks may pass before the quiet stretch is not believed to be one. */
const LONGEST_GAP_MS = 25_000;

export function createReviewPrompt(options: ReviewOptions) {
    const rules = options.rules ?? REVIEW_RULES;
    const store = options.store ?? localStore;
    const now = options.now ?? Date.now;
    const state = store.read();

    let calmSince: number | null = null;
    let lastLook = 0;
    /** One request per run of the app, whatever came of it. */
    let spent = false;

    /** Enough listening, on enough days, and this version has not asked yet. */
    const due = () => !spent
        && options.version !== ''
        && state.askedVersion !== options.version
        && state.total >= rules.seconds
        && state.days.length >= rules.days;

    return {
        due,
        /**
         * The listening total, each time it is known. A day counts when the total
         * has grown on it. On a phone the count goes on with the screen locked and
         * this page asleep, so time heard late at night is put down to the day the
         * app is next looked at; nothing here needs it finer than that.
         */
        noteTotal(total: number) {
            if (!(total >= 0) || total === state.total) return;
            if (total > state.total && state.days.length < rules.days) {
                const today = localDay(now());
                if (!state.days.includes(today)) state.days.push(today);
            }
            // Smaller means the listening was wiped (a reinstall kept this page's
            // storage, or the reverse): follow it rather than wait to be overtaken.
            state.total = total;
            store.write(state);
        },
        /**
         * One look. Asks once the moment has been quiet for long enough, and
         * answers whether it asked.
         */
        async look(): Promise<boolean> {
            const time = now();
            const gap = time - lastLook;
            lastLook = time;
            if (!due() || !options.calm()) {
                calmSince = null;
                return false;
            }
            // A page that slept between two looks - a locked phone - cannot vouch
            // for the time in between.
            if (calmSince === null || gap > LONGEST_GAP_MS) calmSince = time;
            if (time - calmSince < rules.steadyMs) return false;

            spent = true;
            let asked = false;
            try {
                asked = await options.request();
            } catch {
                asked = false;
            }
            // Not taken - no store on this platform, or the store did not answer:
            // this version may try again the next time the app runs.
            if (!asked) return false;
            state.askedVersion = options.version;
            state.askedAt = time;
            store.write(state);
            return true;
        },
        state: () => ({...state, days: [...state.days]})
    };
}

const LOOK_EVERY_MS = 10_000;

/**
 * Wires the question to the running app. `playing` is whether a station is
 * playing right now - not connecting, not reconnecting, not paused.
 */
export function useReviewPrompt(mobile: boolean, ledger: Ref<Ledger>, playing: () => boolean) {
    // On the desktop the window can be behind others, or put away in the tray,
    // with the radio still on: the question waits for someone to be looking.
    const inFront = () => document.visibilityState === 'visible' && (mobile || document.hasFocus());
    // Every window over the deck, toasts included, is a `.modal-backdrop`.
    const nothingOpen = () => !document.querySelector('.modal-backdrop');

    void getVersion().catch(() => '').then(version => {
        const prompt = createReviewPrompt({
            version,
            calm: () => playing() && inFront() && nothingOpen(),
            request: () => invoke<boolean>('request_review')
        });

        let timer: ReturnType<typeof setInterval> | undefined;
        const stopLooking = () => {
            clearInterval(timer);
            timer = undefined;
        };

        watch(ledger, value => {
            prompt.noteTotal(listeningStats(value).total);
            if (!prompt.due()) return stopLooking();
            timer ??= setInterval(() => {
                void prompt.look().finally(() => {
                    if (!prompt.due()) stopLooking();
                });
            }, LOOK_EVERY_MS);
        }, {immediate: true});
    });
}
