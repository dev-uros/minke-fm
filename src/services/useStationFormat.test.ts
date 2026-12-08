import {describe, expect, it} from "vitest";
import {formatStations, streamKey} from "./useStationFormat.ts";
import type {Station} from "../types";

const station = (name: string, url: string, uuid = name): Station => ({
    stationuuid: uuid, name, url, url_resolved: url, country: 'Germany', countrycode: 'DE', state: '', tags: '', lastcheckok: 1
} as Station);

describe('telling streams apart', () => {
    it('ignores where the listener is said to come from', () => {
        expect(streamKey('https://a.example/live?ref=radiobrowser-top100')).toBe(streamKey('https://a.example/live?ref=rb-club'));
        expect(streamKey('https://a.example/live?utm_source=x&ref=y')).toBe(streamKey('https://a.example/live'));
    });

    it('keeps everything that picks the stream', () => {
        expect(streamKey('https://a.example/live?sid=1')).not.toBe(streamKey('https://a.example/live?sid=2'));
        expect(streamKey('https://a.example/proxy/one?mp=/stream')).not.toBe(streamKey('https://a.example/proxy/two?mp=/stream'));
        expect(streamKey('https://a.example/rock')).not.toBe(streamKey('https://a.example/jazz'));
        expect(streamKey('https://a.example:8000/live')).not.toBe(streamKey('https://a.example:8010/live'));
    });

    it('takes the hosts that all serve one stream for one', () => {
        const one = streamKey('https://breakz-high.rautemusik.fm/?ref=radiobrowser-top100-djcharts');
        expect(streamKey('https://breakz-2012-high.rautemusik.fm/?ref=rb-djclubcharts')).toBe(one);
        expect(streamKey('https://stream.breakz.fm/?ref=top100radio-browser')).toBe(one);
        expect(streamKey('https://radio2.breakz.fm/stream.mp3')).toBe(one);
        expect(streamKey('https://club-high.rautemusik.fm/?ref=radiobrowser-100-handsup')).toBe(one);
        // Not anything that merely has the word in it.
        expect(streamKey('https://breakz.fm.example.com/live')).not.toBe(one);
        expect(streamKey('https://notrautemusik.fm/live')).not.toBe(one);
    });

    it('leaves an address it cannot read as it is', () => {
        expect(streamKey('not an address')).toBe('not an address');
    });
});

describe('a genre list', () => {
    it('keeps one of a stream registered under many names, the most played', () => {
        const list = formatStations([
            station('# TOP 100 DJ CHARTS - DJ REMIX & CHARTS RADIO @ TikTok', 'https://breakz-high.rautemusik.fm/?ref=radiobrowser-top100-djcharts'),
            station('Real Techno Radio', 'https://techno.example/live'),
            station('-- # TOP 100 CHARTS --- DJ MIXES', 'https://breakz-high.rautemusik.fm/?ref=rb-djclubcharts0326'),
            station('#CLUB CHARTS -> TOP 100', 'https://radio.breakz.fm/?ref=club2-71'),
            station('## CLUB CHARTS - TOP 100', 'https://breakz-2012-high.rautemusik.fm/?ref=rb-clubcharts26'),
            station('Another Station', 'https://other.example/stream?ref=a'),
            station('Another Station Again', 'https://other.example/stream?ref=b'),
        ], 'techno');
        expect(list.map(found => found.name)).toEqual([
            '# TOP 100 DJ CHARTS - DJ REMIX & CHARTS RADIO @ TikTok', 'Real Techno Radio', 'Another Station'
        ]);
    });
});
