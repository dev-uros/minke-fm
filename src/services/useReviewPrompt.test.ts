import {describe, expect, it} from "vitest";
import {createReviewPrompt, localDay, type ReviewRules, type ReviewState} from "./useReviewPrompt.ts";

const RULES: ReviewRules = {seconds: 3 * 3600, days: 3, steadyMs: 30_000};
const HOUR = 3600;
const DAY_MS = 24 * 3600 * 1000;
/** Noon, so adding whole days never lands on a different local date than meant. */
const START = new Date(2026, 11, 8, 12, 0, 0).getTime();

const setup = (initial: Partial<ReviewState> = {}, version = '1.1.0') => {
    let saved: ReviewState = {days: [], total: 0, askedVersion: '', askedAt: 0, ...initial};
    const world = {time: START, calm: true, answer: true, requests: 0};
    const make = (asVersion = version) => createReviewPrompt({
        version: asVersion,
        rules: RULES,
        now: () => world.time,
        calm: () => world.calm,
        request: async () => {
            world.requests += 1;
            return world.answer;
        },
        store: {
            read: () => ({...saved, days: [...saved.days]}),
            write: state => { saved = {...state, days: [...state.days]}; }
        }
    });
    const prompt = make();
    /** Looks every ten seconds for this long, as the running app does. */
    const lookFor = async (prompt: ReturnType<typeof make>, ms: number) => {
        let asked = false;
        for (let passed = 0; passed <= ms; passed += 10_000) {
            asked = await prompt.look() || asked;
            world.time += 10_000;
        }
        return asked;
    };
    return {world, prompt, make, lookFor, saved: () => saved};
};

/** Three hours spread over three days. */
const listenEnough = (prompt: ReturnType<typeof createReviewPrompt>, world: {time: number}) => {
    prompt.noteTotal(HOUR);
    world.time += DAY_MS;
    prompt.noteTotal(2 * HOUR);
    world.time += DAY_MS;
    prompt.noteTotal(3 * HOUR);
};

describe('when the rating question is due', () => {
    it('needs three hours and three different days', () => {
        const {world, prompt} = setup();
        prompt.noteTotal(HOUR);
        expect(prompt.due()).toBe(false);
        world.time += DAY_MS;
        prompt.noteTotal(2 * HOUR);
        expect(prompt.due()).toBe(false);
        world.time += DAY_MS;
        prompt.noteTotal(3 * HOUR - 1);
        // Three days, a second short.
        expect(prompt.due()).toBe(false);
        prompt.noteTotal(3 * HOUR);
        expect(prompt.due()).toBe(true);
    });

    it('is not due after ten hours in one day', () => {
        const {prompt} = setup();
        for (let hour = 1; hour <= 10; hour++) prompt.noteTotal(hour * HOUR);
        expect(prompt.state().days).toEqual([localDay(START)]);
        expect(prompt.due()).toBe(false);
    });

    it('counts a day only when the listening grew on it', () => {
        const {world, prompt} = setup();
        prompt.noteTotal(4 * HOUR);
        // Opened on two more days, nothing listened to.
        world.time += DAY_MS;
        prompt.noteTotal(4 * HOUR);
        world.time += DAY_MS;
        prompt.noteTotal(4 * HOUR);
        expect(prompt.state().days).toHaveLength(1);
        expect(prompt.due()).toBe(false);
    });

    it('counts the first look of someone who listened before this existed as one day', () => {
        const {world, prompt} = setup();
        prompt.noteTotal(40 * HOUR);
        expect(prompt.state().days).toHaveLength(1);
        expect(prompt.due()).toBe(false);
        world.time += DAY_MS;
        prompt.noteTotal(40 * HOUR + 60);
        world.time += DAY_MS;
        prompt.noteTotal(40 * HOUR + 120);
        expect(prompt.due()).toBe(true);
    });

    it('follows a total that went down', () => {
        const {prompt} = setup({total: 5 * HOUR, days: ['2026-12-01', '2026-12-02', '2026-12-03']});
        expect(prompt.due()).toBe(true);
        prompt.noteTotal(60);
        expect(prompt.due()).toBe(false);
    });

    it('is never due when the version is not known', () => {
        const {world, prompt} = setup({}, '');
        listenEnough(prompt, world);
        expect(prompt.due()).toBe(false);
    });
});

describe('the moment it is asked', () => {
    it('waits for half a minute of quiet', async () => {
        const {world, prompt} = setup();
        listenEnough(prompt, world);
        expect(await prompt.look()).toBe(false);
        world.time += 10_000;
        expect(await prompt.look()).toBe(false);
        world.time += 10_000;
        expect(await prompt.look()).toBe(false);
        expect(world.requests).toBe(0);
        world.time += 10_000;
        expect(await prompt.look()).toBe(true);
        expect(world.requests).toBe(1);
    });

    it('starts the wait over when the quiet is broken', async () => {
        const {world, prompt, lookFor} = setup();
        listenEnough(prompt, world);
        await lookFor(prompt, 20_000);
        // A station change, a window opened, the app put away.
        world.calm = false;
        await prompt.look();
        world.time += 10_000;
        world.calm = true;
        expect(await lookFor(prompt, 20_000)).toBe(false);
        expect(world.requests).toBe(0);
        expect(await prompt.look()).toBe(true);
    });

    it('does not take a sleeping page for quiet', async () => {
        const {world, prompt} = setup();
        listenEnough(prompt, world);
        await prompt.look();
        // Locked for an hour: the timers stopped, and the first look back is not
        // half a minute of anything.
        world.time += 3600_000;
        expect(await prompt.look()).toBe(false);
        expect(world.requests).toBe(0);
    });

    it('never asks while it is not quiet', async () => {
        const {world, prompt, lookFor} = setup();
        listenEnough(prompt, world);
        world.calm = false;
        expect(await lookFor(prompt, 600_000)).toBe(false);
        expect(world.requests).toBe(0);
    });

    it('never asks before it is due, however quiet', async () => {
        const {world, prompt, lookFor} = setup();
        prompt.noteTotal(2 * HOUR);
        expect(await lookFor(prompt, 600_000)).toBe(false);
        expect(world.requests).toBe(0);
    });
});

describe('once per version', () => {
    it('asks once, and not again in the same version', async () => {
        const {world, prompt, make, lookFor, saved} = setup();
        listenEnough(prompt, world);
        expect(await lookFor(prompt, 60_000)).toBe(true);
        expect(await lookFor(prompt, 600_000)).toBe(false);
        expect(world.requests).toBe(1);
        expect(saved().askedVersion).toBe('1.1.0');

        // The app started again, the same version.
        const again = make();
        expect(again.due()).toBe(false);
        expect(await lookFor(again, 600_000)).toBe(false);
        expect(world.requests).toBe(1);
    });

    it('asks again in the next version', async () => {
        const {world, prompt, make, lookFor} = setup();
        listenEnough(prompt, world);
        await lookFor(prompt, 60_000);
        const updated = make('1.2.0');
        expect(updated.due()).toBe(true);
        expect(await lookFor(updated, 60_000)).toBe(true);
        expect(world.requests).toBe(2);
    });

    it('tries once per run where the system does not take the request', async () => {
        const {world, prompt, make, lookFor, saved} = setup();
        world.answer = false;
        listenEnough(prompt, world);
        expect(await lookFor(prompt, 600_000)).toBe(false);
        expect(world.requests).toBe(1);
        expect(saved().askedVersion).toBe('');

        // Next run, the store answers.
        world.answer = true;
        expect(await lookFor(make(), 60_000)).toBe(true);
        expect(world.requests).toBe(2);
    });
});
