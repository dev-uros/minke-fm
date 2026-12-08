import {beforeEach, describe, expect, it, vi} from "vitest";
import type {FormattedStation} from "../types";

const ID = '960e6d2a-0601-11e8-ae97-52543be04c81';
const station: FormattedStation = {
    name: 'Radio Paradise', id: ID, url: 'https://rp.example/stream', urlResolved: '', country: 'USA', state: '', type: 'rock'
};

const tauri = vi.hoisted(() => ({
    waiting: null as string | null,
    shown: true,
    shared: [] as Array<{text: string, url: string}>,
    listeners: [] as Array<(event: {payload: string}) => void>
}));
const api = vi.hoisted(() => ({fetchStationById: vi.fn()}));
const clipboard = vi.hoisted(() => ({writeClipboard: vi.fn(() => Promise.resolve())}));

vi.mock("@tauri-apps/api/core", () => ({
    invoke: async (command: string, args: {text: string, url: string}) => {
        if (command === 'take_shared_station') {
            const waiting = tauri.waiting;
            tauri.waiting = null;
            return waiting;
        }
        if (command === 'share_station') {
            tauri.shared.push(args);
            return tauri.shown;
        }
        throw new Error(command);
    }
}));
vi.mock("@tauri-apps/api/event", () => ({
    listen: async (_name: string, handler: (event: {payload: string}) => void) => {
        tauri.listeners.push(handler);
        return () => {};
    }
}));
vi.mock("./useStationsApi.ts", () => api);
vi.mock("./clipboard.ts", () => clipboard);

import {shareLink, useSharedStation} from "./useSharedStation.ts";

const setup = (mobile: boolean) => {
    const played: FormattedStation[] = [];
    const said: string[] = [];
    const shared = useSharedStation(mobile, {
        genre: () => 'jazz',
        play: found => played.push(found),
        say: (title, message) => said.push(`${title}: ${message}`)
    });
    return {played, said, ...shared};
};

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

beforeEach(() => {
    tauri.waiting = null;
    tauri.shown = true;
    tauri.shared.length = 0;
    tauri.listeners.length = 0;
    api.fetchStationById.mockReset().mockResolvedValue({...station, type: 'jazz'});
    clipboard.writeClipboard.mockClear();
});

describe('the link for a station', () => {
    it('is the site address with the station id', () => {
        expect(shareLink(station)).toBe(`https://minkefm.fifthguild.com/s/${ID}`);
        expect(shareLink({id: ID.toUpperCase()})).toBe(`https://minkefm.fifthguild.com/s/${ID}`);
    });

    it('is nothing for a station the directory would not know', () => {
        expect(shareLink({id: ''})).toBe('');
        expect(shareLink({id: 'my-own-stream'})).toBe('');
        expect(shareLink({id: `${ID}/../x`})).toBe('');
    });
});

describe('sharing', () => {
    it('opens the share sheet on a phone', async () => {
        const {share, said} = setup(true);
        await share(station);
        expect(tauri.shared).toEqual([{text: 'Radio Paradise on MinkeFM', url: `https://minkefm.fifthguild.com/s/${ID}`}]);
        expect(clipboard.writeClipboard).not.toHaveBeenCalled();
        expect(said).toEqual([]);
    });

    it('copies the link on the desktop', async () => {
        const {share, said} = setup(false);
        await share(station);
        expect(tauri.shared).toEqual([]);
        expect(clipboard.writeClipboard).toHaveBeenCalledWith(`https://minkefm.fifthguild.com/s/${ID}`);
        expect(said).toEqual(['Link copied: Anyone who opens it gets Radio Paradise.']);
    });

    it('copies the link when the phone has no sheet to show', async () => {
        tauri.shown = false;
        const {share} = setup(true);
        await share(station);
        expect(clipboard.writeClipboard).toHaveBeenCalledOnce();
    });

    it('says so when there is nothing to share', async () => {
        const {share, said} = setup(true);
        await share({...station, id: 'not-an-id'});
        expect(tauri.shared).toEqual([]);
        expect(said).toEqual(['Cannot share: This station has no link to share.']);
    });
});

describe('a station that was sent', () => {
    it('plays when the app was opened by its link', async () => {
        tauri.waiting = ID;
        const {start, played, said} = setup(true);
        await start();
        await settle();
        expect(api.fetchStationById).toHaveBeenCalledWith(ID, 'jazz');
        expect(played.map(found => found.id)).toEqual([ID]);
        expect(said).toEqual(['Shared station: Radio Paradise']);
    });

    it('plays nothing when the app was just opened', async () => {
        const {start, played} = setup(true);
        await start();
        await settle();
        expect(api.fetchStationById).not.toHaveBeenCalled();
        expect(played).toEqual([]);
    });

    it('plays when a link arrives while the app is open, once', async () => {
        const {start, played} = setup(true);
        await start();
        // The native side both announces the link and leaves it waiting.
        tauri.waiting = ID;
        tauri.listeners[0]({payload: ID});
        await settle();
        await settle();
        expect(played).toHaveLength(1);
        // Nothing is left to be played again by the next start.
        expect(tauri.waiting).toBeNull();
    });

    it('says the station is gone rather than playing nothing silently', async () => {
        api.fetchStationById.mockResolvedValue(null);
        tauri.waiting = ID;
        const {start, played, said} = setup(true);
        await start();
        await settle();
        expect(played).toEqual([]);
        expect(said).toEqual(['Shared station: It is no longer on the air.']);
    });

    it('says the directory did not answer', async () => {
        api.fetchStationById.mockRejectedValue(new Error('down'));
        tauri.waiting = ID;
        const {start, played, said} = setup(true);
        await start();
        await settle();
        expect(played).toEqual([]);
        expect(said[0]).toMatch(/^Shared station: Could not reach/);
    });

    it('ignores an id that is not one', async () => {
        tauri.waiting = '../../json/stations';
        const {start, played} = setup(true);
        await start();
        await settle();
        expect(api.fetchStationById).not.toHaveBeenCalled();
        expect(played).toEqual([]);
    });
});
