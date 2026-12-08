<script setup lang="ts">
import {computed, onMounted, onUnmounted, ref, watch} from "vue";
import Clock from "./components/Clock.vue";
import Cassete from "./components/Cassete.vue";
import StreamLoading from "./components/StreamLoading.vue";
import SaveStation from "./components/SaveStation.vue";
import {useStream} from "./services/useStream.ts";
import {FormattedStation, Genre} from "./types";
import {useFavorites} from "./services/useFavorites.ts";
import {backdropFollowsStation, useBackdrop} from "./services/useBackdrop.ts";
import BackdropCanvas from "./components/BackdropCanvas.vue";
import ToastMessage from "./components/ToastMessage.vue";
import FavoritesListModal from "./components/FavoritesListModal.vue";
import HelpModal from "./components/HelpModal.vue";
import StationListModal from "./components/StationListModal.vue";
import NowPlayingModal from "./components/NowPlayingModal.vue";
import StatsModal from "./components/StatsModal.vue";
import {formatListened, useStats} from "./services/useAchievements.ts";
import {useReviewPrompt} from "./services/useReviewPrompt.ts";
import {useSharedStation} from "./services/useSharedStation.ts";
import {useTray} from "./services/useTray.ts";
import {useMediaSession} from "./services/useMediaSession.ts";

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
  streamVolume,
  stationsCount,
  streamLoading,
  reconnecting,
  isPlaying,
  needsGesture,
  reconnectAttempt,
  shuffle,
  stationListByGenre,
  ensureCurrentStations,
  getStations,
  resetAll,
  toggleStream,
  unload,
  playNextStation,
  changeGenre,
  retryGenre,
  toggleShuffle,
  playPreviousStation,
  streamStation,
  effectiveVolume,
  sleepTimeLeft,
  cycleSleepTimer,
  cancelSleepTimer,
  wakeSleepTimer,
  listeningLedger,
  online
} = useStream();


// The player reconnects itself, so the only thing left to recover here is the
// station list when the very first load happened with no internet. A station
// resumed from last time is already playing (or reconnecting) without a list,
// so that case is left to the player.
watch(online, (value) => {
  if (value && stationsCount.value === 0 && !currentlyPlaying.value) {
    void reloadStations();
  }
})

const internetStatus = computed(() => {
  if (!online.value) return 'Offline - waiting for connection';
  if (needsGesture.value) return 'Press play to start';
  if (reconnecting.value) return `Reconnecting... (${reconnectAttempt.value})`;
  if (streamLoading.value) return 'Connecting...';
  return isPlaying.value ? 'Online' : 'Paused';
})


const togglePlayer = () => {
  toggleStream();
}

const {backdrop, setGenre: setBackdropFor, follow: followWithBackdrop} = useBackdrop();

const setGenre = (genre: Genre) => {
  void changeGenre(genre);
  // A country's backdrop comes from its station, which is not known yet.
  if (!backdropFollowsStation(genre)) setBackdropFor(genre);
}

const changeBackdrop = () => setBackdropFor(currentGenre.value, currentlyPlaying.value?.tags);

// Whatever starts playing, however it was reached: a favourite from another genre
// used to leave the previous genre's picture up.
watch(currentlyPlaying, station => {
  if (station) followWithBackdrop(station.type, station.tags);
});

/**
 * Whether the keystroke is going into a text field.
 *
 * Checked against the DOM rather than a list of modal flags, so a search box
 * added later is covered without anyone having to remember this - which is how
 * the genre picker's search ended up toggling shuffle and skipping stations
 * while you typed.
 */
const isTyping = (target: EventTarget | null) =>
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

