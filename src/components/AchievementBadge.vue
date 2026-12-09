<script setup lang="ts">
import {computed, shallowRef} from "vue";
import type {Achievement} from "../services/useAchievements.ts";
import {stampIcon} from "../services/achievementIcons.ts";

/**
 * One listening badge: a round ink stamp, as in a passport.
 *
 * Outline only, in one ink. A genre has its family's drawing in the middle, a
 * country its flag, all listening together the letters FM, and the ring around is the level: five segments, inked as the
 * levels are reached. The large one also carries the name and the level round the
 * edge. Each is struck at its own slight angle, always the same one for a badge.
 *
 * The ink is the colour of the text around it (`currentColor`), so the stamp reads
 * on whatever the theme puts behind it, and the lettering is the theme's font
 * (`--m-font`). A finished stamp is struck in a second ink, `--ach-done`. Where a
 * stamp sits on something other than the window's card, the parent says so with
 * `--ach-done-ctx` and `--ach-paper-ctx` (see StatsModal's `.total`).
 */
const props = defineProps<{
  achievement: Achievement
  /** The large one, in the details window. */
  large?: boolean
}>();

const icon = computed(() => props.achievement.kind === 'genre' ? stampIcon(props.achievement) : '');
const flag = computed(() => props.achievement.kind === 'country' ? flags.value[props.achievement.mark] : undefined);

/** -9 to 9 degrees, from the key: the same badge is always struck the same way. */
const turn = computed(() => {
  let hash = 7;
  for (const char of props.achievement.key) hash = (hash * 31 + char.charCodeAt(0)) % 997;
  return `${(hash % 19) - 9}deg`;
});

/** The ring: five arcs with gaps, clockwise from the top. */
const SEGMENTS = Array.from({length: 5}, (_, n) => {
  const point = (degrees: number) => {
    const angle = (degrees - 90) * Math.PI / 180;
    return `${(50 + 47 * Math.cos(angle)).toFixed(2)} ${(50 + 47 * Math.sin(angle)).toFixed(2)}`;
  };
  return `M ${point(n * 72 + 5)} A 47 47 0 0 1 ${point((n + 1) * 72 - 5)}`;
});

const name = computed(() => props.achievement.name.toUpperCase());
/** The name has two thirds of the circle; a long one is set smaller to fit it. */
const nameSize = computed(() => Math.max(4.2, Math.min(7.6, (140 / name.value.length - 1) / 0.72)));
const levelLine = computed(() => props.achievement.level ? `LEVEL ${props.achievement.level}` : 'NOT YET');
</script>

<script lang="ts">
/** The flags' addresses, fetched once, the first time any badge is shown. */
const flags = shallowRef<Record<string, string>>({});
let asked = false;

function wantFlags() {
  if (asked) return;
  asked = true;
  import("../services/flagUrls.ts").then(module => flags.value = module.FLAG_URLS).catch(() => {
    // Without them a country's stamp shows its code.
  });
}

wantFlags();
</script>

<template>
  <span class="ach"
        :class="{ large, untouched: achievement.seconds <= 0, complete: achievement.level === achievement.levels.length }"
        :style="{ '--ach-turn': turn }"
        role="img" :aria-label="`Level ${achievement.level} of ${achievement.levels.length}`">
    <span class="ach-stamp">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <defs v-if="large">
          <!-- Two thirds of the circle for the name, the bottom for the level. -->
          <path id="ach-arc-name" d="M 19.69 67.5 A 35 35 0 1 1 80.31 67.5"/>
          <path id="ach-arc-level" d="M 23.97 81.02 A 40.5 40.5 0 0 0 76.03 81.02"/>
          <!-- The edge of wet ink: only on the one large stamp, a list of them would crawl. -->
          <filter id="ach-ink" x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="noise"/>
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.1"/>
          </filter>
        </defs>
        <g class="ach-art">
          <circle class="ach-rim" cx="50" cy="50" :r="large ? 42 : 40"/>
          <circle class="ach-inner" cx="50" cy="50" :r="large ? 27 : flag ? 33 : 36.5"/>
          <g v-if="icon" :transform="large ? 'translate(33.2 33.2) scale(1.4)' : 'translate(27.2 27.2) scale(1.9)'">
            <path class="ach-icon" :d="icon"/>
          </g>
          <text v-else-if="!flag" class="ach-code" x="50" y="50">{{ achievement.mark }}</text>
          <template v-if="large">
            <text class="ach-text" :style="{ '--ts': `${nameSize}px` }">
              <textPath href="#ach-arc-name" startOffset="50%">{{ name }}</textPath>
            </text>
            <text class="ach-text">
              <textPath href="#ach-arc-level" startOffset="50%">{{ levelLine }}</textPath>
            </text>
          </template>
          <path v-for="(d, n) in SEGMENTS" :key="n" class="ach-seg" :class="{ on: n < achievement.level }" :d="d"/>
        </g>
      </svg>
      <img v-if="flag" class="ach-flag" :src="flag" alt="" draggable="false"/>
    </span>
  </span>
