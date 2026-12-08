import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {forgetStationCounts, knownStationCount, rememberStationCount} from "./useStationCounts.ts";
import {fetchGenre} from "./useStationsApi.ts";
import {useGenres} from "./useGenres.ts";

const station = (uuid: string, name: string) => ({
    stationuuid: uuid, name, url: `https://example.com/${uuid}`, url_resolved: `https://example.com/${uuid}`,
    lastcheckok: 1, country: '', countrycode: '', state: '', tags: 'rock'
});

beforeEach(() => {
    localStorage.clear();
    forgetStationCounts();
});
afterEach(() => vi.unstubAllGlobals());

describe('real station counts', () => {
    it('remembers what a genre came to, duplicates left out', async () => {
        vi.stubGlobal('indexedDB', undefined);
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([
            station('a', 'Rock FM'), station('b', 'ROCK FM'), station('c', 'Radio Rock'),
        ]))));

        const list = await fetchGenre('rock');

        expect(list).toHaveLength(2);
        expect(knownStationCount('rock')).toBe(2);
        expect(JSON.parse(localStorage.getItem('minke-fm:station-counts:v1')!)).toEqual({rock: 2});
    });

    it('is what the picker shows, ahead of the directory\'s count for the exact tag', async () => {
        rememberStationCount('rock', 4404);
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([
            {name: 'rock', stationcount: 2845}, {name: 'jazz', stationcount: 1500},
        ]))));

        const {genres, loadCounts} = useGenres();
        await loadCounts();

        const count = (name: string) => genres.value.find(option => option.name === name)?.stationCount;
        expect(count('rock')).toBe(4404);
        // Never loaded: the directory's number stands in.
        expect(count('jazz')).toBe(1500);
    });
});
