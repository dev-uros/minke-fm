import {Backdrop, bayer, ditherPick, hash, hex, pixels, pulse, rng, wrappingNoise} from '../pixel';
import {dottedRing} from './draw';

/**
 * A globe made of dots, turning slowly in the dark. Somewhere on it a station comes
 * on the air: a point lights up, a ring spreads from it and a signal climbs away
 * into space. Then another, somewhere else. A satellite goes round and round.
 */
export const SIGNAL_GLOBE: Backdrop = {
    id: 'other-signal-globe',
    name: 'Signals from somewhere',
    bpm: 84,
    create(W, H) {
        const random = rng(1907);
        const cx = Math.round(W / 2);
        const cy = Math.round(H * 0.52);
        const R = Math.round(H * 0.37);
        const tilt = 0.36;
        const cosT = Math.cos(tilt), sinT = Math.sin(tilt);

        const space = ['#020308', '#050814', '#0a1024', '#101a34'].map(hex);
        const back = pixels(W, H, put => {
            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    const d = Math.hypot(x - cx, y - cy);
                    put(x, y, ditherPick(space, Math.max(0, 1.05 - d / (H * 0.95)), x, y));
                    // A thin halo of air around the planet.
                    const air = d - R;
                    if (air > 1 && air < 7 && 1 - air / 7 > bayer(x, y) + 0.45) put(x, y, hex('#16395c'));
                }
            }
        });

        const stars = Array.from({length: Math.round(W * 0.55)}, () => ({
            x: Math.floor(random() * W), y: Math.floor(random() * H), seed: random() * 100
        })).filter(s => Math.hypot(s.x - cx, s.y - cy) > R + 8);

        // The dots: a grid of latitude and longitude, each one land or sea. The land
        // is noise that wraps east to west, so the planet has no seam.
        const COLS = 96, ROWS = 41;
        const land = wrappingNoise(COLS, ROWS, 9, random);
        const fine = wrappingNoise(COLS, ROWS, 4, random);
        const dots: Array<{lon: number; sin: number; cos: number; land: boolean}> = [];
        for (let j = 0; j < ROWS; j++) {
            const lat = ((j / (ROWS - 1)) - 0.5) * Math.PI * 0.94;
            // Fewer dots towards the poles, where the circles of latitude are short.
            const count = Math.max(6, Math.round(COLS * Math.cos(lat)));
            for (let i = 0; i < count; i++) {
                const u = (i / count) * COLS;
                const height = land(u, j) * 0.7 + fine(u, j) * 0.3 - Math.abs(j / (ROWS - 1) - 0.5) * 0.12;
                dots.push({lon: (i / count) * Math.PI * 2, sin: Math.sin(lat), cos: Math.cos(lat), land: height > 0.47});
            }
        }
        const dry = dots.filter(d => d.land);

        // Where the stations are. Each has its own slow cycle of coming on the air.
        const stations = Array.from({length: 30}, (_, k) => ({
            ...dry[Math.floor(random() * dry.length)],
            period: 5 + Math.floor(random() * 6),
            phase: random() * 12,
            warm: k % 3 !== 0
        }));

        /** A point on the unit sphere after the planet's turn and its tilt: screen x, y and depth. */
        const project = (lon: number, sin: number, cos: number, turn: number, scale = 1) => {
            const x = cos * Math.sin(lon + turn);
            const z0 = cos * Math.cos(lon + turn);
            return {
                x: cx + x * R * scale,
                y: cy - (sin * cosT - z0 * sinT) * R * scale,
                z: sin * sinT + z0 * cosT
            };
        };

        const seaTones = ['#0c1c36', '#12294a', '#183a60'];
        const landTones = ['#1c5a52', '#2a8a70', '#4cc48e', '#9af0b4'];

        return (ctx, t, beat) => {
            ctx.drawImage(back.canvas, 0, 0);

            for (const s of stars) {
                const twinkle = 0.5 + 0.5 * Math.sin(t * (0.5 + (s.seed % 1.3)) + s.seed);
                if (twinkle < 0.3) continue;
                ctx.fillStyle = `rgba(190,205,240,${(twinkle * 0.8).toFixed(2)})`;
                ctx.fillRect(s.x, s.y, 1, 1);
            }

            const turn = t * 0.11;
            const orbit = t * 0.5;
            const sat = {x: Math.cos(orbit), z: Math.sin(orbit)};
            const drawSatellite = () => {
                const sx = Math.round(cx + sat.x * R * 1.42);
                const sy = Math.round(cy - sat.x * R * 0.34 + sat.z * R * 0.16);
                ctx.fillStyle = '#8fa0c0';
                ctx.fillRect(sx - 2, sy, 5, 1);
                ctx.fillStyle = '#e4ecff';
                ctx.fillRect(sx, sy - 1, 1, 3);
                if (Math.floor(t * 2) % 2) {
                    ctx.fillStyle = '#ff5a4a';
                    ctx.fillRect(sx, sy, 1, 1);
                }
            };
            if (sat.z < 0) drawSatellite();

            // The dots, sea first so the land sits over it. Lit from the upper left.
            for (const land of [false, true]) {
                const tones = land ? landTones : seaTones;
                for (const d of dots) {
                    if (d.land !== land) continue;
                    const p = project(d.lon, d.sin, d.cos, turn);
                    if (p.z <= 0.04) continue;
                    const light = p.z * 0.55 + ((cx - p.x) / R) * 0.25 + ((cy - p.y) / R) * 0.2 + 0.2;
                    const tone = Math.max(0, Math.min(tones.length - 1, Math.floor(light * tones.length)));
                    ctx.fillStyle = tones[tone];
                    ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
                }
            }

            // Stations on the air: a point, a ring spreading over the ground, and
            // the signal itself climbing straight up and away.
            for (const s of stations) {
                const life = ((t + s.phase) % s.period) / 2.6;
                const p = project(s.lon, s.sin, s.cos, turn);
                if (p.z <= 0.1) continue;
                const [r, g, b] = s.warm ? [255, 196, 96] : [120, 226, 255];
                ctx.fillStyle = `rgba(${r},${g},${b},${life < 1 ? 1 : 0.45})`;
                ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
                if (life >= 1) continue;

                ctx.fillStyle = `rgba(${r},${g},${b},${(0.95 - life * 0.5).toFixed(2)})`;
                ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y), 3, 1);
                ctx.fillRect(Math.round(p.x), Math.round(p.y) - 1, 1, 3);
                ctx.fillStyle = `rgba(${r},${g},${b},${((1 - life) * 0.8).toFixed(2)})`;
                dottedRing(ctx, p.x, p.y, 2 + life * 9, 2, Math.floor(t * 8));
                for (let k = 0; k < 5; k++) {
                    const out = 1.04 + ((life * 1.6 + k * 0.09) % 1) * 0.5;
                    const q = project(s.lon, s.sin, s.cos, turn, out);
                    ctx.fillStyle = `rgba(${r},${g},${b},${((1.54 - out) * 1.5 * (1 - life)).toFixed(2)})`;
                    ctx.fillRect(Math.round(q.x), Math.round(q.y), 1, 1);
                }
            }

            if (sat.z >= 0) drawSatellite();

            // The whole planet answers the beat, faintly.
            ctx.fillStyle = `rgba(90,200,220,${(0.05 * pulse(beat) * (hash(Math.floor(beat), 7) < 0.5 ? 1 : 0.4)).toFixed(3)})`;
            dottedRing(ctx, cx, cy, R + 3, 2, Math.floor(beat));
        };
    }
};
