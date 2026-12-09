<script setup lang="ts">
import {computed, onMounted, ref} from "vue";
import AchievementBadge from "./AchievementBadge.vue";
import {useEscapeToClose} from "../services/useEscapeToClose.ts";
import {
  formatLevel, formatListened, groupByFamily, type Achievement, type AchievementSet
} from "../services/useAchievements.ts";

/**
 * Listening stats: how long the radio has been on in all, and a badge for every
 * genre and every country with how far along each is. The genres come in sections,
 * one per family (Rock and everything under it), the countries as one list. Tapping
 * a badge opens what it takes: the levels, which are reached and when, and how much
 * is left to the next.
 */
const props = defineProps<{
  achievements: AchievementSet
  /** True while the list of countries is still on its way. */
  loadingCountries?: boolean
}>();

const emit = defineEmits<{
  closeModal: [],
  /** Asked for once, when the window opens: the countries to show badges for. */
  wantCountries: []
}>();

const tab = ref<'genres' | 'countries'>('genres');
const open = ref<Achievement | null>(null);

const closeModal = () => emit('closeModal');
// Escape steps back out of the details first, then out of the window.
useEscapeToClose(() => {
  if (open.value) open.value = null;
  else closeModal();
});

onMounted(() => emit('wantCountries'));

const list = computed(() => tab.value === 'genres' ? props.achievements.genres : props.achievements.countries);
/** The list as sections: the genres' families, or the countries as a single one with no heading. */
const sections = computed(() => tab.value === 'genres'
    ? groupByFamily(props.achievements.genres)
    : [{name: '', items: props.achievements.countries, started: 0}]);
const started = (items: Achievement[]) => items.filter(item => item.seconds > 0).length;
const levels = (items: Achievement[]) => items.reduce((sum, item) => sum + item.level, 0);

/** The one being looked at, as it stands now: the time keeps counting while it is open. */
const detail = computed(() => {
  const key = open.value?.key;
  if (!key) return null;
  const all = [props.achievements.total, ...props.achievements.genres, ...props.achievements.countries];
  return all.find(item => item.key === key && item.kind === open.value!.kind) ?? open.value;
});

const date = (ms: number | undefined) => ms
    ? new Date(ms).toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'})
    : '';

const percent = (value: number) => `${Math.round(value * 100)}%`;

/** What is left to a level that is not reached yet. */
const toGo = (item: Achievement, needed: number) => formatListened(Math.max(60, needed - item.seconds));

const kindLine = (item: Achievement) =>
    item.kind === 'total' ? 'Everything you have listened to'
        : item.kind === 'genre' ? 'Genre' : 'Country';
</script>

