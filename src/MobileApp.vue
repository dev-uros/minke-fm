<script setup lang="ts">
import {computed, nextTick, onMounted, onUnmounted, ref, watch} from "vue";
import Cassete from "./components/Cassete.vue";
import GenreSwitcher from "./components/GenreSwitcher.vue";
import ThemePicker from "./components/ThemePicker.vue";
import RadioPlayer from "./components/players/RadioPlayer.vue";
import VinylPlayer from "./components/players/VinylPlayer.vue";
import HifiPlayer from "./components/players/HifiPlayer.vue";
import LcdPlayer from "./components/players/LcdPlayer.vue";
import {useSkin} from "./services/useSkin.ts";
import "./skins.css";
import StreamLoading from "./components/StreamLoading.vue";
import ToastMessage from "./components/ToastMessage.vue";
import FavoritesListModal from "./components/FavoritesListModal.vue";
import PhoneGuide from "./components/PhoneGuide.vue";
import StationListModal from "./components/StationListModal.vue";
import NowPlayingModal from "./components/NowPlayingModal.vue";
import ExitConfirmModal from "./components/ExitConfirmModal.vue";
import StatsModal from "./components/StatsModal.vue";
import {useStats} from "./services/useAchievements.ts";
import {useReviewPrompt} from "./services/useReviewPrompt.ts";
import {useSharedStation} from "./services/useSharedStation.ts";
import {useStream} from "./services/useStream.ts";
import {useFavorites} from "./services/useFavorites.ts";
import {announceReady, exitApp, useAndroidBack, useCssSafeAreas} from "./services/useAndroidShell.ts";
import {FormattedStation, Genre} from "./types";

/**
 * The phone layout.
 *
 * A separate root rather than responsive rules on `App.vue`: the desktop screen
 * is a wide backdrop with a cassette in the corner and interactions built on a
 * scroll wheel and keyboard, none of which exist here. Sharing one component
 * would have meant every desktop change risking the phone and the reverse.
 *
 * Everything below the view is shared - `useStream` picks the Kotlin player on
 * this platform, and the modals are the very same components.
 */

const {
  nowPlaying,
  lyrics,
  currentlyPlaying,
  currentGenre,
  currentGenreLabel,
  genreLoading,
  genreEmpty,
  genreUnreachable,
  genreFallback,
  stationsCount,
  streamLoading,
  reconnecting,
  isPlaying,
  shuffle,
  stationListByGenre,
  ensureCurrentStations,
  getStations,
  resetAll,
  toggleStream,
  playNextStation,
  changeGenre,
  retryGenre,
  toggleShuffle,
  playPreviousStation,
  streamStation,
  sleepTimeLeft,
  cycleSleepTimer,
  wakeSleepTimer,
  listeningLedger,
  unload,
  online
} = useStream(true);

const {favorites, isFavorite, toggle: toggleFavorite, remove: removeFavorite} = useFavorites();

/**
 * The skin picks the player. The cassette is the desktop's own component and
 * keeps its zoom-to-fit and its built-in genre picker; the others are
 * phone-only, size themselves in CSS, and ask the root for the genre picker.
 */
const {skin} = useSkin();
const SKINNED_PLAYERS = {
  radio: RadioPlayer,
  vinyl: VinylPlayer,
  hifi: HifiPlayer,
  lcd: LcdPlayer,
} as const;
const skinnedPlayer = computed(() => skin.value === 'cassette' ? null : SKINNED_PLAYERS[skin.value]);
const stationKey = computed(() => currentlyPlaying.value?.id ?? currentlyPlaying.value?.name ?? '');
const themeModal = ref(false);
const genreModal = ref(false);
const pickGenre = (genre: Genre) => {
  genreModal.value = false;
  setGenre(genre);
};

/**
 * The deck fills the screen width, because it is how you get around the app.
 *
 * This cannot be done in CSS: `zoom` needs a plain number and `calc(100vw/300)`
 * yields a length, so such a rule is invalid and silently ignored. Nor can the
 * shell's 300x200 be assumed - it has no width of its own, and its buttons and
 * screws sit outside the shell, so the real box is larger. It gets measured
 * unzoomed instead, and capped by height so the cassette cannot grow past its
 * share of the screen and slide under the navigation bar.
 */
