import {afterEach, describe, expect, it, vi} from "vitest";
import {fetchGenre, fetchStationById} from "./useStationsApi.ts";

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

        const result = fetchStationById('a');
        await vi.advanceTimersByTimeAsync(2_000);

        expect((await result)?.name).toBe('Radio A');
        expect(fetch).toHaveBeenCalledTimes(3);
    });

    it("files the station under its own genre, not the one that was open", async () => {
        const answer = (tags: string) => vi.stubGlobal('fetch', vi.fn().mockImplementation(
            async () => new Response(JSON.stringify([{...stationJson, tags}]))));

        // The first tag the picker offers, whatever comes before it.
        answer('eclectic radio,classic rock,rock,80s');
        expect((await fetchStationById('a'))?.type).toBe('classic rock');
        // None the picker offers: its first tag, which plays like any other.
        answer(' Eclectic  Radio ,listener supported');
        expect((await fetchStationById('a'))?.type).toBe('eclectic radio');
        // No tags at all: where the picker keeps those.
        answer('');
        expect((await fetchStationById('a'))?.type).toBe('other:genre');
    });

    it("is null when the directory has no such station", async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('[]')));
        expect(await fetchStationById('a')).toBeNull();
    });

    it("gives up after three rounds", async () => {
        vi.useFakeTimers();
        const fetch = vi.fn().mockImplementation(async () => unavailable());
        vi.stubGlobal('fetch', fetch);

        const result = fetchStationById('a').catch(error => error);
        await vi.advanceTimersByTimeAsync(6_000);

        expect(await result).toBeInstanceOf(Error);
        expect(fetch).toHaveBeenCalledTimes(6);
    });
});
