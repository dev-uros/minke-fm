<script setup lang="ts">
import type {Achievement} from "../services/useAchievements.ts";

/**
 * One listening badge, drawn in whatever the selected theme is.
 *
 * The shape is the theme's own object - a cassette label, a brass tuning plate, a
 * record, a tuner's display, an LCD tile - and it is made of the theme's colours
 * (the `--m-*` tokens in skins.css), so it changes with the rest of the phone. With
 * no theme set, which is the desktop and the cassette skin, it is the cassette label.
 *
 * The level is five marks below the face, never colour alone: every theme has its
 * own palette, and "gold" would not read as gold in all of them.
 */
defineProps<{
  achievement: Achievement
  /** The large one, in the details window. */
  large?: boolean
}>();
</script>

<template>
  <span class="ach" :class="{ large, untouched: achievement.seconds <= 0, complete: achievement.level === achievement.levels.length }">
    <span class="ach-face"><span class="ach-mark">{{ achievement.mark }}</span></span>
    <span class="ach-pips" :aria-label="`Level ${achievement.level} of ${achievement.levels.length}`">
      <i v-for="n in achievement.levels.length" :key="n" :class="{ on: n <= achievement.level }"></i>
    </span>
  </span>
</template>

<style scoped>
.ach {
  --size: 52px;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  font-family: var(--m-font, Montserrat, sans-serif);
}

.ach.large {
  --size: 104px;
  gap: 12px;
}