<template>
  <div class="modal-backdrop" @click="closeModal">
    <div class="card" @click.stop>
      <div class="head flex justify-between items-center">
        <span>Listening stats</span>
        <button @click="closeModal" class="btn btn-ghost btn-error btn-xs">X</button>
      </div>

      <div class="summary">
        <button class="total" @click="open = achievements.total">
          <AchievementBadge :achievement="achievements.total"/>
          <span class="total-text">
            <span class="total-time">{{ formatListened(achievements.total.seconds) }}</span>
            <span class="total-line">listened in all &middot; level {{ achievements.total.level }} of {{ achievements.total.levels.length }}</span>
            <span class="bar"><i :style="{ width: percent(achievements.total.progress) }"></i></span>
          </span>
        </button>
        <div class="source-tabs" role="tablist">
          <button role="tab" class="source-tab" :aria-selected="tab === 'genres'" @click="tab = 'genres'">
            Genres <span class="tally">{{ started(achievements.genres) }} / {{ achievements.genres.length }}</span>
          </button>
          <button role="tab" class="source-tab" :aria-selected="tab === 'countries'" @click="tab = 'countries'">
            Countries <span class="tally">{{ started(achievements.countries) }} / {{ achievements.countries.length }}</span>
          </button>
        </div>
      </div>

      <div class="content">
        <p class="note">
          {{ levels(list) }} levels reached &middot; counted while the radio is actually heard
          <span v-if="tab === 'countries' && loadingCountries"> &middot; loading countries...</span>
        </p>
        <section v-for="section in sections" :key="section.name">
          <h3 v-if="section.name" class="family-head">
            <span>{{ section.name }}</span>
            <span class="family-tally">{{ section.started }} / {{ section.items.length }}</span>
          </h3>
          <div class="grid">
            <button v-for="item in section.items" :key="item.key" class="tile" :title="item.name" @click="open = item">
              <AchievementBadge :achievement="item"/>
              <span class="tile-name">{{ item.name }}</span>
              <span class="bar"><i :style="{ width: percent(item.progress) }"></i></span>
              <span class="tile-time">{{ item.seconds > 0 ? formatListened(item.seconds) : '—' }}</span>
            </button>
          </div>
        </section>
      </div>

      <!-- The details: over the list, inside the same window. -->
      <div v-if="detail" class="detail-backdrop" @click.stop="open = null">
        <div class="detail" @click.stop>
          <div class="head flex justify-between items-center">
            <span class="detail-title">{{ detail.name }}</span>
            <button @click="open = null" class="btn btn-ghost btn-error btn-xs">X</button>
          </div>
          <div class="detail-body">
            <AchievementBadge :achievement="detail" large/>
            <p class="detail-kind">{{ kindLine(detail) }}</p>
            <p class="detail-time">{{ formatListened(detail.seconds) }}</p>
            <p v-if="detail.level === detail.levels.length" class="detail-line">Every level reached.</p>
            <p v-else class="detail-line">
              Level {{ detail.level + 1 }} at {{ formatLevel(detail.levels[detail.level]) }}:
              {{ percent(detail.progress) }} there, {{ toGo(detail, detail.levels[detail.level]) }} to go
            </p>

            <ol class="levels">
              <li v-for="(needed, index) in detail.levels" :key="needed"
                  :class="{ done: index < detail.level, next: index === detail.level }">
                <span class="level-mark">{{ index < detail.level ? '✓' : index + 1 }}</span>
                <span class="level-name">Level {{ index + 1 }} &middot; {{ formatLevel(needed) }}</span>
                <span class="level-state">
                  <template v-if="index < detail.level">{{ date(detail.reachedAt[index]) || 'reached' }}</template>
                  <template v-else-if="index === detail.level">{{ percent(detail.progress) }}</template>
                  <template v-else>{{ toGo(detail, needed) }} to go</template>
                </span>
                <span v-if="index === detail.level" class="bar wide"><i :style="{ width: percent(detail.progress) }"></i></span>
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
button {
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}

.modal-backdrop {
  position: fixed;
  inset: 0;
  background: var(--m-backdrop, rgba(0, 0, 0, 0.3));
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 9999;
}

