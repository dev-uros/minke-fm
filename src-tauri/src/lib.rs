mod icy;
pub mod lyrics;
// Playback lives in Kotlin on Android and Swift on iOS; on desktop
// `useAudioEngine.ts` is still the player and this module does not exist.
#[cfg(mobile)]
mod player;
// The Mac App Store's rating window; phones ask through the player's plugin.
#[cfg(target_os = "macos")]
mod review;
pub mod share;
pub mod text;
pub mod track;
mod tray;

use icy::IcyProxy;
use lyrics::{Lyrics, LyricsCache};
use tauri::{Emitter, Manager};
use track::{TrackCache, TrackInfo};
use tray::{TrayState, TrayStore};

/// Register a station URL with the metadata proxy and get back the local URL to
/// play. Falls back to the station URL itself if the proxy is not running, so a
/// proxy problem costs metadata, never playback.
#[tauri::command]
fn prepare_stream(url: String, proxy: tauri::State<'_, Option<IcyProxy>>) -> String {
    match proxy.inner() {
        Some(proxy) => proxy.prepare(url),
        None => url,
    }
}

/// Album for a track, or nothing at all if it cannot be confirmed.
#[tauri::command]
async fn lookup_track(
    artist: String,
    song: String,
    cache: tauri::State<'_, TrackCache>,
) -> Result<Option<TrackInfo>, String> {
    // The lookup is blocking, and the UI thread must not wait on the network.
    let cache = cache.inner().clone();
    tauri::async_runtime::spawn_blocking(move || cache.lookup(&artist, &song))
        .await
        .map_err(|error| error.to_string())
}

/// Lyrics for a track, timed when the database has them that way.
#[tauri::command]
async fn lookup_lyrics(
    artist: String,
    song: String,
    cache: tauri::State<'_, LyricsCache>,
) -> Result<Option<Lyrics>, String> {
    let cache = cache.inner().clone();
    tauri::async_runtime::spawn_blocking(move || cache.lookup(&artist, &song))
        .await
        .map_err(|error| error.to_string())
}

/// Whether this build runs on a phone.
///
/// Answered at compile time rather than sniffed from the user agent, and it is
/// what decides which root component mounts - the desktop layout and the mobile
/// one are different enough to be separate components.
#[tauri::command]
fn is_mobile() -> bool {
    cfg!(any(target_os = "android", target_os = "ios"))
}

/// Asks the store to show its rating window, and says whether the store took
/// the request - which is not the same as the window appearing: every store
/// keeps its own quota and tells nobody. When to ask is decided by the page
/// (`useReviewPrompt.ts`).
///
/// False wherever there is no store to ask: Linux, Windows, and a Mac copy that
/// did not come from the App Store.
///
/// `async` for the reason every player command is: on iOS a synchronous command
/// would block the main thread waiting for an answer Swift sends from it.
#[tauri::command]
async fn request_review(app: tauri::AppHandle) -> bool {
    #[cfg(mobile)]
    return app.state::<player::Player>().request_review();
    #[cfg(target_os = "macos")]
    return review::request(&app);
    #[cfg(not(any(mobile, target_os = "macos")))]
    {
        let _ = app;
        false
    }
}

/// Opens the system's share sheet with a station's link. Phones only: the
/// desktop copies the link itself (`useSharedStation.ts`). False when there was
/// no sheet to open.
#[tauri::command]
async fn share_station(text: String, url: String, app: tauri::AppHandle) -> bool {
    #[cfg(mobile)]
    return app.state::<player::Player>().share(text, url);
    #[cfg(not(mobile))]
    {
        let _ = (text, url, app);
        false
    }
}

/// Pushes the current player state into the menu bar.
///
/// Called by the frontend whenever anything visible there changes, so the menu
/// can never drift out of step with the window.
#[tauri::command]
fn update_tray(state: TrayState, app: tauri::AppHandle, store: tauri::State<'_, TrayStore>) {
    #[cfg(target_os = "linux")]
    tray::linux::update(&app, &state);
    store.set(state.clone());
    // Only an open panel cares, and it is cheap enough not to bother checking.
    let _ = app.emit_to(tray::PANEL_LABEL, "tray:state", state);
}

