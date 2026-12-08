<script setup lang="ts">
import {FormattedStation, Genre} from "../types";
import {computed, ref, watch} from "vue";
import {useRememberedScroll} from "../services/useRememberedScroll.ts";
import {useEscapeToClose} from "../services/useEscapeToClose.ts";
import {genreLabel} from "../services/useGenres.ts";
import {fold, searchBy} from "../services/search.ts";
import {SEARCH_MIN_LENGTH, searchStationsByName} from "../services/useStationsApi.ts";

interface Props {
  stations: FormattedStation[]
  /** The genre being browsed: what a station found in the whole directory is filed under. */
  genre?: Genre
  /** True while the genre is still being fetched, so an empty list can say so. */
  loading?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  closeModal: [],
  setStation: [station: FormattedStation],
}>()

const closeModal = () => {
  emit('closeModal');
}

useEscapeToClose(closeModal);

const setStation = (station: FormattedStation) => {
  emit('setStation', station);
}

const {container} = useRememberedScroll(() => `stations:${props.stations[0]?.type ?? ''}`);

const searchInput = ref('');
// Derived, so the list stays in sync when a dead station gets pruned while the
// modal is open.
const allStations = computed(() => searchBy(props.stations, searchInput.value, station => [station.name]));

/**
 * Only the rows on screen are rendered.
 *
 * A genre is now the entire tag rather than its most-played couple of hundred -
 * "rock" is around four and a half thousand stations - and building that many
 * buttons locks the page up for seconds every time the modal opens. Rows are a
 * fixed height and absolutely placed inside a rail of the full scroll height,
 * so the scrollbar behaves exactly as it would with all of them present.
 *
 * The fixed height is why a station name is kept to one line: names in this
 * directory run to whole sentences of tags, and letting them wrap would make
 * every row a different height and the arithmetic below impossible.
 */
const ROW_HEIGHT = 44;
const OVERSCAN = 6;

const scrollTop = ref(0);
const viewport = ref(320);

const onScroll = () => {
  const element = container.value;
  if (!element) return;
  scrollTop.value = element.scrollTop;
  viewport.value = element.clientHeight;
};

/**
 * Looking for a station by name in the whole directory, not just this genre.
 *
 * A genre's list only has the stations carrying that tag, so a station filed
 * somewhere unexpected - or nowhere - cannot be found by typing its name here. Once
 * something is typed, the list ends in a row that asks the directory for it. Only on
 * request (the row, or Enter): the directory is a volunteer service, and most
 * searches end in this genre anyway.
 */
interface Everywhere {
  status: 'loading' | 'failed' | 'done'
  stations: FormattedStation[]
}

const everywhere = ref<Everywhere | null>(null);
/** Guards against an answer for what was typed before landing on what is typed now. */
let everywhereRequest = 0;

const canSearchEverywhere = computed(() =>
    fold(searchInput.value).split(' ').some(word => word.length >= SEARCH_MIN_LENGTH));

watch(searchInput, () => {
  everywhereRequest++;
  everywhere.value = null;
});

const searchEverywhere = async () => {
  if (!canSearchEverywhere.value || everywhere.value?.status === 'loading') return;
  const request = ++everywhereRequest;
  everywhere.value = {status: 'loading', stations: []};
  try {
    const found = await searchStationsByName(searchInput.value, props.genre ?? props.stations[0]?.type ?? '');
    if (request !== everywhereRequest) return;
    // What this genre already shows above is not repeated below.
    const shown = new Set(allStations.value.map(station => station.id));
    everywhere.value = {status: 'done', stations: found.filter(station => !shown.has(station.id))};
  } catch {
    if (request === everywhereRequest) everywhere.value = {status: 'failed', stations: []};
  }
};

type Row =
    | { kind: 'station', key: string, station: FormattedStation }
    | { kind: 'action', key: string, text: string }
    | { kind: 'label', key: string, text: string };

/** The rows after this genre's own matches: the offer to look further, then what that found. */
const tail = computed<Row[]>(() => {
  if (!canSearchEverywhere.value) return [];
  const state = everywhere.value;
  if (!state) return [{kind: 'action', key: ':all', text: `Search all stations for \u201c${searchInput.value.trim()}\u201d`}];
  if (state.status === 'loading') return [{kind: 'label', key: ':all', text: 'Searching all stations...'}];
  if (state.status === 'failed') return [{kind: 'action', key: ':all', text: 'The station directory is not answering. Try again'}];
  if (!state.stations.length) return [{kind: 'label', key: ':all', text: 'Nothing more in all stations'}];
  return [
    {kind: 'label', key: ':all', text: `From all stations (${state.stations.length})`},
    ...state.stations.map((station): Row => ({kind: 'station', key: `all:${station.id}`, station}))
  ];
});

const rowCount = computed(() => allStations.value.length + tail.value.length);
const totalHeight = computed(() => rowCount.value * ROW_HEIGHT);

