//! The Mac App Store's rating window.
//!
//! The phones ask through the player's native plugin (`player.rs`); the Mac has
//! no such half, and the whole of it is one message to StoreKit, sent from here.
//! When to ask is decided by the page (`useReviewPrompt.ts`).

use objc2::msg_send;
use objc2::runtime::AnyClass;
use tauri::AppHandle;

// Nothing else in the app uses StoreKit, so nothing else would link it.
#[link(name = "StoreKit", kind = "framework")]
extern "C" {}

/// Whether this copy was installed by the App Store.
///
/// The store puts a receipt inside every copy it installs. A copy from a .dmg
/// or out of `cargo` has none, and nothing to rate - there the request would
/// only spend the page's one try per version on a window that cannot appear.
fn from_app_store() -> bool {
    std::env::current_exe()
        .ok()
        // MinkeFM.app/Contents/MacOS/minke-fm -> MinkeFM.app/Contents
        .and_then(|exe| Some(exe.parent()?.parent()?.join("_MASReceipt").join("receipt")))
        .is_some_and(|receipt| receipt.is_file())
}

/// Asks StoreKit for the rating window. True when the request was made; the
/// system then shows it or not by its own quota (three times a year at most).
pub fn request(app: &AppHandle) -> bool {
    if !from_app_store() {
        return false;
    }
    ask(app)
}

fn ask(app: &AppHandle) -> bool {
    let Some(controller) = AnyClass::get(c"SKStoreReviewController") else {
        return false;
    };
    // AppKit's, so from the main thread.
    app.run_on_main_thread(move || {
        // `+[SKStoreReviewController requestReview]`: no arguments, no result.
        let _: () = unsafe { msg_send![controller, requestReview] };
    })
    .is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The class is found by name at run time, so a typo or a missing framework
    /// would only ever show as a window that never appears.
    #[test]
    fn storekit_has_the_class_and_the_message() {
        let controller = AnyClass::get(c"SKStoreReviewController")
            .expect("StoreKit is linked and has SKStoreReviewController");
        let responds: bool =
            unsafe { msg_send![controller, respondsToSelector: objc2::sel!(requestReview)] };
        assert!(responds, "SKStoreReviewController answers requestReview");
    }

    #[test]
    fn a_copy_out_of_cargo_is_not_from_the_store() {
        assert!(!from_app_store());
    }
}