/// The panel asks for this on open, since it may have missed every update
/// that happened while it was closed.
#[tauri::command]
fn tray_state(store: tauri::State<'_, TrayStore>) -> TrayState {
    store.get()
}

/// Panel buttons that are the app's own business rather than the player's.
#[tauri::command]
fn tray_command(action: String, app: tauri::AppHandle) {
    match action.as_str() {
        "show" => {
            if let Some(window) = app.get_webview_window("main") {
                // Mobile windows have no concept of being minimised.
                #[cfg(desktop)]
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
            if let Some(panel) = app.get_webview_window(tray::PANEL_LABEL) {
                let _ = panel.hide();
            }
        }
        "hide-panel" => {
            if let Some(panel) = app.get_webview_window(tray::PANEL_LABEL) {
                let _ = panel.hide();
            }
        }
        "quit" => app.exit(0),
        _ => {}
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    // Registered before every other plugin, as this one requires: a second copy
    // has to be turned away before anything else gets a chance to start. Without
    // it a second launch would open its own window, its own ICY proxy and its
    // own stream, and the two would fight over the same cache directory.
    // Not on macOS: LaunchServices already reopens the running copy, and the
    // plugin's /tmp socket is out of reach inside the App Store sandbox.
    #[cfg(any(windows, target_os = "linux"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        // The user asked for the app - show them the copy already running
        // rather than doing nothing visible.
        let window = app
            .get_webview_window("main")
            .or_else(|| app.webview_windows().into_values().next());

        if let Some(window) = window {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
            #[cfg(target_os = "linux")]
            tray::linux::window_shown(app, true);
        }
    }));

    #[cfg(mobile)]
    let builder = builder.plugin(player::init());

    builder
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let proxy = match IcyProxy::start(app.handle().clone()) {
                Ok(proxy) => Some(proxy),
                Err(error) => {
                    eprintln!("ICY proxy failed to start, playing streams direct: {error}");
                    None
                }
            };
            app.manage(proxy);
            app.manage(TrackCache::default());
            app.manage(LyricsCache::default());
            app.manage(share::SharedStation::default());

            #[cfg(desktop)]
            {
                #[cfg(not(target_os = "linux"))]
                app.handle().plugin(tauri_plugin_positioner::init())?;
                app.manage(TrayStore::default());
                tray::build(app.handle())?;
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            prepare_stream,
            lookup_track,
            lookup_lyrics,
            is_mobile,
            request_review,
            share_station,
            share::take_shared_station,
            update_tray,
            tray_state,
            tray_command
        ])
        .on_window_event(|window, event| {
            // The panel behaves like a menu: clicking away puts it back.
            if window.label() == tray::PANEL_LABEL {
                if let tauri::WindowEvent::Focused(false) = event {
                    let _ = window.hide();
                }
                return;
            }

            // The close button puts the window away, it does not quit the app -
            // which for a radio matters, since the point is to keep listening
            // with the window out of the way. The tray brings it back and holds
            // Quit. On macOS Cmd+Q still exits, because that arrives through the
            // app menu rather than as a window close request.
            #[cfg(desktop)]
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                // Without a tray there would be no way back, so there the
                // button closes the window and the app ends with it.
                #[cfg(target_os = "linux")]
                if !tray::linux::available() {
                    return;
                }
                api.prevent_close();
                let _ = window.hide();
                #[cfg(target_os = "linux")]
                tray::linux::window_shown(window.app_handle(), false);
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, _event| {
            // A shared station's link, handed over by the system.
            #[cfg(any(target_os = "macos", target_os = "ios", target_os = "android"))]
            if let tauri::RunEvent::Opened { urls } = &_event {
                share::opened(_app, urls.iter().map(|url| url.to_string()));
            }

            // Clicking the dock icon once the window is hidden has to bring it
            // back, or the app would be running with no way to reach it.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                if let Some(window) = _app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
        });
}