/* ------------------------------------------- cassette label (the default) -- */
.ach-face {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--size);
  height: calc(var(--size) * 0.74);
  background: var(--m-btn, rgb(241, 90, 37));
  color: var(--m-btn-fg, #fff);
  border: var(--m-bw, 3px) solid var(--m-line, #000);
  border-radius: var(--m-radius-sm, 0);
  box-shadow: var(--m-shadow-sm, 3px 3px 0 #000);
  /* The two lines of a cassette's label. */
  background-image: linear-gradient(transparent 76%, rgba(0, 0, 0, 0.22) 76% 80%, transparent 80% 88%, rgba(0, 0, 0, 0.22) 88% 92%, transparent 92%);
}

.ach-mark {
  font-size: calc(var(--size) * 0.3);
  font-weight: 900;
  letter-spacing: 0.5px;
  line-height: 1;
  transform: translateY(-12%);
}

.ach-pips {
  display: flex;
  gap: calc(var(--size) * 0.06);
}

.ach-pips i {
  width: calc(var(--size) * 0.13);
  height: calc(var(--size) * 0.13);
  border: 1.5px solid var(--m-line, #000);
  background: transparent;
}

.ach-pips i.on {
  background: var(--m-spin, #1ac2ff);
}

/* Not listened to yet: there, but plainly waiting. */
.ach.untouched .ach-face {
  background-color: transparent;
  background-image: none;
  color: var(--m-ink, #000);
  border-style: dashed;
  box-shadow: none;
  opacity: 0.45;
}

.ach.untouched .ach-pips {
  opacity: 0.35;
}

.ach.complete .ach-face {
  background-color: var(--m-btn-current, #252525);
}

/* ------------------------------------------------- radio: a brass plate -- */
html[data-skin="radio"] .ach-face {
  height: var(--size);
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #f1c877, #c7731f 62%, #7a4a26);
  color: #2b1a0f;
  border: 2px solid #140b05;
  box-shadow: inset 0 0 0 3px rgba(20, 11, 5, 0.35), inset 0 0 0 5px rgba(255, 236, 190, 0.5), 0 2px 0 #140b05;
}

html[data-skin="radio"] .ach-mark {
  transform: none;
}

html[data-skin="radio"] .ach-pips i {
  border-radius: 50%;
  border-color: #140b05;
}

html[data-skin="radio"] .ach-pips i.on {
  background: #a8321e;
}

html[data-skin="radio"] .ach.untouched .ach-face {
  background: transparent;
  border: 2px dashed #140b05;
  box-shadow: none;
}

html[data-skin="radio"] .ach.complete .ach-face {
  background: radial-gradient(circle at 35% 30%, #f6a58e, #a8321e 62%, #5a1a10);
  color: #fff3dc;
}

/* --------------------------------------------------- vinyl: a record -- */
html[data-skin="vinyl"] .ach-face {
  height: var(--size);
  border-radius: 50%;
  border: 1px solid #c9a45c;
  /* The label in the middle, then the grooves. */
  background: radial-gradient(circle, #c9a45c 0 42%, #0b0b0b 43% 47%,
    #1c1c1c 48% 54%, #0b0b0b 55% 61%, #1c1c1c 62% 68%, #0b0b0b 69%);
  color: #0b1f19;
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.35);
}

html[data-skin="vinyl"] .ach-mark {
  font-size: calc(var(--size) * 0.2);
  transform: none;
}

html[data-skin="vinyl"] .ach-pips i {
  border-radius: 50%;
  border: 1px solid #0f2a22;
}

html[data-skin="vinyl"] .ach-pips i.on {
  background: #c9a45c;
}

html[data-skin="vinyl"] .ach.untouched .ach-face {
  background: transparent;
  border: 1px dashed #0f2a22;
  color: #0f2a22;
  box-shadow: none;
}

html[data-skin="vinyl"] .ach.complete .ach-face {
  background: radial-gradient(circle, #e8a87c 0 42%, #0b0b0b 43% 47%,
    #2a2114 48% 54%, #0b0b0b 55% 61%, #2a2114 62% 68%, #0b0b0b 69%);
}

/* ---------------------------------------------- hi-fi: a tuner display -- */
html[data-skin="hifi"] .ach-face {
  height: calc(var(--size) * 0.7);
  border-radius: 3px;
  border: 1px solid var(--m-accent, #5ff5d2);
  background: #04110f linear-gradient(rgba(95, 245, 210, 0.07) 50%, transparent 50%) 0 0 / 100% 4px;
  color: var(--m-accent, #5ff5d2);
  box-shadow: inset 0 0 10px rgba(95, 245, 210, 0.18);
}

html[data-skin="hifi"] .ach-mark {
  text-shadow: 0 0 6px currentColor;
  transform: none;
}

html[data-skin="hifi"] .ach-pips {
  gap: 2px;
}

/* A level meter: five segments, the last one amber. */
html[data-skin="hifi"] .ach-pips i {
  width: calc(var(--size) * 0.17);
  height: calc(var(--size) * 0.09);
  border: none;
  background: rgba(95, 245, 210, 0.16);
}

html[data-skin="hifi"] .ach-pips i.on {
  background: #5ff5d2;
  box-shadow: 0 0 5px #5ff5d2;
}

html[data-skin="hifi"] .ach-pips i.on:last-child {
  background: #ffb347;
  box-shadow: 0 0 5px #ffb347;
}

html[data-skin="hifi"] .ach.untouched .ach-face {
  background: transparent;
  border: 1px dashed rgba(95, 245, 210, 0.5);
  color: rgba(95, 245, 210, 0.7);
  box-shadow: none;
}

html[data-skin="hifi"] .ach.complete .ach-face {
  border-color: #ffb347;
  color: #ffb347;
  box-shadow: inset 0 0 10px rgba(255, 179, 71, 0.25);
}

/* ------------------------------------------------- lcd: a pixel tile -- */
html[data-skin="lcd"] .ach-face {
  height: var(--size);
  border-radius: 0;
  border: 3px solid #1e2416;
  background: #4e5a3a;
  color: #c7d3a0;
  /* A hard, stepped corner, as on a handheld's sprites. */
  box-shadow: 3px 3px 0 #1e2416;
  image-rendering: pixelated;
}

html[data-skin="lcd"] .ach-mark {
  font-size: calc(var(--size) * 0.2);
  letter-spacing: 0;
  transform: none;
}

html[data-skin="lcd"] .ach-pips i {
  border: 2px solid #1e2416;
  border-radius: 0;
}

html[data-skin="lcd"] .ach-pips i.on {
  background: #1e2416;
}

html[data-skin="lcd"] .ach.untouched .ach-face {
  background: transparent;
  border: 3px dashed #4e5a3a;
  color: #4e5a3a;
  box-shadow: none;
  opacity: 0.8;
}

html[data-skin="lcd"] .ach.complete .ach-face {
  background: #1e2416;
  color: #c7d3a0;
}
</style>
