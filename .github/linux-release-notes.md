MinkeFM for Linux. Pick one file for your system:

**New in 1.1.1**

- Listening badges are now round stamps: a flag for every country, an icon for every family of genres.
- Genres in the stats window (press S) are grouped: Rock and everything under it, Jazz & Blues, and so on.

**New in 1.1.0**

- "Other" under Genres and Countries: thousands of stations that had no tag or no country.
- Search all stations by name, not just the ones in the current genre.
- Listening stats and badges for every genre and country you listen to (press S).
- Copy a link to the station that is playing (press C). On a phone with MinkeFM the link opens it there.
- The same stream listed under many names now appears once, and adverts are no longer shown as the song that is playing.

| System | File | Install |
|---|---|---|
| Ubuntu, Debian, Mint, Pop!_OS | `MinkeFM_*_amd64.deb` | `sudo apt install ./MinkeFM_*_amd64.deb` |
| Fedora, openSUSE | `MinkeFM-*.x86_64.rpm` | `sudo dnf install ./MinkeFM-*.x86_64.rpm` |
| Any distribution | `MinkeFM_*_amd64.AppImage` | `chmod +x` it, then run it |

ARM machines (Raspberry Pi 4/5, ARM laptops): use the `arm64` / `aarch64` files instead.

The tray icon on GNOME needs the "AppIndicator and KStatusNotifierItem Support" extension (Ubuntu ships it on). If the window stays blank on an NVIDIA card, start it with `WEBKIT_DISABLE_DMABUF_RENDERER=1 minke-fm`.