.card {
  position: relative;
  font-family: var(--m-font, Montserrat, sans-serif);
  width: min(600px, 94vw);
  translate: -6px -6px;
  background: var(--m-card, rgb(242, 188, 0));
  border: var(--m-bw, 3px) solid var(--m-line, #000);
  box-shadow: var(--m-shadow-lg, 12px 12px 0 #000);
  overflow: hidden;
  padding: 20px;
  border-radius: var(--m-radius, 0);
  color: var(--m-ink, #000);
}

.head {
  font-size: 14px;
  font-weight: 900;
  width: 100%;
  height: 32px;
  background: var(--m-head, #ffffff);
  padding: 5px 12px;
  color: var(--m-head-fg, #000000);
  border-bottom: var(--m-bw, 3px) solid var(--m-line, #000);
}

.summary {
  width: 100%;
  background: var(--m-head, #ffffff);
  color: var(--m-head-fg, #000);
  padding: 14px 16px 12px;
  border-bottom: var(--m-bw, 3px) solid var(--m-line, #000);
}

.total {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  margin-bottom: 14px;
  padding: 0;
  background: none;
  border: none;
  color: inherit;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

/* The stamp for all listening sits on the header, not on the card: tell it what a
   finished stamp is struck in here, and what is behind it. */
.total {
  --ach-done-ctx: var(--m-hi, #a8200a);
  --ach-paper-ctx: var(--m-head, #fff);
}

html[data-skin="lcd"] .total {
  --ach-done-ctx: currentColor;
}

.total-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
}

.total-time {
  font-size: 24px;
  font-weight: 900;
  line-height: 1.1;
}

.total-line {
  font-size: 11px;
  font-weight: 700;
  opacity: 0.7;
}

/* How far to the next level. */
.bar {
  display: block;
  width: 100%;
  height: 5px;
  border: 1px solid currentColor;
  border-radius: var(--m-radius-sm, 0);
  overflow: hidden;
  opacity: 0.85;
}

.bar i {
  display: block;
  height: 100%;
  background: currentColor;
}

.bar.wide {
  grid-column: 1 / -1;
  height: 7px;
}

.source-tabs {
  display: flex;
  gap: 8px;
}

.source-tab {
  flex: 1;
  padding: 6px 10px;
  border: var(--m-bw, 3px) solid var(--m-line, #000);
  border-radius: var(--m-radius-sm, 0);
  background: transparent;
  color: var(--m-head-fg, #000);
  font-family: inherit;
  font-size: 13px;
  font-weight: 900;
  cursor: pointer;
}

.source-tab[aria-selected="true"] {
  background: var(--m-btn, rgb(241, 90, 37));
  color: var(--m-btn-fg, white);
  box-shadow: var(--m-shadow-sm, 3px 3px 0 #000);
}

.tally {
  font-size: 10px;
  font-weight: 700;
  opacity: 0.75;
  margin-left: 4px;
}

/* The pixel font is wide: the count goes under the word rather than breaking mid-way. */
html[data-skin="lcd"] .tally {
  display: block;
  margin: 3px 0 0;
}

.content {
  padding: 10px 2px 2px;
  height: min(50vh, 420px);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.note {
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 1px;
  text-transform: uppercase;
  opacity: 0.6;
  margin: 0 4px 10px;
}

/* A family of genres: its name, a rule, and how many of it have been heard. */
.family-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 6px 4px 10px;
  padding-bottom: 4px;
  border-bottom: var(--m-bw, 3px) solid var(--m-line, #000);
  font-size: 13px;
  font-weight: 900;
}

.family-tally {
  margin-left: auto;
  font-size: 10px;
  font-weight: 700;
  opacity: 0.7;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
  gap: 14px 6px;
  padding: 0 2px 14px;
}

.tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 4px 2px;
  background: none;
  border: none;
  color: inherit;
  font-family: inherit;
  cursor: pointer;
}

.tile .bar {
  width: 56px;
  height: 4px;
}

.tile-name {
  max-width: 100%;
  font-size: 11px;
  font-weight: 800;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tile-time {
  font-size: 10px;
  font-weight: 700;
  opacity: 0.65;
}

.detail-backdrop {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: var(--m-backdrop, rgba(0, 0, 0, 0.45));
}

.detail {
  width: min(380px, 100%);
  max-height: 100%;
  overflow-y: auto;
  background: var(--m-card, rgb(242, 188, 0));
  border: var(--m-bw, 3px) solid var(--m-line, #000);
  border-radius: var(--m-radius, 0);
  box-shadow: var(--m-shadow-md, 8px 8px 0 #000);
}

.detail-title {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.detail-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 18px 16px 14px;
  text-align: center;
}

.detail-kind {
  margin-top: 12px;
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 1.5px;
  text-transform: uppercase;
  opacity: 0.6;
}

.detail-time {
  font-size: 26px;
  font-weight: 900;
  line-height: 1.2;
}

.detail-line {
  font-size: 12px;
  font-weight: 700;
  opacity: 0.8;
  margin-bottom: 12px;
}

.levels {
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
  text-align: left;
}

.levels li {
  display: grid;
  grid-template-columns: 22px 1fr auto;
  align-items: center;
  gap: 4px 8px;
  padding: 7px 2px;
  border-top: 1px solid var(--m-line, #000);
  font-size: 12px;
  font-weight: 700;
  opacity: 0.55;
}

.levels li.done,
.levels li.next {
  opacity: 1;
}

.level-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: 1.5px solid currentColor;
  border-radius: var(--m-radius-sm, 0);
  font-size: 11px;
  font-weight: 900;
}

.levels li.done .level-mark {
  background: var(--m-btn, rgb(241, 90, 37));
  color: var(--m-btn-fg, #fff);
  border-color: var(--m-line, #000);
}

.level-state {
  font-size: 11px;
  font-weight: 800;
}

.card:hover {
  translate: -6px;
}
</style>
