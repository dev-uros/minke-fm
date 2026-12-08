import {afterEach, describe, expect, it, vi} from "vitest";
import {isOther, OTHER_COUNTRY, OTHER_GENRE, stationListPath} from "./otherStations.ts";
import {genreLabel} from "./useGenres.ts";
import {sceneForGenre} from "./useBackdrop.ts";
import {fetchGenre, searchStationsByName} from "./useStationsApi.ts";

const station = (uuid: string, name: string, extra: Record<string, unknown> = {}) => ({
    stationuuid: uuid, name, url: `https://example.com/${uuid}`, url_resolved: `https://example.com/${uuid}`,
    lastcheckok: 1, country: '', countrycode: '', state: '', tags: '', ...extra
});

afterEach(() => vi.unstubAllGlobals());

describe('the "Other" lists', () => {
    it('reads each list from the right place in the directory', () => {
        expect(stationListPath(OTHER_GENRE)).toBe('bytagexact/');
        expect(stationListPath(OTHER_COUNTRY)).toBe('bycountrycodeexact/');
        expect(stationListPath('country:rs')).toBe('bycountrycodeexact/RS');
        expect(stationListPath('drum and bass')).toBe('bytag/drum%20and%20bass');
        // "other" is a real tag in the directory and stays one.
        expect(stationListPath('other')).toBe('bytag/other');
        expect(isOther('other')).toBe(false);
    });

    it('is shown as "other", never by its key', () => {
        expect(genreLabel(OTHER_GENRE)).toBe('other');
        expect(genreLabel(OTHER_COUNTRY)).toBe('other');
    });

    it('gets its own backdrops, not the country-music ones', () => {
        expect(sceneForGenre(OTHER_GENRE)).toBe('other');
        expect(sceneForGenre(OTHER_COUNTRY)).toBe('other');
    });

    it('goes by the station\'s own tags where the genre is a place', () => {
        // The key itself used to be matched, and "country:rs" has "country" in it.
        expect(sceneForGenre('country:rs')).toBe('other');
        expect(sceneForGenre('country:rs', 'news,talk')).toBe('other');
        expect(sceneForGenre('country:rs', 'news, classic rock,pop')).toBe('rock');
        expect(sceneForGenre('country:us', 'country')).toBe('country');
        expect(sceneForGenre(OTHER_COUNTRY, 'dance,house')).toBe('electronic');
        // A genre is still a genre, whatever the station's tags say.
        expect(sceneForGenre('jazz', 'rock')).toBe('jazz');
        expect(sceneForGenre(OTHER_GENRE, 'rock')).toBe('other');
        expect(sceneForGenre('something unheard of')).toBe('lofi');
    });

    it('asks for the stations with no tag, and files them under the key', async () => {
        const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify([station('a', 'Radio 538')])));
        vi.stubGlobal('fetch', fetch);
        vi.stubGlobal('indexedDB', undefined);
        const stations = await fetchGenre(OTHER_GENRE);
        expect(String(fetch.mock.calls[0][0])).toContain('/json/stations/bytagexact/?');
        expect(stations[0]).toMatchObject({name: 'Radio 538', type: OTHER_GENRE});
    });
});

describe('searching the whole directory by name', () => {
    it('asks for the longest word and ranks the answer by everything typed', async () => {
        const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify([
            station('a', 'Antenne Vorarlberg'),
            station('b', 'Radio Vorarlberg'),
            station('c', 'Antenne Vorarlberg Classic Rock'),
        ])));
        vi.stubGlobal('fetch', fetch);

        const found = await searchStationsByName('classic rock Vorarlberg', 'jazz');

        const url = new URL(String(fetch.mock.calls[0][0]));
        expect(url.pathname).toBe('/json/stations/search');
        expect(url.searchParams.get('name')).toBe('vorarlberg');
        expect(url.searchParams.get('hidebroken')).toBe('true');
        // Only the one with every word. It has no tags, as the real one did when it
        // dropped out of every genre, so it plays under "Other", not under "jazz".
        expect(found.map(s => s.id)).toEqual(['c']);
        expect(found[0].type).toBe('other:genre');
    });

    it('does not ask for a word or two letters', async () => {
        const fetch = vi.fn();
        vi.stubGlobal('fetch', fetch);
        expect(await searchStationsByName('fm', 'rock')).toEqual([]);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('tries the other mirror, and says so when neither answers', async () => {
        const fetch = vi.fn()
            .mockResolvedValueOnce(new Response('No available server', {status: 503}))
            .mockResolvedValueOnce(new Response(JSON.stringify([station('a', 'Radio Koper')])));
        vi.stubGlobal('fetch', fetch);
        expect((await searchStationsByName('koper', 'rock')).map(s => s.id)).toEqual(['a']);

        vi.stubGlobal('fetch', vi.fn(async () => new Response('No available server', {status: 503})));
        await expect(searchStationsByName('koper', 'rock')).rejects.toThrow('503');
    });
});
