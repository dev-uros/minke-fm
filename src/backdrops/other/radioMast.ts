import {Backdrop, bayer, canvas, ditherPick, hash, hex, pixels, pulse, rng, wrappingNoise} from '../pixel';
import {dottedRing, line} from './draw';

/**
 * A transmitter on a hill at night, sending to nobody in particular. Rings of
 * signal leave the top of the mast on the beat, its red beacons blink in turn,
 * thin cloud drifts across the stars, and the lights of a town flicker far below.
 */
export const RADIO_MAST: Backdrop = {
    id: 'other-radio-mast',
    name: 'Hilltop transmitter',
    bpm: 76,
    create(W, H) {
        const random = rng(404);
        const sky = ['#04050c', '#080d1e', '#0e1a34', '#17304c', '#255060', '#3d7872'].map(hex);

        const mastX = Math.round(W * 0.62);
        const topY = Math.round(H * 0.16);
        const hill = (x: number) =>
            H * 0.8 - Math.exp(-(((x - mastX) / (W * 0.3)) ** 2)) * H * 0.2 + Math.sin(x * 0.045) * 2;
        const ridge = (x: number) => H * 0.74 + Math.sin(x * 0.021 + 1) * 5 + Math.sin(x * 0.07) * 2;
        const baseY = Math.round(hill(mastX));

        const back = pixels(W, H, put => {
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) put(x, y, ditherPick(sky, Math.pow(y / (H * 0.82), 1.5), x, y));
        });

        const stars = Array.from({length: Math.round(W * 0.5)}, () => ({
            x: Math.floor(random() * W),
            y: Math.floor(random() * H * 0.66),
            seed: random() * 100,
            bright: random() < 0.2
        }));

        // Thin cloud, built once and slid sideways.
        const noise = wrappingNoise(W, 60, 26, random);
        const cloud = pixels(W, H, put => {
            for (let y = 0; y < 60; y++) {
                const fade = 1 - Math.abs(y - 30) / 30;
                for (let x = 0; x < W; x++) {
                    if (noise(x, y) * fade > 0.3 + bayer(x, y) * 0.4) put(x, Math.round(H * 0.3) + y, hex('#2a3f5c'), 255);
                }
            }
        });

        // Everything that stands in front of the sky: the far ridge, the hill, the mast.
        const fore = canvas(W, H);
        const g = fore.ctx;
        for (let x = 0; x < W; x++) {
            const r = Math.round(ridge(x));
            g.fillStyle = '#0b1a2a';
            g.fillRect(x, r, 1, H - r);
        }
        // A town in the valley, left of the hill.
        const town = Array.from({length: Math.round(W * 0.16)}, () => {
            const x = Math.floor(random() * W * 0.36);
            return {x, y: Math.round(ridge(x)) + 2 + Math.floor(random() * 9), seed: random() * 50, warm: random() < 0.7};
        });
        for (let x = 0; x < W; x++) {
            const h = Math.round(hill(x));
            g.fillStyle = '#04070d';
            g.fillRect(x, h, 1, H - h);
            // Grass tufts break the edge.
            if (hash(x, 3) < 0.3) g.fillRect(x, h - 1, 1, 1);
        }

        // The mast: two legs closing towards the top, braced in a zigzag.
        const half = (y: number) => 1 + (5 * (y - topY)) / (baseY - topY);
        g.fillStyle = '#1b2738';
        // Guy wires first, so the lattice sits over them.
        for (const [at, reach] of [[0.3, 0.2], [0.62, 0.3]] as const) {
            const y = topY + (baseY - topY) * at;
            for (const side of [-1, 1]) {
                const gx = mastX + side * W * reach;
                line(g, mastX, y, gx, hill(gx));
            }
        }
        g.fillStyle = '#3a4a60';
        for (let y = topY; y <= baseY; y++) {
            const w = Math.round(half(y));
            g.fillRect(mastX - w, y, 1, 1);
            g.fillRect(mastX + w, y, 1, 1);
        }
        for (let y = topY, flip = 1; y < baseY - 4; y += 6, flip = -flip) {
            line(g, mastX - flip * half(y), y, mastX + flip * half(y + 6), y + 6);
            g.fillRect(mastX - Math.round(half(y)), y, Math.round(half(y)) * 2 + 1, 1);
        }
        // The aerial itself, and two dishes part way down.
        g.fillRect(mastX, topY - 10, 1, 10);
        g.fillRect(mastX - 2, topY - 6, 5, 1);
        g.fillRect(mastX - 1, topY - 3, 3, 1);
        for (const [at, side] of [[0.42, -1], [0.55, 1]] as const) {
            const y = Math.round(topY + (baseY - topY) * at);
            const x = mastX + side * (Math.round(half(y)) + 2);
            g.fillStyle = '#56667c';
            g.fillRect(x - 1, y - 2, 3, 5);
            g.fillStyle = '#8494a8';
            g.fillRect(x + side, y - 1, 1, 3);
        }

        // The transmitter hut at its foot.
        const hut = {x: mastX + 12, y: Math.round(hill(mastX + 18)) - 9};
        g.fillStyle = '#0c1420';
        g.fillRect(hut.x, hut.y, 16, 11);
        g.fillStyle = '#16202e';
        g.fillRect(hut.x - 1, hut.y - 2, 18, 2);

        const beacons = [0, 0.33, 0.66].map(at => Math.round(topY - (at === 0 ? 10 : 0) + (baseY - topY) * at));
        const reach = Math.hypot(W, H) * 0.55;

        return (ctx, t, beat) => {
            ctx.drawImage(back.canvas, 0, 0);

            for (const s of stars) {
                const twinkle = 0.45 + 0.55 * Math.sin(t * (0.6 + (s.seed % 1.7)) + s.seed);
                if (twinkle < 0.25) continue;
                ctx.fillStyle = s.bright ? `rgba(226,236,255,${twinkle.toFixed(2)})` : `rgba(150,170,210,${(twinkle * 0.7).toFixed(2)})`;
                ctx.fillRect(s.x, s.y, 1, 1);
            }

            // A satellite, slow and steady, every so often.
            const pass = (t + 8) % 40;
            if (pass < 22) {
                ctx.fillStyle = '#c8d4f0';
                ctx.fillRect(Math.round((pass / 22) * (W + 10) - 5), Math.round(H * 0.12 + pass * 0.9), 1, 1);
            }

            // Signal: four rings leaving the top of the mast, a new one every other beat.
            for (let k = 0; k < 4; k++) {
                const f = ((beat / 8 + k / 4) % 1 + 1) % 1;
                const alpha = (1 - f) * (1 - f) * 0.75;
                ctx.fillStyle = `rgba(140,230,220,${alpha.toFixed(3)})`;
                dottedRing(ctx, mastX, topY - 10, 4 + f * reach, f < 0.35 ? 2 : 3, Math.floor(t * 6));
            }

            const off = Math.floor(t * 2.5) % W;
            ctx.globalAlpha = 0.55;
            ctx.drawImage(cloud.canvas, -off, 0);
            ctx.drawImage(cloud.canvas, W - off, 0);
            ctx.globalAlpha = 1;

            ctx.drawImage(fore.canvas, 0, 0);

            for (const l of town) {
                if (hash(l.seed, Math.floor(t / 5 + l.seed)) < 0.2) continue;
                ctx.fillStyle = l.warm ? '#e8b060' : '#9ec8e8';
                ctx.fillRect(l.x, l.y, 1, 1);
            }

            // Beacons blink one after another, the top one on the beat.
            beacons.forEach((y, k) => {
                const on = k === 0 ? pulse(beat / 2) : pulse(beat / 2 + 0.5 + k * 0.12);
                ctx.fillStyle = `rgba(255,60,50,${(0.1 + 0.25 * on).toFixed(3)})`;
                ctx.fillRect(mastX - 2, y - 2, 5, 5);
                ctx.fillStyle = `rgba(255,${Math.round(70 + 110 * on)},${Math.round(60 + 60 * on)},${(0.45 + 0.55 * on).toFixed(3)})`;
                ctx.fillRect(mastX - (k ? Math.round(half(y)) : 0), y, 1, 1);
                if (k) ctx.fillRect(mastX + Math.round(half(y)), y, 1, 1);
            });

            // Someone is in: the hut's window, and its light on the grass.
            const lamp = 0.85 + 0.15 * Math.sin(t * 9 + Math.sin(t * 2.3) * 3);
            ctx.fillStyle = `rgba(255,196,110,${lamp.toFixed(3)})`;
            ctx.fillRect(hut.x + 4, hut.y + 3, 4, 3);
            ctx.fillStyle = `rgba(255,196,110,${(lamp * 0.18).toFixed(3)})`;
            ctx.fillRect(hut.x + 1, hut.y + 11, 10, 2);
        };
    }
};
