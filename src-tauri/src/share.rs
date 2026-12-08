//! A station sent from one listener to another, as a link.
//!
//! The link is `https://minkefm.fifthguild.com/s/<station id>`. On a phone with
//! the app installed the system hands it straight to the app (Universal Links on
//! iOS, App Links on Android) and the station plays; anywhere else it opens the
//! site's page for it. `minkefm://s/<station id>` is the same thing for the one
//! place the https form cannot reach the app: that page's own "open" button.
//!
//! This is the receiving end. The link arrives from the system as an "opened"
//! event, possibly before the page exists to hear of it - a cold start - so the
//! station is kept here until the page asks.

use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

const SITE_HOST: &str = "minkefm.fifthguild.com";
const SCHEME: &str = "minkefm";

/// The station a link asked for, until the page takes it.
#[derive(Default)]
pub struct SharedStation(Mutex<Option<String>>);

/// The station id in a shared link, or nothing if the link is not one of ours.
///
/// The id is the directory's own (`stationuuid`), and is only passed on when it
/// has that exact shape: what comes out of here is put into a request URL.
pub fn station_id(link: &str) -> Option<String> {
    let (scheme, rest) = link.split_once("://")?;
    // Query and fragment are not part of the address.
    let rest = rest.split(['?', '#']).next()?;
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));

    let id = match scheme.to_ascii_lowercase().as_str() {
        "https" | "http" if host.eq_ignore_ascii_case(SITE_HOST) => path.strip_prefix("s/")?,
        // minkefm://s/<id>
        SCHEME if host.eq_ignore_ascii_case("s") => path,
        _ => return None,
    };
    let id = id.trim_end_matches('/').to_ascii_lowercase();
    is_station_id(&id).then_some(id)
}

/// 8-4-4-4-12 hexadecimal digits, as radio-browser writes its ids.
fn is_station_id(id: &str) -> bool {
    let groups: Vec<&str> = id.split('-').collect();
    groups.len() == 5
        && groups.iter().map(|group| group.len()).eq([8, 4, 4, 4, 12])
        && id.chars().all(|c| c == '-' || c.is_ascii_hexdigit())
}

/// Called for every address the system opens the app with.
pub fn opened(app: &AppHandle, links: impl IntoIterator<Item = String>) {
    for link in links {
        let Some(id) = station_id(&link) else { continue };
        if let Some(waiting) = app.try_state::<SharedStation>() {
            *waiting.0.lock().unwrap() = Some(id.clone());
        }
        // A page that is up plays it now; one that is not finds it waiting.
        let _ = app.emit("shared-station", id);
    }
}

/// The station a link asked for, once: asking takes it.
#[tauri::command]
pub fn take_shared_station(waiting: tauri::State<'_, SharedStation>) -> Option<String> {
    waiting.0.lock().unwrap().take()
}

#[cfg(test)]
mod tests {
    use super::station_id;

    const ID: &str = "960e6d2a-0601-11e8-ae97-52543be04c81";

    #[test]
    fn reads_the_site_link() {
        assert_eq!(station_id(&format!("https://minkefm.fifthguild.com/s/{ID}")).as_deref(), Some(ID));
        assert_eq!(station_id(&format!("https://minkefm.fifthguild.com/s/{ID}/")).as_deref(), Some(ID));
        assert_eq!(station_id(&format!("https://MinkeFM.fifthguild.com/s/{ID}?utm=x#top")).as_deref(), Some(ID));
        assert_eq!(station_id(&format!("https://minkefm.fifthguild.com/s/{}", ID.to_uppercase())).as_deref(), Some(ID));
    }

    #[test]
    fn reads_the_app_link() {
        assert_eq!(station_id(&format!("minkefm://s/{ID}")).as_deref(), Some(ID));
    }

    #[test]
    fn turns_away_everything_else() {
        for link in [
            "https://minkefm.fifthguild.com/",
            "https://minkefm.fifthguild.com/s/",
            "https://minkefm.fifthguild.com/privacy/",
            "https://minkefm.fifthguild.com/s/not-a-station",
            "https://minkefm.fifthguild.com/s/960e6d2a-0601-11e8-ae97-52543be04c81/extra",
            "https://minkefm.fifthguild.com/s/960e6d2a-0601-11e8-ae97-52543be04c8z",
            "https://minkefm.fifthguild.com/s/../json/stations",
            "https://example.com/s/960e6d2a-0601-11e8-ae97-52543be04c81",
            "https://minkefm.fifthguild.com.example.com/s/960e6d2a-0601-11e8-ae97-52543be04c81",
            "minkefm://x/960e6d2a-0601-11e8-ae97-52543be04c81",
            "file:///s/960e6d2a-0601-11e8-ae97-52543be04c81",
            "",
        ] {
            assert_eq!(station_id(link), None, "{link}");
        }
    }
}
