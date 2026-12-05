# r/tauri

Objavljeno 2026-12-05 uz video `store/promo/minkefm-promo.mp4`.
Konačna verzija (Uroš doterao uvod i kraj).

**Naslov**

Made a radio app with Tauri 2, it's on iPhone, Android, Mac and Linux

**Tekst**

Hey, wanted to share a little side project.

MinkeFM is an internet radio player. On desktop it's a cassette deck with pixel-art scenes in the background. On the phone it's a different UI, with five skins to pick from (cassette, turntable, hi-fi and so on). Same codebase for all four platforms.

Stack:

- Tauri 2, Rust
- Vue 3, TypeScript, Vite
- Tailwind + daisyUI
- Kotlin with Media3 for audio on Android
- Swift with AVPlayer for audio on iOS

**Desktop**

The player itself is just an `<audio>` tag in the webview. Song titles come from a small Rust proxy on localhost (`tiny_http` + `ureq`): it opens the stream with `Icy-MetaData: 1`, takes the metadata blocks out and passes the audio on to the webview. A lot of stations put ads or their own slogan in that field, so the app only shows a title when it looks like a real song.

The scenes behind the deck are drawn on a canvas, no video files. There are 19 of them with 3 animations each, and the app picks one by genre. The pixel art is AI generated, I'm not an artist.

**Phone**

The `<audio>` tag doesn't keep playing in the background there, so audio goes through a small native plugin, Media3 on Android and AVPlayer on iOS. The rest of the app doesn't care which one is playing.

There are no background scenes on the phone, the skins are the fun part instead. They're just CSS variables: one `data-skin` attribute on `<html>` switches the whole look.

Free, no ads, no account, feel free to try it out :)

https://minkefm.fifthguild.com