const window_ = computed(() => {
  const own = allStations.value;
  const first = Math.max(0, Math.floor(scrollTop.value / ROW_HEIGHT) - OVERSCAN);
  const count = Math.ceil(viewport.value / ROW_HEIGHT) + OVERSCAN * 2;
  const last = Math.min(rowCount.value, first + count);
  const rows: Array<{ row: Row, top: number }> = [];
  for (let index = first; index < last; index++) {
    const row: Row = index < own.length
        ? {kind: 'station', key: own[index].id, station: own[index]}
        : tail.value[index - own.length];
    rows.push({row, top: index * ROW_HEIGHT});
  }
  return rows;
});

// Typing a query shortens the list, and a scroll position from the longer one
// would leave the modal looking empty.
watch(() => allStations.value.length, () => {
  const element = container.value;
  if (element && element.scrollTop > 0) element.scrollTop = 0;
  scrollTop.value = 0;
});
</script>

<template>
  <div class="modal-backdrop" @click="closeModal">
    <div class="card" @click.stop>
      <div class="head flex justify-between items-center">
        <span>{{ stations[0] ? genreLabel(stations[0].type) : 'No' }} stations ({{ allStations.length }})</span>
        <button @click="closeModal" class="btn btn-ghost btn-error btn-xs">X</button>
      </div>
      <div class="search-head flex justify-between items-center">
        <!-- Not v-model: it waits for a phone keyboard to finish the word, so "Slo" filtered
             nothing until the word was done. :value + @input follows every letter. -->
        <input
            :value="searchInput"
            @input="searchInput = ($event.target as HTMLInputElement).value"
            class="fancy-input"
            name="text"
            type="text"
            placeholder="Search radio stations..."
            enterkeyhint="search"
            @keydown.enter="searchEverywhere"
            @click.stop
        />
      </div>
      <div class="content" ref="container" @scroll.passive="onScroll">
        <!-- Reached by opening the list straight after playing a favourite from
             a genre that has never been browsed: the stations are on their way. -->
        <p v-if="loading && allStations.length === 0" class="note">Loading stations...</p>
        <p v-else-if="allStations.length === 0 && !everywhere" class="note">Nothing here</p>

        <div class="rail" :style="{ height: totalHeight + 'px' }">
          <template v-for="{row, top} in window_" :key="row.key">
            <button
                v-if="row.kind === 'station'"
                class="button"
                :style="{ top: top + 'px' }"
                :title="row.station.name"
                @click="setStation(row.station)"
            >
              {{ row.station.name }}
            </button>
            <button
                v-else-if="row.kind === 'action'"
                class="button everywhere"
                :style="{ top: top + 'px' }"
                :title="row.text"
                @click="searchEverywhere"
            >
              {{ row.text }}
            </button>
            <p v-else class="divider" :style="{ top: top + 'px' }">{{ row.text }}</p>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0; /* top:0; right:0; bottom:0; left:0 */
  background: var(--m-backdrop, rgba(0, 0, 0, 0.3)); /* semi-transparent black */
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 9999; /* ensure it appears above other content */
}

