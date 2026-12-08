import type {Genre} from "../types";
import {countryCodeOf, isCountryGenre} from "./useCountries.ts";

/**
 * "Other": the stations nobody filed.
 *
 * A quarter of the directory was registered without a single tag, and about a
 * thousand stations without a country. Under the genres they were nowhere, and the
 * ones with neither could not be reached at all - Radio 538 and Al Jazeera Arabic
 * among them. So each side of the picker ends in an "Other": the stations with no
 * genre under Genres, the ones with no country under Countries.
 *
 * Both are "genres" with a reserved key, as a country is (useCountries.ts), so the
 * cache, the stand-in list, next/previous and favourites work for them unchanged.
 * The colon keeps the keys clear of real tags: "other" is itself a tag in the
 * directory, and typing it must still tune into that.
 */

/** Stations registered with no tag at all. */
export const OTHER_GENRE: Genre = 'other:genre';
/** Stations registered with no country. */
export const OTHER_COUNTRY: Genre = 'other:country';

export const isOther = (genre: Genre) => genre === OTHER_GENRE || genre === OTHER_COUNTRY;

/**
 * The directory list a genre is read from, under `/json/stations/`.
 *
 * An exact match on nothing is how the directory is asked for the stations that
 * have nothing there: `bytagexact/` with no tag, `bycountrycodeexact/` with no code.
 * Used by the app (useStationsApi.ts) and by the weekly stand-in job.
 */
export function stationListPath(genre: Genre): string {
    if (genre === OTHER_GENRE) return 'bytagexact/';
    if (genre === OTHER_COUNTRY) return 'bycountrycodeexact/';
    // A country is a "genre" too (useCountries.ts); only the list it is read from differs.
    if (isCountryGenre(genre)) return `bycountrycodeexact/${encodeURIComponent(countryCodeOf(genre))}`;
    return `bytag/${encodeURIComponent(genre)}`;
}