const MAX_DECK_SHARE = 0.44;

const deck = ref<HTMLElement | null>(null);
const deckZoom = ref(1);

const measureDeck = async () => {
  // Back to 1:1 first: a box already under zoom would measure its scaled self
  // and the ratio would drift a little further on every resize.
  deckZoom.value = 1;
  await nextTick();

  const shell = deck.value?.firstElementChild;
  if (!shell) return;

  const {width, height} = shell.getBoundingClientRect();
  if (!width || !height) return;

  deckZoom.value = Math.min(
      window.innerWidth / width,
      (window.innerHeight * MAX_DECK_SHARE) / height
  );
};

onMounted(() => {
  void measureDeck();
  window.addEventListener('resize', measureDeck);
});
// Back on the cassette, the shell has to be measured again: it was not there.
watch(skin, () => void measureDeck(), {flush: 'post'});
onUnmounted(() => window.removeEventListener('resize', measureDeck));

const stationsLoadingError = ref(false);
onMounted(async () => {
  try {
    await getStations();
  } catch {
    stationsLoadingError.value = true;
  }
  // Only now: a station someone sent is played over the one the app starts on.
  void startSharedStations();
});

const status = computed(() => {
  if (!online.value) return 'Offline';
  if (reconnecting.value) return 'Reconnecting...';
  if (streamLoading.value) return 'Connecting...';
  return isPlaying.value ? 'On air' : 'Paused';
});

const toastMessage = ref('');
const toastTitle = ref('');

/** Listening stats and badges; a level reached while the app is open says so. */
const {achievements, statsModal, loadingCountries, wantCountries} = useStats(listeningLedger, reached => {
  toastTitle.value = 'New level';
  toastMessage.value = `${reached.name}: level ${reached.level} of ${reached.levels.length}`;
});
const closeToast = () => {
  toastMessage.value = '';
  toastTitle.value = '';
};

/** Sending the station that is playing to someone, and playing one that was sent. */
const {share: shareStation, start: startSharedStations} = useSharedStation(true, {
  genre: () => currentGenre.value,
  play: station => streamStation(station),
  say: (title, message) => {
    toastTitle.value = title;
    toastMessage.value = message;
  }
});

/** The store's rating window, for someone who has listened enough to have a view. */
useReviewPrompt(true, listeningLedger, () => isPlaying.value);

const saveCurrent = () => {
  const station = currentlyPlaying.value;
  const result = toggleFavorite(station);
  if (!result || !station) return;
  toastTitle.value = result === 'added' ? 'Saved' : 'Removed';
  toastMessage.value = `${station.name} ${result === 'added' ? 'added to' : 'removed from'} favourites`;
};

const favoritesModal = ref(false);
const stationListModal = ref(false);
const nowPlayingModal = ref(false);
const helpModal = ref(false);

const exitConfirm = ref(false);

/**
 * Back: close what is open, then warn, then ask. The dialog registers in the
 * same dismiss stack, so a further press retracts the question.
 */
useAndroidBack(
    () => {
      toastTitle.value = 'Leaving?';
      toastMessage.value = 'Press back again to close minke fm';
    },
    () => (exitConfirm.value = true)
);

/**
 * Tells the shell the layout exists, which both dismisses the splash and makes
 * it re-send the window insets - those applied before the page loaded were
 * evaluated into nothing.
 */
onMounted(useCssSafeAreas);
onMounted(announceReady);

/** Playing a favourite switches genre without pulling its stations. */
const openStationList = () => {
  void ensureCurrentStations();
  stationListModal.value = true;
};

const playStation = (station: FormattedStation) => {
  favoritesModal.value = false;
  stationListModal.value = false;
  streamStation(station);
};

const dropFavorite = (station: FormattedStation) => {
  removeFavorite(station);
  toastTitle.value = 'Removed';
  toastMessage.value = `${station.name} removed from favourites`;
};