const onKeyDown = (event: KeyboardEvent) => {
  // Escape is handled per modal, elsewhere, so nothing here needs to run while
  // a field has focus.
  if (isTyping(event.target)) return;

  if (stationListModal.value) return;
  // The now-playing modal handles its own keys.
  if (nowPlayingModal.value) return;

  if (event.code === 'KeyL') {
    nowPlayingModal.value = true;
    return
  }

  if (event.code === "Space") {
    event.preventDefault();
    togglePlayer();
    return
  }

  if (event.code === 'KeyG') {
    changeBackdrop();
    return;
  }
  if (event.code === 'KeyH') {
    if (!streamLoading.value) {
      playPreviousStation();
    }
  }
  if (event.code === 'KeyJ') {
    if (!streamLoading.value) {
      playNextStation();
    }
  }
  if (event.code === 'KeyT') {
    const minutes = cycleSleepTimer();
    toastTitle.value = minutes ? 'Sleep timer set!' : 'Sleep timer off!';
    toastMessage.value = minutes
        ? `The radio fades out and pauses in ${minutes} minutes.`
        : 'The radio keeps playing.';
    return;
  }
  if (event.code === 'KeyK') {
    if (!streamLoading.value) {
      toggleShuffle()
    }
  }
  if (event.code === 'KeyC') {
    void shareStation(currentlyPlaying.value);
    return;
  }
  if (event.code === 'KeyS') {
    statsModal.value = !statsModal.value;
  }
}
/**
 * Any input while the sleep timer is fading out means the listener is awake.
 * Runs in the capture phase, ahead of the handler the input was meant for, so a
 * scroll to turn it up lands on the restored volume rather than the faded one.
 * T is left out: that key is how the timer gets set in the first place.
 */
const onUserInput = (event: Event) => {
  if (event instanceof KeyboardEvent && event.code === 'KeyT') return;
  wakeUp();
};

const wakeUp = () => {
  if (!wakeSleepTimer()) return;
  toastTitle.value = 'Sleep timer off!';
  toastMessage.value = 'Welcome back - the radio keeps playing.';
};

const turnOffSleepTimer = () => {
  cancelSleepTimer();
  toastTitle.value = 'Sleep timer off!';
  toastMessage.value = 'The radio keeps playing.';
};

/** The same, for controls that arrive from outside the window. */
const awake = (action: () => void) => () => {
  wakeUp();
  action();
};

const onWheel = (event: WheelEvent) => {
  // An open modal owns its own scrolling, so the volume wheel must not steal it.
  // Checked against the DOM rather than a list of flags, so a modal added later
  // is covered without anyone having to remember this.
  if (event.target instanceof Element && event.target.closest('.modal-backdrop')) return;

  if (event.deltaY < 0) {
    streamVolume.value = Math.min(1, streamVolume.value + 0.1);
  } else if (event.deltaY > 0) {
    streamVolume.value = Math.max(0, streamVolume.value - 0.1);
  }
};
onUnmounted(() => {
  unload();
  window.removeEventListener("keydown", onKeyDown);
  window.removeEventListener("wheel", onWheel);
  for (const type of USER_INPUT) window.removeEventListener(type, onUserInput, {capture: true});

});
const USER_INPUT = ['keydown', 'wheel', 'pointerdown'] as const;

const stationsLoadingError = ref(false);
onMounted(async () => {

  try {
    await getStations();

  } catch (error) {
    stationsLoadingError.value = true;
  }
  // Pick a backdrop for whatever genre we started on.
  setBackdropFor(currentGenre.value, currentlyPlaying.value?.tags);
  void startSharedStations();

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("wheel", onWheel);
  for (const type of USER_INPUT) window.addEventListener(type, onUserInput, {capture: true});
})

const {favorites, toggle: toggleFavorite, remove: removeFavorite} = useFavorites();
const toastMessage = ref('');
const toastTitle = ref('');

/** Listening stats and badges; a level reached while the app is open says so. */
const {achievements, statsModal, loadingCountries, wantCountries} = useStats(listeningLedger, reached => {
  toastTitle.value = 'New level!';
  toastMessage.value = `${reached.name}: level ${reached.level} of ${reached.levels.length}.`;
});
const closeToast = () => {
  toastMessage.value = '';
  toastTitle.value = '';
}

/**
 * A link to the station that is playing, copied for sending to someone. On a
 * phone that has the app the link opens it there; here it is only made.
 */
