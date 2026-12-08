import {shallowRef} from "vue";
import {Genre} from "../types";
import {Backdrop, pickBackdrop} from "../backdrops";
import {OTHER_COUNTRY, OTHER_GENRE} from "./otherStations.ts";
import {isCountryGenre} from "./useCountries.ts";

/**
 * Picks the animated backdrop for a genre.
 *
 * There are thousands of playable genres, so they map onto a handful of
 * *scenes*, and each scene has its own set of pixel animations in
 * `src/backdrops/<scene>/`.
 */

/**
 * Genre to scene, first match wins - so order matters twice over.
 *
 * Specific families come first and vague modifiers last: "rock experimental"
 * has to land on rock, while a bare "experimental" belongs with the abstract
 * scenes. Likewise "minimal techno" is electronic, but "minimal" alone is not.
 */
const RULES: Array<[scene: string, words: string[]]> = [
    ['lofi', ['lofi', 'lo-fi', 'chillhop', 'jazzhop', 'chillout', 'chill', 'downtempo', 'study', 'sleep', 'relax', 'relaxation', 'meditation', 'lounge', 'easy listening']],
    ['synthwave', ['synthwave', 'retrowave', 'vaporwave', 'chillwave', 'darkwave', 'outrun', 'cyberpunk', 'synthpop', 'chiptune', 'synth']],
    ['metal', ['metal', 'thrash', 'doom', 'grindcore', 'metalcore']],
    ['rock', ['rock', 'punk', 'grunge', 'shoegaze', 'emo', 'hardcore', 'indie', 'alternative', 'noise', 'industrial']],
    ['jazz', ['jazz', 'swing', 'bebop', 'big band', 'fusion']],
    ['blues', ['blues', 'soul', 'funk', 'motown']],
    ['hiphop', ['hip hop', 'hiphop', 'rap', 'trap', 'boom bap', 'grime', 'drill', 'old school']],
    ['classical', ['classical', 'opera', 'baroque', 'orchestral', 'symphonic', 'symphony', 'choral', 'chamber', 'piano']],
    ['reggae', ['reggae', 'dub', 'ska', 'dancehall']],
    ['latin', ['latin', 'salsa', 'bachata', 'merengue', 'cumbia', 'reggaeton', 'tango', 'samba', 'flamenco', 'bossa', 'bossa nova']],
    ['country', ['country', 'bluegrass', 'americana']],
    ['folk', ['folk', 'singer-songwriter', 'acoustic', 'celtic']],
    ['gospel', ['gospel', 'worship', 'christian', 'spiritual']],
    ['screen', ['soundtrack', 'film music', 'video game', 'video game music', 'anime']],
    ['eras', ['oldies', '60s', '70s', '80s', '90s', '2000s', 'retro', 'classic hits']],
    ['world', ['world', 'world music', 'afrobeat', 'afrobeats', 'afro', 'highlife', 'arabic', 'indian', 'bollywood', 'greek', 'balkan', 'gypsy']],
    ['electronic', ['techno', 'house', 'trance', 'edm', 'electro', 'electronic', 'electronica', 'drum and bass', 'dnb', 'dubstep', 'dance', 'club', 'garage', 'jungle', 'breakbeat', 'idm', 'acid', 'hardstyle', 'eurodance', 'psytrance', 'disco']],
    ['pop', ['pop']],
    // Last: these words qualify other genres far more often than they stand alone.
    ['ambient', ['ambient', 'new age', 'nature', 'drone', 'experimental', 'minimal']]
];

/**
 * A place says nothing about the music: under a country, or under the stations with
 * no country, the backdrop goes by the station that is playing instead.
 */
export const backdropFollowsStation = (genre: Genre | undefined) =>
    !!genre && (isCountryGenre(genre) || genre === OTHER_COUNTRY);

/**
 * The scene for a genre. `tags` are the playing station's own (comma separated),
 * and only matter where the genre is a place: the first tag that belongs to a scene
 * decides, and a station with none that do gets the radio scenes of "other". It
 * used to be the key itself that was matched, so every country - "country:rs" -
 * showed barns and prairies.
 */
export function sceneForGenre(genre: Genre | undefined, tags?: string): string {
    if (!genre) return 'lofi';
    // The stations with no genre: nothing to go by at all.
    if (genre === OTHER_GENRE) return 'other';
    if (backdropFollowsStation(genre)) {
        for (const tag of (tags ?? '').split(',')) {
            const scene = matchScene(tag.trim());
            if (scene) return scene;
        }
        return 'other';
    }
    return matchScene(genre) ?? 'lofi';
}

function matchScene(genre: string): string | null {
    const name = genre.toLowerCase();
    // Whole-word matching, because substrings lie: "dance" sits inside
    // "dancehall" and "dub" inside "dubstep", and both sent genres to the
    // wrong scene entirely.
    const words = new Set(name.split(/[^a-z0-9]+/).filter(Boolean));

    for (const [scene, candidates] of RULES) {
        const hit = candidates.some(candidate =>
            candidate.includes(' ') ? name.includes(candidate) : words.has(candidate)
        );
        if (hit) return scene;
    }

    return null;
}

export function useBackdrop() {
    let scene = 'lofi';
    const backdrop = shallowRef<Backdrop | null>(pickBackdrop(scene, null));

    /** Shows a backdrop for the genre; called again for the same genre, it moves to another one. */
    const setGenre = (genre: Genre | undefined, tags?: string) => {
        scene = sceneForGenre(genre, tags);
        backdrop.value = pickBackdrop(scene, backdrop.value);
    };

    /**
     * Keeps the backdrop in step with what is playing, without being asked: a
     * favourite from another genre, the next station of a country. Changes the
     * picture only when the scene does, so stepping through stations of one kind
     * leaves it alone.
     */
    const follow = (genre: Genre | undefined, tags?: string) => {
        if (sceneForGenre(genre, tags) !== scene) setGenre(genre, tags);
    };

    return {backdrop, setGenre, follow};
}