/**
 * Closing means closing. The playback service is a foreground service and
 * outlives the activity by design - that is what keeps the radio going when the
 * app is backgrounded - so an explicit exit has to tear it down, or the station
 * plays on with no UI left to reach it.
 */
const confirmExit = () => {
  unload();
  exitApp();
};

/**
 * One button, the phone's version of the desktop's T key: each tap moves to the
 * next length, and past the longest it turns off. The service does the actual
 * counting, so it keeps going with the screen locked.
 */
const tapSleepTimer = () => {
  const minutes = cycleSleepTimer();
  toastTitle.value = minutes ? 'Sleep timer' : 'Sleep timer off';
  toastMessage.value = minutes
      ? `Fades out and pauses in ${minutes} minutes`
      : 'The radio keeps playing';
};

/**
 * A touch anywhere during the fade means the listener is awake. Capture phase,
 * so it runs ahead of whatever was tapped. The sleep button is left out: tapping
 * it during the fade is how the timer gets extended.
 */
const onTouch = (event: Event) => {
  if (event.target instanceof Element && event.target.closest('.sleep-timer')) return;
  if (!wakeSleepTimer()) return;
  toastTitle.value = 'Sleep timer off';
  toastMessage.value = 'Welcome back - the radio keeps playing';
};
onMounted(() => window.addEventListener('pointerdown', onTouch, {capture: true}));
onUnmounted(() => window.removeEventListener('pointerdown', onTouch, {capture: true}));

const setGenre = (genre: Genre) => void changeGenre(genre);
const reset = () => void resetAll();
</script>

