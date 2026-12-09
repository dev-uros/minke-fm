import {beforeEach, describe, expect, it} from "vitest";
import {
    buildAchievements, familyOf, formatLevel, formatListened, genreMark, groupByFamily, LEVELS, noteReached,
    TOTAL_LEVELS
} from "./useAchievements.ts";
import {GENRE_CATALOGUE} from "./useGenres.ts";

const H = 3600;

beforeEach(() => localStorage.clear());

describe('badges', () => {
    it('shows every genre and every country, listened to or not', () => {
        const set = buildAchievements({}, ['RS', 'DE', 'US']);
        // The catalogue and "Other"; the three countries and "Other".
        expect(set.genres).toHaveLength(GENRE_CATALOGUE.length + 1);
        expect(set.countries.map(c => c.key)).toEqual(['country:rs', 'country:de', 'country:us', 'other:country']);
        expect(set.genres.every(g => g.level === 0 && g.progress === 0)).toBe(true);
        expect(set.total.levels).toEqual(TOTAL_LEVELS);
    });

    it('counts a station towards its genre, its country and the total', () => {
        const set = buildAchievements({'rock|DE': 4 * H, '|DE': 7 * H, 'jazz|': 600}, ['RS', 'DE']);
        const rock = set.genres.find(g => g.key === 'rock')!;
        const germany = set.countries.find(c => c.key === 'country:de')!;

        expect(rock.seconds).toBe(4 * H);
        expect(rock.level).toBe(2);                       // past 30 min and 3 h
        expect(rock.progress).toBeCloseTo(1 / 7);         // 1 h of the 7 h between 3 h and 10 h
        expect(germany.seconds).toBe(11 * H);
        expect(germany.level).toBe(3);
        expect(set.total.seconds).toBe(11 * H + 600);
        expect(set.total.level).toBe(1);
        // Most listened first; the untouched keep their order behind.
        expect(set.genres.slice(0, 2).map(g => g.key)).toEqual(['rock', 'jazz']);
        expect(set.countries[0].key).toBe('country:de');
    });

    it('keeps a genre typed by hand and a country the list has dropped', () => {
        const set = buildAchievements({'shibuya kei|XK': 1900}, ['RS']);
        expect(set.genres[0]).toMatchObject({key: 'shibuya kei', name: 'Shibuya Kei', mark: 'SK', level: 1});
        expect(set.countries[0]).toMatchObject({key: 'country:xk', mark: 'XK', level: 1});
    });

    it('files every genre under a family, typed ones by the genre they contain', () => {
        expect(familyOf('classic rock')).toBe('Rock');
        expect(familyOf('melodic death metal')).toBe('Metal');
        expect(familyOf('shibuya kei')).toBe('Other');
        expect(familyOf('other:genre')).toBe('Other');
    });

    it('groups the genres into sections, the listened families first', () => {
        const set = buildAchievements({'jazz|': 5 * H, 'blues|': 600, 'rock|': H, 'shibuya kei|': 60}, []);
        const sections = groupByFamily(set.genres);

        expect(sections.slice(0, 3).map(s => s.name)).toEqual(['Jazz & Blues', 'Rock', 'Other']);
        expect(sections[0].started).toBe(2);
        expect(sections[0].items.slice(0, 2).map(g => g.key)).toEqual(['jazz', 'blues']);
        // Untouched families keep the catalogue's order behind them.
        expect(sections[3].name).toBe('Chill');
        expect(sections.flatMap(s => s.items)).toHaveLength(set.genres.length);
    });

    it('is finished at the last level', () => {
        const rock = buildAchievements({'rock|': 120 * H}, []).genres[0];
        expect(rock.level).toBe(LEVELS.length);
        expect(rock.progress).toBe(1);
    });

    it('dates each level once, when it is first seen', () => {
        const first = noteReached(buildAchievements({'rock|DE': 2000}, ['DE']), 1000);
        expect(first.map(a => a.key).sort()).toEqual(['country:de', 'rock']);

        // Nothing new, nothing noted.
        const stored = () => JSON.parse(localStorage.getItem('minke-fm:achievements:v1')!);
        expect(noteReached(buildAchievements({'rock|DE': 2100}, ['DE'], stored()), 2000)).toEqual([]);

        // Two more levels for rock at once: both dated now, the first left alone.
        const later = noteReached(buildAchievements({'rock|DE': 2100, 'rock|US': 11 * H}, ['DE'], stored()), 3000);
        expect(later.find(a => a.key === 'rock')!.reachedAt).toEqual([1000, 3000, 3000]);
        expect(stored()['country:de']).toEqual([1000]);
    });

    it('writes marks and times the way they are read', () => {
        expect(genreMark('Deep House')).toBe('DH');
        expect(genreMark('Rock')).toBe('ROC');
        expect(genreMark('Drum & Bass')).toBe('DB');
        expect(genreMark('80s')).toBe('80S');
        expect(formatListened(0)).toBe('not yet');
        expect(formatListened(40)).toBe('under a minute');
        expect(formatListened(42 * 60)).toBe('42 min');
        expect(formatListened(3 * H + 5 * 60)).toBe('3 h 05 min');
        expect(formatListened(120 * H + 60)).toBe('120 h');
        expect(formatLevel(1800)).toBe('30 min');
        expect(formatLevel(100 * H)).toBe('100 h');
    });
});