</template>

<style scoped>
.ach {
  --size: 56px;
  display: inline-flex;
  font-family: var(--m-font, Montserrat, sans-serif);
}

.ach.large {
  --size: 136px;
}

.ach-stamp {
  position: relative;
  display: block;
  width: var(--size);
  height: var(--size);
  color: var(--ach-ink, currentColor);
  rotate: var(--ach-turn, 0deg);
}

.ach.complete .ach-stamp {
  color: var(--ach-done-ctx, var(--ach-done, #a8200a));
}

svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.ach.large .ach-art {
  filter: url(#ach-ink);
}

.ach-rim,
.ach-inner {
  fill: none;
  stroke: currentColor;
}

.ach-rim {
  stroke-width: var(--ach-rim, 3);
}

.ach-inner {
  stroke-width: var(--ach-line, 1.4);
}

.ach-icon {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.ach-seg {
  fill: none;
  stroke: currentColor;
  stroke-width: 4;
  opacity: 0.2;
}

.ach-seg.on {
  opacity: 1;
}

.ach-text,
.ach-code {
  fill: currentColor;
  font-family: inherit;
  font-weight: var(--ach-weight, 800);
  text-anchor: middle;
}

.ach-text {
  font-size: calc(var(--ts, 7.4px) * var(--ach-tscale, 1));
  letter-spacing: var(--ach-spacing, 1px);
}

/* FM for all listening, and a country with no flag to show: its code. */
.ach-code {
  font-size: 22px;
  dominant-baseline: central;
}

/* The flag is an image over the middle, not part of the drawing: WebKit does not
   apply CSS filters to the insides of an SVG, and the LCD needs one. */
.ach-flag {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 64%;
  height: 64%;
  translate: -50% -50%;
  border-radius: 50%;
  object-fit: cover;
  filter: var(--ach-flag-filter, none);
  opacity: 0.94;
  pointer-events: none;
}

.ach.large .ach-flag {
  width: 52%;
  height: 52%;
}

/* Not listened to yet: the place where the stamp will go. */
.ach.untouched .ach-stamp {
  opacity: 0.5;
}

.ach.untouched .ach-rim,
.ach.untouched .ach-inner {
  stroke-width: 1.2;
  stroke-dasharray: 3 3;
}

.ach.untouched .ach-seg {
  opacity: 0;
}

.ach.untouched .ach-flag {
  opacity: 0.45;
  filter: grayscale(1) var(--ach-flag-filter, );
}

/* ------------------------------------------------------------ the themes -- */
html[data-skin="radio"] .ach {
  --ach-done: #a8321e;
  --ach-rim: 2.2;
  --ach-line: 1;
  --ach-weight: 700;
  --ach-tscale: 1.06;
}

html[data-skin="vinyl"] .ach {
  --ach-done: #8b3a1a;
  --ach-rim: 1.6;
  --ach-line: 0.8;
  --ach-spacing: 0.8px;
}

html[data-skin="hifi"] .ach {
  --ach-ink: #5ff5d2;
  --ach-done: #ffb347;
  --ach-rim: 1.6;
  --ach-line: 0.8;
  --ach-weight: 400;
  --ach-tscale: 1.32;
  --ach-spacing: 1.4px;
}

/* The LCD has one ink and hard pixels: no angle, no soft edge, flags in its greens,
   and a finished stamp is filled in instead of changing colour. */
html[data-skin="lcd"] .ach {
  --ach-done: currentColor;
  --ach-line: 1.5;
  --ach-weight: 400;
  --ach-tscale: 0.8;
  --ach-spacing: 0.4px;
  --ach-flag-filter: grayscale(1) contrast(1.25) sepia(0.6) hue-rotate(40deg) saturate(0.8) brightness(0.9);
}

html[data-skin="lcd"] .ach-stamp {
  rotate: none;
}

html[data-skin="lcd"] .ach.complete .ach-stamp {
  color: var(--ach-ink, currentColor);
}

html[data-skin="lcd"] svg {
  shape-rendering: crispEdges;
}

html[data-skin="lcd"] .ach.large .ach-art {
  filter: none;
}

html[data-skin="lcd"] .ach-seg {
  opacity: 0.3;
}

html[data-skin="lcd"] .ach-seg.on {
  opacity: 1;
}

html[data-skin="lcd"] .ach.untouched .ach-seg {
  opacity: 0;
}

html[data-skin="lcd"] .ach.complete .ach-rim {
  fill: currentColor;
}

html[data-skin="lcd"] .ach.complete .ach-inner,
html[data-skin="lcd"] .ach.complete .ach-icon {
  stroke: var(--ach-paper-ctx, var(--m-card, #c7d3a0));
}

html[data-skin="lcd"] .ach.complete .ach-text,
html[data-skin="lcd"] .ach.complete .ach-code {
  fill: var(--ach-paper-ctx, var(--m-card, #c7d3a0));
}
</style>
