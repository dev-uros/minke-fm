import type {FormattedStation, Genre, Station} from "../types";

/**
 * The webview runs on a secure custom scheme, so plain-http streams are the
 * first thing WKWebView refuses to load. We keep them - some good stations are
 * http-only - but sort them last so we try the ones most likely to work first.
 */
const isSecure = (url: string) => url.startsWith('https://');

/**
 * .pls/.m3u are text playlists, not audio - an <audio> element cannot play
 * them. (.m3u8 is HLS, which WebKit does handle natively, so it stays.)
 */
const isPlaylistFile = (url: string) => /\.(pls|m3u|asx)(\?|$)/i.test(url);

/**
 * DASH and Smooth Streaming manifests: no platform the app runs on plays them in an
 * <audio> element or the native players as they are set up, so they are left out
 * rather than tried, failed and skipped.
 */
const isUnsupportedManifest = (url: string) => /\.(mpd|ism)(\/|\?|$)/i.test(url);

/**
 * Broadcasters register the same station many times over - different mounts,
 * bitrates or mirrors - so "Radio Swiss Jazz" turns up four times in one genre
 * and "ROCK FM" three. Deduplicating by URL misses all of those, because the
 * URLs genuinely differ. Matching on the name is what collapses them.
 */
const nameKey = (name: string) =>
    name.toLowerCase().replace(/[^a-z0-9À-￿]/g, '');

/**
 * Hosts that all hand out one and the same stream, whatever the entry is called.
 *
 * Measured 2026-12-08: thirty directory entries with names like "# TOP 100 DJ CHARTS
 * - DJ REMIX & CHARTS RADIO" sat on eight hosts under these two domains, filed under
 * 45 genres - twelve of the twenty most-played stations in "techno". Every host,
 * RauteMusik's own main channel included, answered with the same redirect to a single
 * address, and that address answered 404: a dozen dead stations in a row, which the
 * app skipped one after another without ever reaching sound.
 *
 * One of them is kept per list, the most played. Should these hosts go back to
 * serving different streams, this is where they are being merged.
 */
const ONE_STREAM_FAMILIES: [RegExp, string][] = [
    [/(^|\.)(rautemusik|breakz)\.fm$/i, 'family:rautemusik'],
];

/** In the address only to say where a listener came from; the stream is the same without them. */
const TRACKING_PARAMETER = /^(ref|referer|referrer|source|utm_.+)$/i;

/**
 * What tells two entries apart as streams: the address without the parts that only
 * track the listener, so the same mount registered under ten `?ref=` values is one.
 */
export function streamKey(url: string): string {
    try {
        const address = new URL(url);
        for (const [hosts, family] of ONE_STREAM_FAMILIES) {
            if (hosts.test(address.hostname)) return family;
        }
        for (const name of [...address.searchParams.keys()]) {
            if (TRACKING_PARAMETER.test(name)) address.searchParams.delete(name);
        }
        return address.toString();
    } catch {
        return url;
    }
}

export function formatStations(stations: Station[], type: Genre): FormattedStation[] {
    const seenStreams = new Set<string>();
    const seenNames = new Set<string>();
    const formatted: FormattedStation[] = [];

    for (const station of stations) {
        // url_resolved has redirects already followed, which is one less hop
        // that can fail mid-stream.
        const url = (station.url_resolved || station.url || '').trim();
        if (!url || !/^https?:\/\//i.test(url)) continue;
        if (station.lastcheckok === 0) continue;
        if (isPlaylistFile(url)) continue;
        if (isUnsupportedManifest(url)) continue;
        const stream = streamKey(url);
        if (seenStreams.has(stream)) continue;

        const name = station.name?.trim() || 'Unknown station';
        const key = nameKey(name);
        // Callers order by popularity, so the first copy seen is the best one.
        if (key && seenNames.has(key)) continue;

        seenStreams.add(stream);
        if (key) seenNames.add(key);

        formatted.push({
            name,
            id: station.stationuuid,
            url,
            urlResolved: station.url_resolved,
            country: station.country,
            state: station.state,
            ...(station.tags ? {tags: station.tags} : {}),
            ...(station.countrycode ? {countryCode: station.countrycode.toUpperCase()} : {}),
            type
        });
    }

    return formatted.sort((a, b) => Number(isSecure(b.url)) - Number(isSecure(a.url)));
}
