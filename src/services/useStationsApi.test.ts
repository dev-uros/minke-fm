import {afterEach, describe, expect, it, vi} from "vitest";
import {fetchGenre, fetchStationById, searchStationsByName} from "./useStationsApi.ts";

vi.mock("./useStationCache.ts", () => ({
    readGenre: vi.fn(), writeGenre: vi.fn(() => Promise.resolve()), clearGenres: vi.fn()
}));

const stationJson = {
    stationuuid: 'a', name: 'Radio A', url: 'https://a.example/stream',
    url_resolved: 'https://a.example/stream', country: 'Serbia', state: '', lastcheckok: 1
};

const unavailable = () => new Response('No available server', {status: 503});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe("fetchGenre", () => {
    it("goes round the mirrors again after a burst of 503s", async () => {
        vi.useFakeTimers();
        const fetch = vi.fn()
            .mockResolvedValueOnce(unavailable())
            .mockResolvedValueOnce(unavailable())
            .mockResolvedValueOnce(unavailable())
            .mockResolvedValue(new Response(JSON.stringify([stationJson])));
        vi.stubGlobal('fetch', fetch);

        const result = fetchGenre('rock');
        await vi.runAllTimersAsync();

        expect((await result).map(s => s.id)).toEqual(['a']);
        expect(fetch).toHaveBeenCalledTimes(4);
    });

    it("gives up after the last round", async () => {
        vi.useFakeTimers();
        const fetch = vi.fn(() => Promise.resolve(unavailable()));
        vi.stubGlobal('fetch', fetch);

        const result = fetchGenre('rock');
        const failed = expect(result).rejects.toThrow('503');
        await vi.runAllTimersAsync();
        await failed;

        // Two mirrors, four rounds.
        expect(fetch).toHaveBeenCalledTimes(8);
    });
});

describe("fetchStationById", () => {
    it("goes round the mirrors again after a burst of 503s", async () => {
        vi.useFakeTimers();
        const fetch = vi.fn()
            .mockResolvedValueOnce(unavailable())
            .mockResolvedValueOnce(unavailable())
            .mockResolvedValue(new Response(JSON.stringify([stationJson])));
        vi.stubGlobal('fetch', fetch);

        const result = fetchStationById('a', 'rock');
        await vi.advanceTimersByTimeAsync(2_000);

        expect((await result)?.name).toBe('Radio A');
        expect(fetch).toHaveBeenCalledTimes(3);
    });

    it("files the station under its own genre when it does not belong to the open one", async () => {
        const answer = (tags: string, countrycode = 'RS') => vi.stubGlobal('fetch', vi.fn().mockImplementation(
            async () => new Response(JSON.stringify([{...stationJson, tags, countrycode}]))));

        // The first tag the picker offers, whatever comes before it.
        answer('eclectic radio,classic rock,rock,80s');
        expect((await fetchStationById('a', 'classical'))?.type).toBe('classic rock');
        // A tag that only contains a genre the picker offers.
        answer('listener supported, Classic  Rock Radio');
        expect((await fetchStationById('a', 'classical'))?.type).toBe('classic rock');
        // None the picker offers - Radio Paradise's real tags: "Other", not "california".
        answer('california,eclectic,free,internet,non-commercial,paradise,radio');
        expect((await fetchStationById('a', 'classical'))?.type).toBe('other:genre');
        // No tags at all: where the picker keeps those.
        answer('');
        expect((await fetchStationById('a', 'classical'))?.type).toBe('other:genre');
        // From a country it is not in.
        answer('rock');
        expect((await fetchStationById('a', 'country:de'))?.type).toBe('rock');
    });

    it("leaves the station under the open genre when it belongs there", async () => {
        const answer = (tags: string, countrycode = 'RS') => vi.stubGlobal('fetch', vi.fn().mockImplementation(
            async () => new Response(JSON.stringify([{...stationJson, tags, countrycode}]))));

        // "rock" lists every station with a tag containing the word.
        answer('eclectic radio,classic rock,80s');
        expect((await fetchStationById('a', 'rock'))?.type).toBe('rock');
        answer('pop,jazz');
        expect((await fetchStationById('a', 'country:rs'))?.type).toBe('country:rs');
        answer('');
        expect((await fetchStationById('a', 'other:genre'))?.type).toBe('other:genre');
        answer('jazz', '');
        expect((await fetchStationById('a', 'other:country'))?.type).toBe('other:country');
    });

    it("is null when the directory has no such station", async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('[]')));
        expect(await fetchStationById('a', 'rock')).toBeNull();
    });

    it("gives up after three rounds", async () => {
        vi.useFakeTimers();
        const fetch = vi.fn().mockImplementation(async () => unavailable());
        vi.stubGlobal('fetch', fetch);

        const result = fetchStationById('a', 'rock').catch(error => error);
        await vi.advanceTimersByTimeAsync(6_000);

        expect(await result).toBeInstanceOf(Error);
        expect(fetch).toHaveBeenCalledTimes(6);
    });
});

describe("searchStationsByName", () => {
    it("files each station found under the genre it should play under", async () => {
        vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(JSON.stringify([
            {...stationJson, stationuuid: 'a', name: 'Radio Alpha Rock', tags: 'rock,hard rock', url: 'https://a.example/1', url_resolved: 'https://a.example/1'},
            {...stationJson, stationuuid: 'b', name: 'Radio Alpha Classic', tags: 'classical,baroque', url: 'https://a.example/2', url_resolved: 'https://a.example/2'},
            {...stationJson, stationuuid: 'c', name: 'Radio Alpha Plain', tags: '', url: 'https://a.example/3', url_resolved: 'https://a.example/3'}
        ]))));

        const found = await searchStationsByName('alpha', 'classical');
        const types = Object.fromEntries(found.map(station => [station.id, station.type]));
        // Searched from "classical": the rock station is rock, not classical.
        expect(types).toEqual({a: 'rock', b: 'classical', c: 'other:genre'});
    });
});