.card {
  font-family: var(--m-font, Montserrat, sans-serif);
  translate: -6px -6px;
  background: var(--m-card, rgb(242, 188, 0));
  border: var(--m-bw, 3px) solid var(--m-line, #000);
  box-shadow: var(--m-shadow-lg, 12px 12px 0 #000);
  overflow: hidden;
  transition: all 0.3s ease;
  padding: 20px;
  border-radius: var(--m-radius, 0);
}

.head {
  font-family: var(--m-font, Montserrat, sans-serif);
  font-size: 14px;
  font-weight: 900;
  width: 100%;
  height: 32px;
  background: var(--m-head, #ffffff);
  padding: 5px 12px;
  color: var(--m-head-fg, #000000);
  border-bottom: var(--m-bw, 3px) solid var(--m-line, #000);
}


.search-head {
  font-family: var(--m-font, Montserrat, sans-serif);
  font-size: 14px;
  font-weight: 900;
  width: 100%;
  height: 100px;
  background: var(--m-head, #ffffff);
  padding: 25px;
  color: var(--m-head-fg, #000000);
  border-bottom: var(--m-bw, 3px) solid var(--m-line, #000);
}

.content {
  padding: 8px 12px;
  font-size: 14px;
  font-weight: 600;
  width: min(560px, 86vw);
  /* A fixed height rather than a max: the virtual window needs to know how much
     it is filling, and a box that grows with its contents cannot say. */
  height: min(52vh, 360px);
  /* A column of stations scrolls vertically; overflow-x only ever produced a
     stray horizontal scrollbar. */
  overflow-y: auto;
  overscroll-behavior: contain;
}

/* Holds the full scroll height so the scrollbar matches the whole list, while
   only the visible rows exist. */
.rail {
  position: relative;
  width: 100%;
}

.note {
  margin: 6px 2px;
  font-weight: 700;
  color: var(--m-ink, #000000);
  opacity: 0.65;
}

.button {
  position: absolute;
  left: 0;
  right: 6px;
  height: 34px;
  padding: 5px 10px;
  border: var(--m-bw, 3px) solid var(--m-line, #000);
  box-shadow: var(--m-shadow-sm, 3px 3px 0 #000);
  font-weight: 750;
  background: var(--m-btn, rgb(241, 90, 37));
  cursor: pointer;
  color: var(--m-btn-fg, white);
  /* One line, so every row is the same height. The full name is on the title
     attribute, and it is shown in full on the display once selected. */
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  /* No transition: with rows recycled as you scroll, animating their arrival
     makes the list shimmer. */
  border-radius: var(--m-radius-sm, 0);
}

.button:hover {
  background: var(--m-btn-hover, #1ac2ff);
}

.button:active {
  translate: 3px 3px;
  box-shadow: 0 0 0 #000000;
}

/* The row that looks beyond this genre: the skin's accent, as "Spin the globe" has. */
.everywhere,
.everywhere:hover {
  background: var(--m-spin, #1ac2ff);
  color: var(--m-spin-fg, #000);
}

/* A heading among the rows: the same slot as a station, without being a button. */
.divider {
  position: absolute;
  left: 0;
  right: 6px;
  height: 34px;
  margin: 0;
  padding: 12px 2px 0;
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 1.5px;
  text-transform: uppercase;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--m-ink, #000);
  opacity: 0.6;
}

.card:hover {
  translate: -6px;
}

.delete-button {
  padding: 5px 10px;
  margin-top: 10px;
  border: var(--m-bw, 3px) solid var(--m-line, #000);
  box-shadow: var(--m-shadow-sm, 3px 3px 0 #000);
  font-weight: 750;
  background: var(--m-danger, red);
  transition: all 0.3s ease;
  cursor: pointer;
  color: var(--m-btn-fg, white);
  border-radius: var(--m-radius-sm, 0);
}

.delete-button:hover {
  translate: 1.5px 1.5px;
  box-shadow: var(--m-shadow-sm, 1.5px 1.5px 0 #000);
  background: var(--m-btn-hover, #1ac2ff);
}

.delete-button:active {
  translate: 3px 3px;
  box-shadow: 0 0 0 #000000;
}

/* From Uiverse.io by 0xnihilism */
.fancy-input::placeholder {
  color: var(--m-input-ph, #888);
}

.fancy-input:hover {
  transform: translate(-4px, -4px);
  box-shadow: var(--m-shadow-lg, 12px 12px 0 #000);
}

.fancy-input:focus {
  background-color: var(--m-input-focus, #000);
  color: var(--m-input-focus-fg, #fff);
  border-color: var(--m-input-ring, #ffffff);
}

.fancy-input:focus::placeholder {
  color: var(--m-input-focus-fg, #fff);
}

@keyframes typing {
  from {
    width: 0;
  }
  to {
    width: 100%;
  }
}


.fancy-input:focus::after {
  content: "|";
  position: absolute;
  right: 10px;
  animation: blink 0.7s step-end infinite;
}

.fancy-input:valid {
  animation: typing 2s steps(30, end);
}

.fancy-input-container {
  position: relative;
  width: 100%;
}

.fancy-input {
  width: 100%;
  height: 60px;
  padding: 12px;
  font-size: 18px;
  font-family: var(--m-font-input, "Courier New", monospace);
  color: var(--m-input-fg, #000);
  background-color: var(--m-input, #fff);
  border: 4px solid var(--m-line, #000);
  border-radius: 0;
  outline: none;
  transition: all 0.3s ease;
  box-shadow: var(--m-shadow-md, 8px 8px 0 #000);
}

.fancy-input::placeholder {
  color: var(--m-input-ph, #888);
}

.fancy-input:hover {
  transform: translate(-4px, -4px);
  box-shadow: var(--m-shadow-lg, 12px 12px 0 #000);
}

.fancy-input:focus {
  background-color: var(--m-input-focus, #010101);
  color: var(--m-input-focus-fg, #fff);
  border-color: var(--m-input-ring, #d6d9dd);
}

.fancy-input:focus::placeholder {
  color: var(--m-input-focus-fg, #fff);
}

@keyframes shake {
  0% {
    transform: translateX(0);
  }
  25% {
    transform: translateX(-5px) rotate(-5deg);
  }
  50% {
    transform: translateX(5px) rotate(5deg);
  }
  75% {
    transform: translateX(-5px) rotate(-5deg);
  }
  100% {
    transform: translateX(0);
  }
}

.fancy-input:focus {
  animation: shake 0.5s ease-in-out;
}


.fancy-input:not(:placeholder-shown) {
  animation: glitch 1s linear infinite;
}

.fancy-input-container::after {
  content: "|";
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: #000;
  animation: blink 0.7s step-end infinite;
}

@keyframes blink {
  50% {
    opacity: 0;
  }
}

.fancy-input:focus + .fancy-input-container::after {
  color: #fff;
}

.fancy-input:not(:placeholder-shown) {
  font-weight: bold;
  letter-spacing: 1px;
  text-shadow: 0px 0px 0 #000;
}

</style>