<template>
  <div class="screen">
    <!-- The display: everything about what is playing, framed like a panel on
         a stereo rather than floating on the background. -->
    <div class="display">
      <!-- In the corner, so it costs the layout nothing; it only grows to show
           the time while a timer is running. -->
      <button class="theme-button" aria-label="Theme" @click="themeModal = true">&#9680;</button>
      <!-- The cassette has its own "?" on the deck; the other decks have none, so the
           guide sits here, beside the skins. -->
      <button v-if="skinnedPlayer" class="help-button" aria-label="How it works" @click="helpModal = true">?</button>
      <!-- Listening stats and badges. One place over when the guide's "?" is there. -->
      <button class="stats-button" :class="{ shifted: skinnedPlayer }" aria-label="Listening stats" @click="statsModal = true">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="6"/><path d="M8.5 14 7 22l5-2.6L17 22l-1.5-8"/></svg>
      </button>
      <button class="sleep-timer" :class="{ on: sleepTimeLeft }" @click="tapSleepTimer">
        &#9790;<span v-if="sleepTimeLeft"> {{ sleepTimeLeft }}</span>
      </button>
      <div class="info">
      <p class="on-air">{{ status }}</p>

      <div
          class="sleeve"
          :class="{ empty: !nowPlaying?.artwork }"
          @click="nowPlayingModal = true"
      >
        <img v-if="nowPlaying?.artwork" :src="nowPlaying.artwork" alt=""/>
        <span v-else>&#9834;</span>
      </div>

      <StreamLoading v-if="streamLoading" class="spinner"/>

      <template v-else-if="currentlyPlaying">
        <p class="station" :title="currentlyPlaying.name">
          <!-- Its own element: a bare text node in a flex row is an anonymous
               item, which cannot take text-overflow and centres to show the
               middle of a long name instead of the start. -->
          <span class="station-name">{{ currentlyPlaying.name }}</span>
          <button class="star" :class="{ on: isFavorite(currentlyPlaying) }" @click="saveCurrent">
            {{ isFavorite(currentlyPlaying) ? '★' : '☆' }}
          </button>
        </p>

        <p v-if="nowPlaying" class="track" @click="nowPlayingModal = true">
          {{ nowPlaying.artist }} &mdash; {{ nowPlaying.song }}
        </p>
        <p v-if="nowPlaying?.album" class="album">{{ nowPlaying.album }}</p>
        <p v-else-if="!nowPlaying" class="album">
          {{ currentlyPlaying.country || currentGenreLabel }}
        </p>

        <!-- On a row of its own under the text, in the middle: beside the star it was
             one slip of the thumb from saving a station instead of sending it. -->
        <button class="send-station" aria-label="Share this station" @click="shareStation(currentlyPlaying)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 12v8h14v-8"/></svg>
        </button>
      </template>

      <p v-if="genreLoading" class="album">Loading {{ currentGenreLabel }}...</p>
      <p v-if="genreEmpty" class="warn">Nothing playable under &ldquo;{{ currentGenreLabel }}&rdquo;</p>
      <p v-if="genreUnreachable" class="warn" @click="changeGenre(currentGenre)">
        Station directory not answering &mdash; tap to retry
      </p>
      <p v-if="genreFallback" class="album" @click="retryGenre">
        Directory offline &mdash; saved stations &middot; tap to retry
      </p>
      <p v-if="stationsLoadingError" class="warn">Could not load stations</p>
      </div>
    </div>

    <!-- The deck sits at the bottom, where a thumb reaches. -->
    <div class="deck" ref="deck" :style="{ '--deck-zoom': deckZoom }">
      <component
          v-if="skinnedPlayer"
          :is="skinnedPlayer"
          :current-genre="currentGenreLabel"
          :station-count="stationsCount"
          :shuffle="shuffle"
          :is-playing="isPlaying"
          :station-key="stationKey"
          @toggle-player="toggleStream"
          @play-next="playNextStation"
          @play-previous="playPreviousStation"
          @toggle-shuffle="toggleShuffle"
          @open-genres="genreModal = true"
          @open-favorites="favoritesModal = true"
          @open-stations="openStationList"
          @reset-all="reset"
      />
      <Cassete
          v-else
          :current-genre="currentGenre"
          :genre-label="currentGenreLabel"
          :station-count="stationsCount"
          :shuffle="shuffle"
          :is-playing="isPlaying"
          @toggle-player="toggleStream"
          @play-next="playNextStation"
          @play-previous="playPreviousStation"
          @toggle-shuffle="toggleShuffle"
          @set-genre="setGenre"
          @toggle-favorites-modal="favoritesModal = true"
          @open-station-list-modal="openStationList"
          @open-help-modal="helpModal = true"
          @reset-all="reset"
      />
    </div>

    <ToastMessage @close-toast="closeToast" :toast-message="toastMessage" :toast-title="toastTitle"/>
    <FavoritesListModal v-if="favoritesModal" :favorite-stations="favorites"
                        @set-station="playStation" @remove-station="dropFavorite"
                        @close-modal="favoritesModal = false"/>
    <StationListModal v-if="stationListModal" :stations="stationListByGenre" :genre="currentGenre" :loading="genreLoading"
                      @set-station="playStation" @close-modal="stationListModal = false"/>
    <NowPlayingModal v-if="nowPlayingModal" :now-playing="nowPlaying" :lyrics="lyrics"
                     @close-modal="nowPlayingModal = false"/>
    <PhoneGuide v-if="helpModal" @close-modal="helpModal = false"/>
    <GenreSwitcher v-if="genreModal" :current="currentGenre" :current-count="stationsCount" @set-genre="pickGenre"
                   @close-modal="genreModal = false"/>
    <ThemePicker v-if="themeModal" @close-modal="themeModal = false"/>
    <StatsModal v-if="statsModal" :achievements="achievements" :loading-countries="loadingCountries"
                @want-countries="wantCountries" @close-modal="statsModal = false"/>
    <ExitConfirmModal v-if="exitConfirm" @close-modal="exitConfirm = false" @confirm="confirmExit"/>
  </div>
</template>