const {share: shareStation, start: startSharedStations} = useSharedStation(false, {
  genre: () => currentGenre.value,
  play: station => streamStation(station),
  say: (title, message) => {
    toastTitle.value = title;
    toastMessage.value = message;
  }
});

/** The store's rating window, for someone who has listened enough to have a view. */
useReviewPrompt(false, listeningLedger, () => isPlaying.value);

const setFavorite = () => {
  const station = currentlyPlaying.value;
  const result = toggleFavorite(station);
  if (!result || !station) return;
  toastTitle.value = result === 'added' ? 'New favorite station!' : 'Station removed from favorites!';
  toastMessage.value = `${station.name} ${result === 'added' ? 'added to' : 'removed from'} favorites!`;
}

const favoritesModalShown = ref(false);

// Shared by the favourites list and the station search, so both close - picking
// a station is the end of what either modal is for.
const playStation = (station: FormattedStation) => {
  favoritesModalShown.value = false;
  stationListModal.value = false;
  streamStation(station);
}

const removeStationFromFavorites = (station: FormattedStation) => {
  favoritesModalShown.value = false;
  removeFavorite(station);
  toastMessage.value = `${station.name} removed from favorites!`
  toastTitle.value = 'Station removed from favorites!'
}

const reloadStations = async () => {
  stationsLoadingError.value = false;
  try {
    await getStations();

  } catch (error) {
    stationsLoadingError.value = true;
  }
}

/** The cassette's rewind button: everything back to a fresh start. */
const resetEverything = async () => {
  stationsLoadingError.value = false;
  try {
    await resetAll();
  } catch (error) {
    stationsLoadingError.value = true;
  }
  setBackdropFor(currentGenre.value, currentlyPlaying.value?.tags);
}

const helpModal = ref(false)
const openHelpModal = () => {
  helpModal.value = true
}

const closeHelpModal = () => {
  helpModal.value = false
}


const stationListModal = ref(false)
const openStationListModal = () => {
  // Playing a favourite switches genre without pulling its stations; this is
  // the moment they are actually needed.
  void ensureCurrentStations();
  stationListModal.value = true
}

const nowPlayingModal = ref(false)

const currentIsFavourite = computed(() =>
    !!currentlyPlaying.value && favorites.value.some(fav => fav.id === currentlyPlaying.value!.id)
);

// One source of truth: the menu bar reads this, and its controls call the same
// functions the cassette buttons do.
useTray(
    () => ({
      station: currentlyPlaying.value?.name ?? null,
      track: nowPlaying.value ? `${nowPlaying.value.artist} \u2014 ${nowPlaying.value.song}` : null,
      artist: nowPlaying.value?.artist ?? null,
      song: nowPlaying.value?.song ?? null,
      artwork: nowPlaying.value?.artwork ?? null,
      genre: currentGenreLabel.value,
      // Not isPlaying: while connecting or reconnecting the player is already
      // trying to play, so the menu must offer "Pause". Labelling that "Play"
      // would hand the user a button that does the opposite of what it says.
      playing: isPlaying.value || streamLoading.value || reconnecting.value,
      shuffle: shuffle.value,
      favourite: currentIsFavourite.value
    }),
    {
      playPause: awake(togglePlayer),
      next: awake(playNextStation),
      previous: awake(playPreviousStation),
      toggleShuffle: awake(toggleShuffle),
      toggleFavourite: awake(setFavorite)
    }
);

// Media keys and the Now Playing widget, wired to the same controls as the tray.
useMediaSession(
    () => ({
      station: currentlyPlaying.value?.name ?? null,
      genre: currentGenreLabel.value,
      artist: nowPlaying.value?.artist ?? null,
      song: nowPlaying.value?.song ?? null,
      album: nowPlaying.value?.album ?? null,
      artwork: nowPlaying.value?.artwork ?? null,
      playing: isPlaying.value || streamLoading.value || reconnecting.value
    }),
    {
      playPause: awake(togglePlayer),
      next: awake(playNextStation),
      previous: awake(playPreviousStation)
    }
);

</script>

