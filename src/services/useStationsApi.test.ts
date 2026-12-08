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

        const result = fetchStationById('a', 'rock');
        await vi.advanceTimersByTimeAsync(2_000);

        expect((await result)?.name).toBe('Radio A');
        expect(fetch).toHaveBeenCalledTimes(3);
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
