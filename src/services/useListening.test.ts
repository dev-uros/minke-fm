import {describe, expect, it} from "vitest";
import {createListeningClock, listeningStats, listeningTag, type Ledger} from "./useListening.ts";
import {OTHER_COUNTRY, OTHER_GENRE} from "./otherStations.ts";

const memory = (initial: Ledger = {}) => {
    const writes: Ledger[] = [];
    return {
        writes,
        store: {read: () => ({...initial}), write: (ledger: Ledger) => { writes.push({...ledger}); }}
    };
};

describe('what a station counts towards', () => {
    it('is the genre it was tuned in under and the country it broadcasts from', () => {
        expect(listeningTag({type: 'rock', countryCode: 'DE'})).toBe('rock|DE');
        expect(listeningTag({type: 'rock'})).toBe('rock|');
        expect(listeningTag({type: OTHER_GENRE, countryCode: 'at'})).toBe('other:genre|AT');
    });

    it('is only the country when it was reached through one', () => {
        expect(listeningTag({type: 'country:rs', countryCode: 'RS'})).toBe('|RS');
        // Saved before stations kept their country: the key still says where.
        expect(listeningTag({type: 'country:rs'})).toBe('|RS');
        expect(listeningTag({type: OTHER_COUNTRY})).toBe('|other');
    });

    it('adds up in all, per genre and per country', () => {
        const stats = listeningStats({'rock|DE': 600, 'rock|US': 300, '|DE': 120, 'jazz|': 60, '|other': 30, 'other:genre|AT': 10});
        expect(stats.total).toBe(1120);
        expect(stats.genres).toEqual({rock: 900, jazz: 60, 'other:genre': 10});
        expect(stats.countries).toEqual({'country:de': 720, 'country:us': 300, 'other:country': 30, 'country:at': 10});
    });
});

describe('the desktop clock', () => {
    it('writes the ledger out each time a minute fills, not before', () => {
        const {store, writes} = memory();
        const clock = createListeningClock(store);
        clock.setTag('rock|DE');

        for (let i = 0; i < 236; i++) clock.add(0.25);   // 59 seconds
        expect(writes).toHaveLength(0);
        for (let i = 0; i < 4; i++) clock.add(0.25);     // the 60th
        expect(writes).toHaveLength(1);
        expect(writes[0]).toEqual({'rock|DE': 60});

        for (let i = 0; i < 240; i++) clock.add(0.25);
        expect(writes).toHaveLength(2);
        expect(writes[1]['rock|DE']).toBe(120);
    });

    it('writes what was heard when the station is left or paused', () => {
        const {store, writes} = memory({'rock|DE': 90});
        const clock = createListeningClock(store);
        clock.setTag('rock|DE');
        clock.add(20);
        clock.setTag('jazz|FR');
        expect(writes[writes.length - 1]).toEqual({'rock|DE': 110});

        clock.add(15);
        clock.flush();
        expect(writes[writes.length - 1]).toEqual({'rock|DE': 110, 'jazz|FR': 15});
        // Nothing new, nothing written.
        clock.flush();
        expect(writes).toHaveLength(2);
    });

    it('counts nothing before it knows what is playing', () => {
        const {store, writes} = memory();
        const clock = createListeningClock(store);
        clock.add(120);
        clock.flush();
        expect(writes).toHaveLength(0);
    });
});
