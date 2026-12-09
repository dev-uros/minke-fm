/**
 * Every country's flag, by upper-case ISO code, as the address of its file.
 *
 * country-flag-icons' square set (MIT): drawn to be cropped to a circle, which is
 * what a stamp does with it. Kept in a module of its own so the two hundred and
 * some addresses load with the stats window, not with the app.
 */
const files = import.meta.glob('/node_modules/country-flag-icons/1x1/*.svg', {
    query: '?url', import: 'default', eager: true
}) as Record<string, string>;

export const FLAG_URLS: Record<string, string> = Object.fromEntries(
    Object.entries(files).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -4), url])
);
