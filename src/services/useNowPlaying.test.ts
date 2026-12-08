import {describe, expect, it} from "vitest";
import {classifyTitle} from "./useNowPlaying.ts";

describe('what a stream title is taken for', () => {
    it('is a track when it reads artist - song', () => {
        expect(classifyTitle('Goran Bregovic - Kalasnjikov', null, 'Radio S')).toEqual({artist: 'Goran Bregovic', song: 'Kalasnjikov'});
        expect(classifyTitle('Guns N` Roses  -  Sweet Child O` Mine', 'Rock FM', 'Rock FM'))
            .toEqual({artist: "Guns N' Roses", song: "Sweet Child O' Mine"});
    });

    it('is nothing when it is the station naming itself', () => {
        expect(classifyTitle('EUROPE 2 - POP RADIO', 'Europe 2', 'Europe 2')).toBeNull();
        expect(classifyTitle('RADIO BOB - Power Metal', null, 'RADIO BOB!')).toBeNull();
        expect(classifyTitle('www.radioeins.de', 'radioeins', 'radioeins')).toBeNull();
    });

    it('is nothing when it is an advert', () => {
        // Yurd FM, Azerbaijan, between songs.
        expect(classifyTitle('Reklam - Yerləşdirmək üçün (+994) 12 345 67 89', 'Yurd FM', 'Yurd FM')).toBeNull();
        expect(classifyTitle('Reklam - Yurd FM', null, null)).toBeNull();
        expect(classifyTitle('WERBUNG - Jetzt neu', null, 'Antenne')).toBeNull();
        expect(classifyTitle('Radio Uno - Publicité', null, null)).toBeNull();
        expect(classifyTitle('Call us - +381 11 123 4567', null, null)).toBeNull();
    });

    it('keeps real songs that only look like one', () => {
        expect(classifyTitle('Tommy Tutone - 867-5309/Jenny', null, 'Rock FM')).toEqual({artist: 'Tommy Tutone', song: '867-5309/Jenny'});
        expect(classifyTitle('Wilson Pickett - 634-5789', null, null)).not.toBeNull();
        expect(classifyTitle('The Commercials - Hold On', null, null)).not.toBeNull();
        expect(classifyTitle('Ed Sheeran - + (Deluxe)', null, null)).not.toBeNull();
        expect(classifyTitle('Blink-182 - What\'s My Age Again?', null, null)).not.toBeNull();
    });
});