<style scoped>
.screen {
  min-height: 100vh;
  /* No horizontal padding: the deck runs edge to edge, and the display adds its
     own. Kept in sync with the system bars in phase 3. */
  /* Pushed in by MainActivity from WindowInsetsCompat. The fallbacks only
     apply for the instant before the first inset arrives - CSS
     env(safe-area-inset-*) is not usable here, it reports the display cutout
     rather than the status bar height. */
  padding: var(--safe-top, 24px) var(--safe-right, 0px) var(--safe-bottom, 24px) var(--safe-left, 0px);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  background: var(--s-bg, #1a1a1a);
  font-family: var(--s-font, Montserrat, sans-serif);
  color: var(--s-fg, #FFFDD0);
  overflow: hidden;
  transition: color 0.25s ease;
}

/* The background is never animated - it is the same colour as the splash, so
   fading it would have opened a hole onto the bare window, which is the flash
   this is meant to avoid. Only the contents rise into place, under the splash
   as it dissolves. */
.display,
.deck {
  animation: surface 380ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.deck {
  animation-delay: 60ms;
}

@keyframes surface {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

/* A lit panel, with the same faint scanline the lyrics window uses, so the top
   half reads as part of the machine instead of empty background. */
.display {
  position: relative;
  flex: 1;
  min-height: 0;
  margin: var(--s-panel-margin, 0 12px 12px);
  padding: 16px;
  box-sizing: border-box;
  background: var(--s-panel, #252525);
  border: var(--s-panel-border, 3px solid #000);
  box-shadow: var(--s-panel-shadow, 6px 6px 0 #000);
  border-radius: var(--s-panel-radius, 0);
  text-shadow: var(--s-glow, none);
  overflow: hidden;
  display: flex;
}

.display::after {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: var(--s-scan, repeating-linear-gradient(
      to bottom,
      rgba(255, 255, 255, 0.03) 0 1px,
      transparent 1px 3px
  ));
}

.info {
  /* `margin: auto` rather than the parent's justify-content: the panel is the
     flexible row, and centring it any other way left this block pinned to the
     top with all the slack below it. */
  margin: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  text-align: center;
  /* Everything here is one line or a fixed square, so nothing should ever need
     to overflow - but clipping beats overlapping if a name gets absurd. */
  overflow: hidden;
  width: 100%;
}

/* The app pulls in daisyUI, whose own `.status` is an 8x8 dot and whose
   `.loading` is a square spinner - both silently claimed these elements until
   they were renamed. Generic class names are not safe here; `.card` is taken
   too. flex:none keeps the rows from being squeezed by the column flex. */
.on-air,
.station,
.track,
.album,
.warn {
  flex: none;
  width: 100%;
}

.on-air {
  margin: 0;
  white-space: nowrap;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 2px;
  text-transform: uppercase;
  color: var(--s-dim, rgba(255, 253, 208, 0.5));
}

.sleeve {
  /* Bounded by height as well as width: with only the width limit the artwork
     grew past the space above the deck and the text under it collapsed to
     nothing and overlapped. */
  width: min(58vw, 240px, 30vh);
  aspect-ratio: 1;
  flex: none;
  border: var(--s-sleeve-border, 3px solid #000);
  box-shadow: var(--s-sleeve-shadow, 7px 7px 0 #000);
  border-radius: var(--s-sleeve-radius, 0);
  background: var(--s-sleeve-bg, #171717);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  cursor: pointer;
}

.sleeve img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: var(--s-art-filter, none);
}

.sleeve.empty {
  color: var(--s-accent, rgb(242, 188, 0));
  font-size: 72px;
}

/* Station names in this directory run to whole sentences of tags. */
.station {
  margin: 4px 0 0;
  max-width: 100%;
  font-family: var(--s-font-display, inherit);
  font-size: var(--s-station-size, 15px);
  font-weight: 900;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 0;
}

.station-name,
.track,
.album {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
  min-width: 0;
}

.star {
  flex: none;
  background: none;
  border: none;
  padding: 0;
  font-size: 20px;
  line-height: 1;
  color: var(--s-dim, rgba(255, 253, 208, 0.45));
  cursor: pointer;
}

/* Under the text, centred: sends the station that is playing to someone. The box
   is a full touch target; the negative margin takes back most of the column's gap
   so the row costs the panel little height. */
.send-station {
  flex: none;
  width: 44px;
  height: 36px;
  margin: -6px 0 -8px;
  padding: 8px 12px;
  background: none;
  border: none;
  color: var(--s-dim, rgba(255, 253, 208, 0.45));
  cursor: pointer;
}

.send-station svg {
  width: 100%;
  height: 100%;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.star.on {
  color: var(--s-accent, rgb(242, 188, 0));
}

.track {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: var(--s-accent2, rgb(241, 90, 37));
  cursor: pointer;
}

.album {
  margin: 0;
  font-size: 11px;
  font-weight: 600;
  color: var(--s-dim, rgba(255, 253, 208, 0.55));
}

.warn {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  color: var(--s-accent2, rgb(241, 90, 37));
}

.spinner {
  flex: none;
  transform: scale(0.85);
}

/* Above the scanline overlay, which is the panel's ::after. */
.sleep-timer {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 1;
  min-width: 36px;
  height: 36px;
  padding: 0 8px;
  background: none;
  border: none;
  font-family: inherit;
  font-size: 18px;
  font-weight: 800;
  line-height: 36px;
  white-space: nowrap;
  color: var(--s-dim, rgba(255, 253, 208, 0.35));
  cursor: pointer;
}

.sleep-timer span {
  font-size: 12px;
}

.sleep-timer.on {
  color: var(--s-hi, #67e8f9);
}

/* The sleep timer's twin in the other corner. */
.theme-button {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 1;
  width: 36px;
  height: 36px;
  background: none;
  border: none;
  font-size: 18px;
  line-height: 36px;
  color: var(--s-dim, rgba(255, 253, 208, 0.35));
  cursor: pointer;
}

.stats-button {
  position: absolute;
  top: 8px;
  left: 44px;
  z-index: 1;
  width: 36px;
  height: 36px;
  padding: 8px;
  background: none;
  border: none;
  color: var(--s-dim, rgba(255, 253, 208, 0.35));
  cursor: pointer;
}

.stats-button.shifted {
  left: 80px;
}

.stats-button svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linejoin: round;
}

.help-button {
  position: absolute;
  top: 8px;
  left: 44px;
  z-index: 1;
  width: 36px;
  height: 36px;
  background: none;
  border: none;
  font-family: inherit;
  font-size: 17px;
  font-weight: 800;
  line-height: 36px;
  color: var(--s-dim, rgba(255, 253, 208, 0.35));
  cursor: pointer;
}

/* The deck hugs the cassette rather than reserving a fixed 40% band: the
   cassette is 300x200 and grows until it hits the screen *width*, landing near
   30% of the height on a phone. Reserving 40% only left dead space above it.
   `zoom` rather than `transform: scale` because zoom resizes the layout box -
   with a transform the box stayed 200px tall and the scaled-up shell spilled
   off the bottom of the screen. */
/* Full width, deliberately: the deck is the main way around the app, so it gets
   the whole bottom of the screen rather than sitting as a small card. The shell
   is 300px wide, so the zoom is whatever fills the viewport. */
.deck {
  flex: none;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  overflow: hidden;
}

.deck :deep(.main) {
  zoom: var(--deck-zoom, 1);
}
</style>

<style>
/*
 * Deliberately unscoped: it has to reach the modal components, which are shared
 * with the desktop and style their own backdrops. Safe because this root is
 * only ever mounted on Android, and `--keyboard` is only ever set there.
 *
 * Without it the search fields in the station and genre pickers sit behind the
 * keyboard - you type and cannot see what you typed.
 */
.modal-backdrop {
  box-sizing: border-box;
  padding-bottom: var(--keyboard, 0px);
  transition: padding-bottom 160ms ease-out;
}

/*
 * A phone app, not a page: a long press on a button or a station name is a slow tap,
 * and selecting its words (with the Copy / Look Up bar over the deck) only gets in the
 * way. Fields stay selectable, so a link can still be pasted and copied. Keyed on
 * data-skin, which only the phone ever sets: this sheet loads on the desktop too.
 */
html[data-skin] body {
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}

html[data-skin] input,
html[data-skin] textarea {
  -webkit-user-select: text;
  user-select: text;
  -webkit-touch-callout: default;
}
</style>
