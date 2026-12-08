import {invoke} from "@tauri-apps/api/core";
import {listen} from "@tauri-apps/api/event";
import type {FormattedStation, Genre} from "../types";
import {fetchStationById} from "./useStationsApi.ts";
import {writeClipboard} from "./clipboard.ts";

/**
 * Sending a station to someone, and playing one that was sent.
 *
 * A station is shared as a link to the app's site, with the directory's id for it
 * and nothing else: `https://minkefm.fifthguild.com/s/<id>`. No server is involved
 * and nothing about the sender is in it. On a phone with the app the system opens
 * the link here (src-tauri/src/share.rs receives it) and the station plays; without
 * the app, the same link is a page on the site that says what was shared and where
 * to get the app.
 */

const SHARE_BASE = 'https://minkefm.fifthguild.com/s/';

/** The directory's ids: 8-4-4-4-12 hexadecimal digits. */
const STATION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The link for a station, or '' for one with no id the directory would know. */
export function shareLink(station: Pick<FormattedStation, 'id'>): string {
    return STATION_ID.test(station.id ?? '') ? SHARE_BASE + station.id.toLowerCase() : '';
}

/** The line that goes with the link in a message. */
export const shareText = (station: Pick<FormattedStation, 'name'>) => `${station.name} on MinkeFM`;

interface SharedStationOptions {
    /** The genre being browsed: a station that belongs to it stays under it. */
    genre: () => Genre;
    play: (station: FormattedStation) => void;
    /** A toast. */
    say: (title: string, message: string) => void;
}

export function useSharedStation(mobile: boolean, options: SharedStationOptions) {
    /**
     * The phone's share sheet; on the desktop, and wherever no sheet opened, the
     * link is copied instead.
     */
    const share = async (station: FormattedStation | null) => {
        if (!station) return;
        const url = shareLink(station);
        if (!url) {
            options.say('Cannot share', 'This station has no link to share.');
            return;
        }
        const shown = mobile && await invoke<boolean>('share_station', {text: shareText(station), url})
            .catch(() => false);
        if (shown) return;
        await writeClipboard(url);
        options.say('Link copied', `Anyone who opens it gets ${station.name}.`);
    };

    /** The id being looked up, so a link opened twice is one lookup and one station. */
    let opening = '';

    const open = async (id: string) => {
        if (!STATION_ID.test(id) || id === opening) return;
        opening = id;
        try {
            const station = await fetchStationById(id, options.genre());
            if (!station) {
                options.say('Shared station', 'It is no longer on the air.');
                return;
            }
            options.play(station);
            options.say('Shared station', station.name);
        } catch {
            options.say('Shared station', 'Could not reach the station directory. Open the link again in a moment.');
        } finally {
            opening = '';
        }
    };

    /** Whatever link the app was opened with, once: asking takes it. */
    const takeWaiting = () => invoke<string | null>('take_shared_station').catch(() => null);

    /**
     * Called once the app's own start has picked its station, so a station that
     * was sent is played over that, never under it. From then on every link that
     * arrives is played as it does.
     */
    const start = async () => {
        void listen<string>('shared-station', async event => {
            // The same link is also left waiting; taken here so it is not played
            // a second time by whoever asks next.
            const waiting = await takeWaiting();
            void open(waiting ?? event.payload);
        });
        const waiting = await takeWaiting();
        if (waiting) void open(waiting);
    };

    return {share, start};
}
