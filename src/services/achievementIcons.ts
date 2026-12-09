import type {Achievement} from "./useAchievements.ts";

/**
 * What a stamp shows in its middle when it is not a flag: one drawing per family of
 * genres, so every kind of rock carries the same bolt, with a few genres that have
 * an obvious picture of their own.
 *
 * Outline paths on a 24 grid, drawn in the stamp's ink. The record is Tabler's
 * (MIT), as in PlayerIcon.vue; the rest were drawn for this.
 */
const FAMILY_ICONS: Record<string, string> = {
    'Chill': 'M4 15v-3a8 8 0 0 1 16 0v3M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z',
    'Synth': 'M4 14a8 8 0 0 1 16 0M2 14h20M5 17.5h14M8 21h8M12 2v1.5',
    'Electronic': 'M2 12h3l2-7l4 14l3-11l2 4h6',
    'Rock': 'M13 2L4 14h7l-1 8l9-12h-7z',
    'Metal': 'M12 3a8 8 0 0 0-5 14.2V20h10v-2.8A8 8 0 0 0 12 3M9 11v2M15 11v2M12 15.5v1.5M10 20v-2M14 20v-2',
    'Jazz & Blues': 'M2 9v4M2 11h12l7-4v8l-7-4M6 11v5h6v-5M9 11v5',
    'Hip-Hop': 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4M8 22h8',
    'Pop': 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z',
    'Country & Folk': 'M2 15c3 3.5 17 3.5 20 0M6 16c0-5 1-10 3-10c1.5 0 1.5 1.5 3 1.5S13.5 6 15 6c2 0 3 5 3 10',
    'Classical': 'M3 5h18v14H3zM9 5v14M15 5v14M7.5 5v7h3V5M13.5 5v7h3V5',
    'Reggae': 'M12 21c0-5 .5-8 1.5-11M13.5 10c-2-4-6-4.5-9-2M13.5 10c-.5-4 2-6.5 5.5-6.5M13.5 10c3-2 6-1 7.5 2M13.5 10c-3 0-5.5 2-6 5M8 21h8',
    'Latin': 'M4 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0M10.5 11.2L15 20M13 15a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M14.5 12.2L12 6',
    'World': 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3 12h18M12 3c3.5 3 3.5 15 0 18M12 3c-3.5 3-3.5 15 0 18',
    'Screen': 'M3 10h18v10H3zM3 10l1-4l16.5-3l.5 3.5zM8 5.2l2 4.3M13 4.3l2 4.4',
    'Spiritual': 'M12 3c0 3 4 5 4 9.5a4 4 0 0 1-8 0c0-1.8.8-3 2-4c0 1.5.5 2.5 1.5 3C12 9 11 6 12 3M9 21h6',
    'Eras': 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0m8 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0m-4 0a5 5 0 0 1 5-5m0 10a5 5 0 0 0 5-5',
};

/** A mast sending: whatever fits nowhere else. */
const OTHER_ICON = 'M12 10v11M8 21l4-11l4 11M9.5 17h5M8.5 7a5 5 0 0 1 7 0M5.5 4.5a9 9 0 0 1 13 0';
const MOON = 'M20 13.5A8 8 0 1 1 10.5 4a6.5 6.5 0 0 0 9.5 9.5';
const GAMEPAD = 'M6 9h12a4 4 0 0 1 4 4v1a3 3 0 0 1-5.5 1.5L15 14H9l-1.5 1.5A3 3 0 0 1 2 14v-1a4 4 0 0 1 4-4M7 11v2.5M5.8 12.2h2.5M16 11.5h.01M18 13h.01';

/** Genres whose own picture says more than their family's. */
const GENRE_ICONS: Record<string, string> = {
    'ambient': MOON, 'sleep': MOON, 'meditation': MOON, 'new age': MOON, 'relaxation': MOON,
    'video game music': GAMEPAD, 'chiptune': GAMEPAD,
};

/** The path a genre's stamp is drawn with. */
export function stampIcon(achievement: Pick<Achievement, 'key' | 'family'>): string {
    return GENRE_ICONS[achievement.key] ?? FAMILY_ICONS[achievement.family ?? ''] ?? OTHER_ICON;
}