<template>
  <div class="flex flex-col min-h-screen">
    <BackdropCanvas
        v-if="backdrop"
        :backdrop="backdrop"
        class="fixed top-0 left-0 w-full h-full -z-10"
    />
    <div class="flex justify-between p-5 font-press-start">
      <div class="flex flex-col gap-5">
        <!-- Station, origin and track share one guard so they appear together.
             The proxy reads the track title from the stream several seconds
             before that audio is audible, so an ungated track line would sit
             above the "Loading..." spinner announcing a song nobody can hear. -->
        <div v-if="!streamLoading && currentlyPlaying" class="flex flex-col gap-5">
          <!-- min-w-0 lets the name truncate; without it a long station name
               grows the row and pushes the save icon off the edge. -->
          <h1 class="flex items-center gap-3 max-w-[60vw]">
            <span class="truncate min-w-0" :title="currentlyPlaying.name">
              Current station: {{ currentlyPlaying.name }}
            </span>
            <span class="shrink-0 flex"><SaveStation @click="setFavorite"/></span>
            <!-- Square caps and corners, to sit with the pixel lettering beside it. -->
            <button class="shrink-0 w-7 h-7 cursor-pointer opacity-80 hover:opacity-100"
                    title="Copy a link to this station (C)" aria-label="Copy a link to this station"
                    @click="shareStation(currentlyPlaying)">
              <svg viewBox="0 0 24 24" aria-hidden="true" class="w-full h-full" fill="none" stroke="currentColor"
                   stroke-width="2.5" stroke-linecap="square" stroke-linejoin="miter">
                <path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 12v8h14v-8"/>
              </svg>
            </button>
          </h1>
          <h2 class="truncate max-w-[60vw]">
            Coming to you from: {{ currentlyPlaying.country }}{{ currentlyPlaying.state ? ', ' + currentlyPlaying.state : '' }}
          </h2>
          <!-- Only shown when the title was confirmed to be a track, never a
               station ident. The album line needs a verified store match. -->
          <div
              v-if="nowPlaying"
              class="flex items-center gap-3 cursor-pointer"
              title="Open now playing (L)"
              @click="nowPlayingModal = true"
          >
            <img
                v-if="nowPlaying.artwork"
                :src="nowPlaying.artwork"
                alt=""
                class="w-14 h-14 border-2 border-black shadow-[3px_3px_0_#000]"
            />
            <div class="flex flex-col gap-1">
              <h2 class="text-cyan-300">
                &#9834; {{ nowPlaying.artist }} &mdash; {{ nowPlaying.song }}
              </h2>
              <h3 v-if="nowPlaying.album" class="text-xs opacity-70">
                {{ nowPlaying.album }}<span v-if="nowPlaying.year"> ({{ nowPlaying.year }})</span>
              </h3>
            </div>
          </div>
        </div>
        <h2 v-if="reconnecting" class="text-yellow-300">
          Signal lost - reconnecting (attempt {{ reconnectAttempt }})...
        </h2>
        <h2 v-if="genreEmpty" class="text-red-400">
          Nothing playable under &ldquo;{{ currentGenreLabel }}&rdquo; &mdash; try another genre.
        </h2>
        <h2 v-if="genreUnreachable" class="text-red-400">
          The station directory is not answering right now &mdash;
          <a class="underline cursor-pointer" @click="changeGenre(currentGenre)">try again</a>.
        </h2>
        <h2 v-if="genreFallback" class="text-yellow-300">
          The station directory is not answering &mdash; playing saved {{ currentGenreLabel }} stations.
          <a class="underline cursor-pointer" @click="retryGenre">Try again</a>
        </h2>
        <h2 v-if="genreLoading" class="text-yellow-300">
          Loading {{ currentGenreLabel }} stations...
        </h2>
        <h2 v-if="stationsLoadingError" class="text-red-400">
          Could not load the station list. Check your connection and hit reload.
        </h2>

        <StreamLoading v-if="streamLoading"/>
      </div>
      <div>
        <Clock/>
      </div>
    </div>

    <div class="flex flex-col gap-2 fixed bottom-0 left-0 m-4">
      <h1>
        {{ internetStatus }}
        <!-- Only there while the timer runs, so it costs the layout nothing
             the rest of the time. -->
        <button
            v-if="sleepTimeLeft"
            class="text-cyan-300 cursor-pointer hover:line-through"
            title="Click to turn off - T to change"
            @click="turnOffSleepTimer"
        >&middot; sleep in {{ sleepTimeLeft }}</button>
        <button
            class="cursor-pointer hover:underline"
            title="Listening stats and badges (S)"
            @click="statsModal = true"
        >&middot; {{ achievements.total.seconds >= 60 ? formatListened(achievements.total.seconds) + ' listened' : 'stats' }}</button>
      </h1>
      <Cassete
          @open-help-modal="openHelpModal"
          @open-station-list-modal="openStationListModal"
          @reset-all="resetEverything"
          @toggle-favorites-modal="favoritesModalShown = true" @play-next="playNextStation"
          @play-previous="playPreviousStation" @toggle-shuffle="toggleShuffle" @set-genre="setGenre"
          :shuffle="shuffle" :station-count="stationsCount" :current-genre="currentGenre" :genre-label="currentGenreLabel"
          :is-playing="isPlaying" @toggle-player="togglePlayer"/>
    </div>
    <!-- The audible level, so the sleep timer's fade shows here too. -->
    <div class="flex flex-col gap-5 fixed bottom-0 right-0 m-4 items-center">
      <div :class="effectiveVolume < 1 ? 'w-12 h-12 rounded-full bg-gray-100' : 'w-32 h-12 bg-gray-100'"></div>
      <div :class="effectiveVolume < 0.9 ? 'w-12 h-12 rounded-full bg-gray-100' : 'w-32 h-12 bg-gray-100'"></div>
      <div :class="effectiveVolume < 0.8 ? 'w-12 h-12 rounded-full bg-gray-100' : 'w-32 h-12 bg-gray-100'"></div>
      <div :class="effectiveVolume < 0.7 ? 'w-12 h-12 rounded-full bg-gray-100' : 'w-32 h-12 bg-gray-100'"></div>
      <div :class="effectiveVolume < 0.6 ? 'w-12 h-12 rounded-full bg-gray-100' : 'w-32 h-12 bg-gray-100'"></div>
      <div :class="effectiveVolume < 0.5 ? 'w-12 h-12 rounded-full bg-gray-100' : 'w-32 h-12 bg-gray-100'"></div>
      <div :class="effectiveVolume < 0.4 ? 'w-12 h-12 rounded-full bg-gray-100' : 'w-32 h-12 bg-gray-100'"></div>
      <div :class="effectiveVolume < 0.3 ? 'w-12 h-12 rounded-full bg-gray-100' : 'w-32 h-12 bg-gray-100'"></div>
      <div :class="effectiveVolume < 0.2 ? 'w-12 h-12 rounded-full bg-gray-100' : 'w-32 h-12 bg-gray-100'"></div>
      <div :class="effectiveVolume < 0.1 ? 'w-12 h-12 rounded-full bg-gray-100' : 'w-32 h-12 bg-gray-100'"></div>
    </div>
    <ToastMessage @close-toast="closeToast" :toast-message="toastMessage" :toast-title="toastTitle"/>
    <FavoritesListModal @remove-station="removeStationFromFavorites" @set-station="playStation"
                        @close-modal="favoritesModalShown = false" v-if="favoritesModalShown"
                        :favorite-stations="favorites"/>
    <HelpModal v-if="helpModal" @close-modal="closeHelpModal"/>
    <StatsModal v-if="statsModal" :achievements="achievements" :loading-countries="loadingCountries"
                @want-countries="wantCountries" @close-modal="statsModal = false"/>
    <StationListModal :stations="stationListByGenre" :genre="currentGenre" :loading="genreLoading" @set-station="playStation"
                      @close-modal="stationListModal = false" v-if="stationListModal"/>
    <NowPlayingModal v-if="nowPlayingModal" :now-playing="nowPlaying" :lyrics="lyrics"
                     @close-modal="nowPlayingModal = false"/>

  </div>

</template>
