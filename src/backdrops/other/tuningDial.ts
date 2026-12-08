import {Backdrop, bayer, ditherPick, hash, hex, pixels, pulse, rng, wrappingNoise} from '../pixel';
import {line} from './draw';

/**
 * The front of an old valve receiver, close up, with someone turning the knob.
 * The needle glides along the lit scale and stops wherever there is a station:
 * between stations the magic eye gapes and the meter twitches at static, on one it
 * closes and the meter swings with the music.
 */
export const TUNING_DIAL: Backdrop = {
    id: 'other-tuning-dial',
    name: 'Across the dial',
    bpm: 96,
    create(W, H) {
        const random = rng(531);
        const wood = ['#1c0d06', '#2c160a', '#40220f', '#573216', '#6e4520'].map(hex);
        const cloth = ['#3a2c1a', '#54401f', '#6e5a2c', '#8a743a'].map(hex);
        const grain = wrappingNoise(W, H, 18, random);

        const grille = {x: Math.round(W * 0.06), y: 24, w: Math.round(W * 0.36), h: H - 48};
        const dial = {x: Math.round(W * 0.48), y: 30, w: Math.round(W * 0.46), h: 56};
        const cone = {x: grille.x + grille.w / 2, y: grille.y + grille.h / 2};
        const eye = {x: dial.x + 14, y: dial.y + dial.h + 32, r: 9};
        const meter = {x: dial.x + 34, y: dial.y + dial.h + 16, w: 46, h: 32};
        const tune = {x: dial.x + dial.w - 20, y: dial.y + dial.h + 34, r: 13};
        const volume = {x: tune.x - 36, y: tune.y + 3, r: 9};

        const cabinet = pixels(W, H, put => {
            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    // Long horizontal grain, darker towards the edges of the case.
                    const v = grain(x * 0.35, y * 3) * 0.55 + 0.3 - Math.abs(y - H / 2) / H * 0.35;
                    put(x, y, ditherPick(wood, v, x, y));
                }
            }
            // Speaker cloth: a weave, lighter where the lamp reaches it.
            for (let y = grille.y; y < grille.y + grille.h; y++) {
                for (let x = grille.x; x < grille.x + grille.w; x++) {
                    const corner = Math.min(x - grille.x, grille.x + grille.w - 1 - x) + Math.min(y - grille.y, grille.y + grille.h - 1 - y);
                    if (corner < 4) continue;
                    const weave = ((x + y) % 4 === 0 || (x - y + 400) % 4 === 0) ? -0.28 : 0;
                    const lit = 0.75 - Math.hypot(x - cone.x, y - cone.y) / (grille.w * 0.9);
                    put(x, y, ditherPick(cloth, lit + weave, x, y));
                }
            }
        });
        const c = cabinet.ctx;
        // Slats across the cloth, and a brass rim round it and round the dial.
        c.fillStyle = '#20100a';
        for (let y = grille.y + 12; y < grille.y + grille.h - 6; y += 16) c.fillRect(grille.x + 3, y, grille.w - 6, 2);
        const rim = (x: number, y: number, w: number, h: number) => {
            c.fillStyle = '#8a6a2a';
            c.fillRect(x - 2, y - 2, w + 4, 1);
            c.fillRect(x - 2, y - 2, 1, h + 4);
            c.fillStyle = '#d8b45a';
            c.fillRect(x - 1, y - 1, w + 2, 1);
            c.fillRect(x - 1, y - 1, 1, h + 2);
            c.fillStyle = '#3a2408';
            c.fillRect(x - 2, y + h + 1, w + 4, 1);
            c.fillRect(x + w + 1, y - 2, 1, h + 4);
        };
        rim(grille.x + 2, grille.y + 2, grille.w - 4, grille.h - 4);
        rim(dial.x, dial.y, dial.w, dial.h);
        rim(meter.x, meter.y, meter.w, meter.h);

        // Where the stations are along the scale, 0..1. The needle visits them.
        const stops = Array.from({length: 9}, (_, k) => (k + 0.2 + random() * 0.6) / 9);
        const route = [3, 6, 1, 7, 4, 8, 0, 5, 2];

        // The scale: glass lit from behind, three bands of ticks, a plate per station.
        const glass = ['#2a1404', '#5a2c06', '#96560c', '#d08c1c', '#f4c04a', '#ffe690'].map(hex);
        const scale = pixels(dial.w, dial.h, put => {
            for (let y = 0; y < dial.h; y++) {
                for (let x = 0; x < dial.w; x++) {
                    const glow = 1 - Math.hypot((x - dial.w / 2) / (dial.w * 0.62), (y - dial.h / 2) / (dial.h * 0.8));
                    put(x, y, ditherPick(glass, glow * 0.95, x, y));
                }
            }
        });
        const s = scale.ctx;
        s.fillStyle = '#1e0e02';
        [12, 28, 44].forEach((y, band) => {
            s.fillRect(6, y, dial.w - 12, 1);
            const step = [4, 6, 5][band];
            for (let x = 6, n = 0; x < dial.w - 6; x += step, n++) s.fillRect(x, y - (n % 5 ? 2 : 5), 1, n % 5 ? 2 : 5);
        });
        // Station plates: little blocks of "lettering" under the bands.
        stops.forEach((at, k) => {
            const x = Math.round(8 + at * (dial.w - 22));
            const y = [16, 32, 48][k % 3];
            s.fillStyle = '#3a1c04';
            for (let i = 0; i < 4 + (k % 3); i++) if (hash(k, i) > 0.2) s.fillRect(x - 5 + i * 2, y, 1, 3);
        });

        const knob = (x: number, y: number, r: number) => {
            for (let dy = -r; dy <= r; dy++) {
                for (let dx = -r; dx <= r; dx++) {
                    const d = Math.hypot(dx, dy);
                    if (d > r + 0.3) continue;
                    c.fillStyle = d > r - 1.5 ? '#0e0a08' : d > r - 3.5 ? '#3c342c' : (dx + dy < 0 ? '#6a5e50' : '#4c4238');
                    c.fillRect(Math.round(x + dx), Math.round(y + dy), 1, 1);
                }
            }
        };
        knob(tune.x, tune.y, tune.r);
        knob(volume.x, volume.y, volume.r);
        c.fillStyle = '#e8dcc0';
        c.fillRect(Math.round(volume.x - 3), Math.round(volume.y - 5), 1, 2);

        // The meter's face.
        c.fillStyle = '#efe2bc';
        c.fillRect(meter.x, meter.y, meter.w, meter.h);
        c.fillStyle = '#2a1c0c';
        for (let k = 0; k <= 10; k++) {
            const a = Math.PI * (1.2 + 0.6 * (k / 10));
            const mx = meter.x + meter.w / 2 + Math.cos(a) * 24, my = meter.y + meter.h + 4 + Math.sin(a) * 24;
            c.fillStyle = k > 7 ? '#c0281c' : '#2a1c0c';
            c.fillRect(Math.round(mx), Math.round(my), 1, k % 5 ? 1 : 2);
        }

        const LEG = 7;
        const smooth = (v: number) => v * v * (3 - 2 * v);

        return (ctx, t, beat) => {
            // Where the needle is: 2.4s of turning the knob, then listening.
            const leg = Math.floor(t / LEG);
            const within = (t % LEG) / 2.4;
            const from = stops[route[leg % route.length]];
            const to = stops[route[(leg + 1) % route.length]];
            const tuned = within >= 1;
            const at = tuned ? to : from + (to - from) * smooth(within);
            // How far off a station it is: 0 on one, 1 half way between two.
            const drift = tuned ? 0 : Math.sin(within * Math.PI);
            const level = tuned ? 0.35 + 0.5 * pulse(beat) : 0.08 + 0.2 * hash(Math.floor(t * 18), 3);

            ctx.drawImage(cabinet.canvas, 0, 0);

            // The speaker moves with the music: a soft dark ring breathing on the cloth.
            const push = tuned ? pulse(beat) : hash(Math.floor(t * 14), 9) * 0.3;
            for (let k = 0; k < 3; k++) {
                const r = 18 + k * 9 + push * 2;
                ctx.fillStyle = `rgba(20,10,4,${(0.22 - k * 0.05).toFixed(2)})`;
                for (let a = 0; a < 64; a++) {
                    const px = Math.round(cone.x + Math.cos(a * 0.0982) * r), py = Math.round(cone.y + Math.sin(a * 0.0982) * r * 0.9);
                    if (bayer(px, py) < 0.7) ctx.fillRect(px, py, 1, 1);
                }
            }

            // The scale, its lamp unsteady the way a valve set's is.
            ctx.drawImage(scale.canvas, dial.x, dial.y);
            const lamp = 0.05 + 0.04 * Math.sin(t * 7.3) + 0.05 * level;
            ctx.fillStyle = `rgba(255,214,120,${lamp.toFixed(3)})`;
            ctx.fillRect(dial.x, dial.y, dial.w, dial.h);
            // Static across the glass while between stations.
            if (drift > 0.05) {
                ctx.fillStyle = `rgba(255,240,200,${(drift * 0.5).toFixed(2)})`;
                for (let k = 0; k < 26; k++) {
                    ctx.fillRect(dial.x + Math.floor(hash(k, Math.floor(t * 20)) * dial.w),
                        dial.y + Math.floor(hash(k + 40, Math.floor(t * 20)) * dial.h), 1, 1);
                }
            }
            const nx = Math.round(dial.x + 8 + at * (dial.w - 22));
            ctx.fillStyle = 'rgba(60,10,6,0.45)';
            ctx.fillRect(nx + 1, dial.y + 2, 1, dial.h - 4);
            ctx.fillStyle = '#e02818';
            ctx.fillRect(nx, dial.y + 2, 1, dial.h - 4);

            // The magic eye: a green disc with a dark wedge that closes on a station.
            const gap = 0.12 + drift * 0.95 + (tuned ? 0.05 * (1 - pulse(beat)) : 0.1 * hash(Math.floor(t * 12), 5));
            for (let dy = -eye.r; dy <= eye.r; dy++) {
                for (let dx = -eye.r; dx <= eye.r; dx++) {
                    const d = Math.hypot(dx, dy);
                    if (d > eye.r + 0.3) continue;
                    const angle = Math.abs(Math.atan2(dx, dy));
                    ctx.fillStyle = d > eye.r - 1.2 ? '#0a0806' : d < 2 ? '#06140a'
                        : angle < gap ? '#0c2c14' : (d > eye.r - 3 ? '#3ad070' : '#8cffb0');
                    ctx.fillRect(Math.round(eye.x + dx), Math.round(eye.y + dy), 1, 1);
                }
            }

            // The meter's needle.
            const a = Math.PI * (1.2 + 0.6 * Math.min(1, level));
            const px = meter.x + meter.w / 2, py = meter.y + meter.h + 4;
            ctx.fillStyle = '#18100a';
            line(ctx, px + Math.cos(a) * 8, py + Math.sin(a) * 8, px + Math.cos(a) * 27, py + Math.sin(a) * 27);

            // The tuning knob turns with the needle; its mark goes round.
            const ka = at * Math.PI * 5;
            ctx.fillStyle = '#f0e4c8';
            ctx.fillRect(Math.round(tune.x + Math.cos(ka) * (tune.r - 5)), Math.round(tune.y + Math.sin(ka) * (tune.r - 5)), 2, 2);
        };
    }
};
