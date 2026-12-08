/** Small drawing helpers shared by the "other" backdrops. */

/** A 1px line of square pixels, so it stays crisp when scaled up. */
export function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        ctx.fillRect(Math.round(x0 + (x1 - x0) * f), Math.round(y0 + (y1 - y0) * f), 1, 1);
    }
}

/**
 * A circle of separate pixels, every `gap`th one lit, turned by `turn` so a ring can
 * be made to crawl. `from`..`to` (radians) keeps it to an arc.
 */
export function dottedRing(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number,
                           gap = 2, turn = 0, from = 0, to = Math.PI * 2) {
    if (r < 1) return;
    const count = Math.max(8, Math.round((to - from) * r));
    for (let i = 0; i < count; i++) {
        if ((i + turn) % gap) continue;
        const a = from + ((to - from) * i) / count;
        ctx.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
    }
}
