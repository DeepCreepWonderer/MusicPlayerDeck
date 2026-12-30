# MPDeck

English | [简体中文](README.zh-CN.md)

**A music player you decorate for the music you love.**

![Three MPDeck turntables decorated in different styles](docs/hero.jpg)

MPDeck is a Windows desktop player for your own music files. Designed by DeepCreepWonderer, code written by Claude Code.

## Download

Get `MPDeck.exe` from the [latest release](../../releases/latest). There is no installer: save it anywhere and open it.

It needs 64-bit Windows with WebView2, which is already part of Windows 11. The file is compiled on GitHub from the source code in this repository. It is not code-signed, so Windows may show an "unknown publisher" warning the first time you open it.

## What's new in 1.5.1

- **Fixed**: the window no longer flickers when you share.
- **Faster**: share pictures are ready sooner. The image files are about 50% larger; the pictures look the same.
- **Not tested yet**: opening WeChat on a PC that has it installed. If it doesn't open, the picture should still be on your clipboard, so you can open WeChat yourself and paste.

Earlier versions are on the [releases page](../../releases).

## Build your own deck

![Adding notes to an empty deck](docs/build.gif)

Start with an empty deck and add what you want on it: a playlist, a photo, a line of text, a clock, a countdown, live lyrics or a button. Drag notes anywhere, then pick the platter, tonearm, record, background and colors.

| Night | Seaside | Kite Day |
|---|---|---|
| ![Night deck](docs/deck-night.jpg) | ![Seaside deck](docs/deck-coast.jpg) | ![Kite Day deck](docs/deck-kite.jpg) |

These three were made in MPDeck and do not come with it. For a head start, pick one of the 6 built-in samples: Journal, Cheer colour, CD player, Cassette, Coffee shop or Night desk. A sample opens as a new layout, so the one you have stays as it is. You can keep up to 8 layouts, and each one remembers its own notes, turntable style, background and accent color. Dark mode and fonts are shared by all of them. To back up a deck or give it to someone, export it as an `.mpdeck` file and import it later.

Or keep it simple: one background, a favorites button and a search button. The background can be the current album cover, your own picture, a plain color, ruled paper or a desk lamp glow. Drag and zoom your own picture until it sits right.

| Album cover as background | Your own picture as background |
|---|---|
| ![Deck with the album cover as background](docs/backdrop-cover.jpg) | ![Deck with a hot air balloon picture as background](docs/backdrop-photo.jpg) |

| Lyrics | Playlist crate |
|---|---|
| ![Synced lyrics panel](docs/lyrics.jpg) | ![Playlist crate](docs/library.jpg) |

| Desktop lyrics | Mini player | Sound settings |
|---|---|---|
| ![Desktop lyrics window](docs/desktop-lyrics.jpg) | ![Mini player window](docs/mini-player.jpg) | ![Equalizer and sound settings](docs/sound.jpg) |

The desktop lyrics and mini player are enlarged here and placed on an illustrated backdrop.

Short silent videos: [build a deck](Showcase/video/1-build-a-deck.mp4) · [three decks](Showcase/video/2-three-decks.mp4) · [pick a record](Showcase/video/3-pick-a-record.mp4) · [lyrics](Showcase/video/4-lyrics.mp4)

## Features

- **Turntable stage**: up to 8 layouts of notes, playlists, shortcut keys, photos, text, clocks, countdowns, lyrics, stickers and tape, plus 6 samples to start from. The record can also be a CD or a cassette. Accent color, tonearm style, platter material, and fonts can be changed.
- **Library**: playlists, favorites, albums, a playlist crate and a record shelf. Drag files or folders into the window to play them.
- **Mini player**: a small window with the cover, progress and playback buttons.
- **Side screen**: keep your deck open in its own 9:16, 1:1 or 16:10 window, on a second monitor or a corner of your main one. Pick a size, and pin it on top if you like. You can edit it right there: it gets its own copy of your notes, so your main deck stays as it is. Background and turntable style are shared by both.
- **Mood notes**: pick a face and write a line about your day. Moods are left out when you export a deck.
- **Share**: turn your deck into a 9:16, 1:1 or 16:10 picture. MPDeck copies it and opens X, Facebook or WeChat, and you paste it into your post. You can also just copy it, or hand it to Windows Share. A small "Arranged with MPDeck" label is on by default and can be turned off.
- **Lyrics**: embedded lyrics or an `.lrc` file with the same name as the song, plus a desktop lyrics window. Online lookup through [LRCLIB](https://lrclib.net) is off until you turn it on.
- **Sound**: gapless playback, crossfade, 10-band equalizer, loudness leveling, headphone crossfeed, and shared or exclusive WASAPI output.
- **Formats**: FLAC, ALAC, WAV, AIFF, MP3, AAC / M4A, OGG.
- **Languages**: English and Chinese.

## Build from source

You only need this if you want to change the code. You need Windows, [Rust](https://rustup.rs) and the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/). Node.js is needed for the check scripts.

```powershell
cargo install tauri-cli --version "^2"
cargo tauri build --no-bundle
```

The program is written to `src-tauri/target/release/simple-hifi.exe`.

## Showcase songs

The songs playing in the screenshots are three tracks from [Pixabay Music](https://pixabay.com/music/search/no%20copyright%20music/). **The songs are not in this repository**, and neither are the covers and lyrics made for them. Other playlists and albums you may see are made-up placeholders.

| Original title | Artist | Shown in MPDeck as | Notes from the Pixabay page |
|---|---|---|---|
| [No Copyright Music](https://pixabay.com/music/beats-no-copyright-music-211881/) | Loksii | *Window Seat, 2 A.M.* (album *Quiet Hours*) | Content ID registered |
| [No Copyright Music](https://pixabay.com/music/trap-no-copyright-music-632665/) | StudioKolomna | *Palm Line* (album *Pacific Daylight*) | Content ID registered |
| [No Copyright Music](https://pixabay.com/music/pop-no-copyright-music-581670/) | vibemode | *Kite Weather* (album *Bright Side Up*) | AI generated |

**What is original and what is not.** The music belongs to the artists above and its audio was not changed. The showcase titles, album names, covers and lyrics were made up for MPDeck. They are not by the artists, are not official releases, and do not mean the artists or Pixabay endorse this project.

**Why the songs are left out.** Pixabay lets you use its music for free, but does not allow distributing it on a standalone basis. Putting the plain MP3 files in a repository could count as that. See the [license summary](https://pixabay.com/service/license-summary/) and the full terms linked there.

**Try them yourself.**

1. Open the links above and download each song from Pixabay.
2. Put the files in any folder, for example `Showcase songs/` in this project. Git ignores that folder.
3. In MPDeck, add the folder to your library or drag it into the window.

Your downloads will not have the showcase titles, covers and lyrics. The original files had no song tags when we downloaded them, so MPDeck shows their file names. To add your own, edit the song tags and place an `.lrc` file with the same name next to each song.

**If you publish a video.** "No copyright" is only part of the song titles; the songs are still covered by the Pixabay license. Songs registered with Content ID can trigger an automatic claim on YouTube and similar sites, so check the song's Pixabay page first.

## License

The MPDeck code is released under [GPL-3.0](LICENSE) (`GPL-3.0-only`). That license does not cover the showcase songs, or the artwork and song material visible in the screenshots.
