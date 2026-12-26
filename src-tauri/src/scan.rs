use crate::scan_cache;
use base64::Engine;
use lofty::config::ParseOptions;
use lofty::file::{AudioFile,FileType, TaggedFile, TaggedFileExt};
use lofty::mp4::{Mp4Codec, Mp4File};
use lofty::prelude::*;
use lofty::probe::Probe;
use lofty::tag::ItemKey;
use serde::{Deserialize, Serialize};
use std::io::Cursor;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use walkdir::WalkDir;

#[derive(Serialize, Deserialize, Clone)]
pub struct Track {
    pub path: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: u64,
    pub codec: String,
    pub sample_rate: u32,
    pub bit_depth: u8,
    pub channels: u8,
    pub lossless: bool,
    pub hires: bool,
    pub badge: String,
}

pub const EXTS: &[&str] = &[
    "flac", "mp3", "wav", "m4a", "aac", "ogg", "aiff", "aif", "alac",
];

fn ext_of(p: &Path) -> String {
    p.extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase()
}

pub fn is_supported(p: &Path) -> bool {
    EXTS.contains(&ext_of(p).as_str())
}

pub fn read_one(p: &Path) -> Option<Track> {
    read_cached(p, std::fs::metadata(p).ok())
}

fn read_cached(p: &Path, meta: Option<std::fs::Metadata>) -> Option<Track> {
    let ext = ext_of(p);
    if !EXTS.contains(&ext.as_str()) {
        return None;
    }
    let stamp = meta.as_ref().and_then(scan_cache::stamp);
    if let Some(t) = stamp.and_then(|s| scan_cache::get(p, s)) {
        return Some(t);
    }
    let (track, ok) = read_track(p, &ext);
    scan_cache::put(p, stamp.filter(|_| ok).map(|s| (s, &track)));
    Some(track)
}

pub fn scan(dir: &str) -> Vec<Track> {
    scan_until(dir, &AtomicBool::new(false), &|| {}).0
}

pub fn scan_until(dir: &str, stop: &AtomicBool, on_track: &dyn Fn()) -> (Vec<Track>, Vec<String>) {
    let mut out = Vec::new();
    let mut unavailable = Vec::new();
    let mut stopped = false;
    for entry in WalkDir::new(dir) {
        if stop.load(Ordering::Relaxed) {
            stopped = true;
            break;
        }
        let entry = match entry {
            Ok(e) => e,
            Err(e) => {
                unavailable.push(e.path().map_or_else(|| dir.to_string(), |p| p.to_string_lossy().to_string()));
                continue;
            }
        };
        if entry.file_type().is_file() {
            if let Some(t) = read_cached(entry.path(), entry.metadata().ok()) {
                out.push(t);
                on_track();
            }
        }
    }
    out.sort_by(|a, b| {
        a.album
            .to_lowercase()
            .cmp(&b.album.to_lowercase())
            .then(a.title.to_lowercase().cmp(&b.title.to_lowercase()))
    });
    if std::fs::read_dir(dir).is_err() {
        unavailable.push(dir.to_string());
    }
    if !stopped {
        scan_cache::prune(dir, &out, &unavailable);
    }
    (out, unavailable)
}

pub fn file_deleted(p: &Path) -> bool {
    matches!(std::fs::metadata(p), Err(e) if e.kind() == std::io::ErrorKind::NotFound)
        && p.parent().is_some_and(|d| std::fs::read_dir(d).is_ok())
}

pub struct Progress(Mutex<(usize, Instant)>);

impl Progress {
    pub fn new() -> Self {
        Progress(Mutex::new((0, Instant::now())))
    }

    pub fn tick(&self) -> Option<usize> {
        let mut s = self.0.lock().unwrap();
        s.0 += 1;
        if s.0 % 100 != 0 && s.1.elapsed() < Duration::from_millis(200) {
            return None;
        }
        s.1 = Instant::now();
        Some(s.0)
    }

    pub fn count(&self) -> usize {
        self.0.lock().unwrap().0
    }
}

fn open_tagged(p: &Path, cover_art: bool) -> Option<TaggedFile> {
    let opts = ParseOptions::new().read_cover_art(cover_art);
    if let Some(t) = Probe::open(p).ok().and_then(|pr| pr.options(opts).read().ok()) {
        return Some(t);
    }
    read_flac_after_id3(p, opts)
}

fn read_flac_after_id3(p: &Path, opts: ParseOptions) -> Option<TaggedFile> {
    let data = std::fs::read(p).ok()?;
    let pos = flac_marker_offset(&data)?;
    Probe::new(Cursor::new(&data[pos..]))
        .set_file_type(FileType::Flac)
        .options(opts)
        .read()
        .ok()
}

fn flac_marker_offset(data: &[u8]) -> Option<usize> {
    if data.starts_with(b"fLaC") {
        return Some(0);
    }
    if data.len() > 10 && &data[0..3] == b"ID3" {
        let sz = ((data[6] as usize & 0x7f) << 21)
            | ((data[7] as usize & 0x7f) << 14)
            | ((data[8] as usize & 0x7f) << 7)
            | (data[9] as usize & 0x7f);
        let footer = if data[5] & 0x10 != 0 { 10 } else { 0 };
        let off = 10 + sz + footer;
        if off + 4 <= data.len() && &data[off..off + 4] == b"fLaC" {
            return Some(off);
        }
    }
    data.windows(4).take(4_000_000).position(|w| w == b"fLaC")
}

fn read_track(p: &Path, ext: &str) -> (Track, bool) {
    let path = p.to_string_lossy().to_string();
    let stem = p
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_string();
    let codec = match ext {
        "m4a" | "alac" => mp4_codec_name(mp4_codec(p)).to_string(),
        _ => codec_of(ext),
    };
    let lossless = matches!(
        codec.as_str(),
        "FLAC" | "ALAC" | "WAV" | "APE" | "DSD" | "AIFF"
    );

    let tagged = match open_tagged(p, false) {
        Some(t) => t,
        None => {
            let track = Track {
                path,
                title: stem,
                artist: String::new(),
                album: String::new(),
                duration_ms: 0,
                sample_rate: 0,
                bit_depth: 0,
                channels: 0,
                hires: false,
                badge: codec.clone(),
                codec,
                lossless,
            };
            return (track, false);
        }
    };

    let props = tagged.properties();
    let tag = tagged.primary_tag().or_else(|| tagged.first_tag());
    let title = tag
        .and_then(|t| t.title().map(|s| s.to_string()))
        .filter(|s| !s.is_empty())
        .unwrap_or(stem);
    let artist = tag
        .and_then(|t| t.artist().map(|s| s.to_string()))
        .unwrap_or_default();
    let album = tag
        .and_then(|t| t.album().map(|s| s.to_string()))
        .unwrap_or_default();
    let dur = props.duration().as_millis() as u64;
    let sr = props.sample_rate().unwrap_or(0);
    let bd = props.bit_depth().unwrap_or(0);
    let ch = props.channels().unwrap_or(0);
    let hires = lossless && (sr > 48_000 || bd > 16 || codec == "DSD");
    let badge = make_badge(&codec, sr, bd);
    let ok = codec != "M4A";

    let track = Track {
        path,
        title,
        artist,
        album,
        duration_ms: dur,
        codec,
        sample_rate: sr,
        bit_depth: bd,
        channels: ch,
        lossless,
        hires,
        badge,
    };
    (track, ok)
}

pub fn cover(path: &str) -> Option<String> {
    embedded_cover(path).or_else(|| folder_cover(path))
}

pub fn embedded_cover(path: &str) -> Option<String> {
    let tf = open_tagged(Path::new(path), true)?;
    let tag = tf.primary_tag().or_else(|| tf.first_tag())?;
    let pic = tag.pictures().first()?;
    let mime = pic
        .mime_type()
        .map(|m| m.as_str())
        .unwrap_or("image/jpeg");
    let b64 = base64::engine::general_purpose::STANDARD.encode(pic.data());
    Some(format!("data:{};base64,{}", mime, b64))
}

fn folder_cover(path: &str) -> Option<String> {
    const NAMES: &[&str] = &["cover", "folder", "front", "albumart", "album", "artwork", "cd"];
    const EXTS: &[&str] = &["jpg", "jpeg", "png", "webp", "bmp"];
    let dir = Path::new(path).parent()?;
    let mut fallback: Option<std::path::PathBuf> = None;
    for entry in std::fs::read_dir(dir).ok()?.filter_map(|e| e.ok()) {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        if !EXTS.contains(&ext_of(&p).as_str()) {
            continue;
        }
        let stem = p
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        if NAMES.iter().any(|n| stem == *n || stem.starts_with(n)) {
            return encode_image(&p);
        }
        if fallback.is_none() {
            fallback = Some(p);
        }
    }
    fallback.as_deref().and_then(encode_image)
}

fn encode_image(p: &Path) -> Option<String> {
    let mime = match ext_of(p).as_str() {
        "png" => "image/png",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        _ => "image/jpeg",
    };
    let data = std::fs::read(p).ok()?;
    let b64 = base64::engine::general_purpose::STANDARD.encode(&data);
    Some(format!("data:{};base64,{}", mime, b64))
}

pub fn lyrics(path: &str) -> Option<String> {
    let tf = open_tagged(Path::new(path), false)?;
    let tag = tf.primary_tag().or_else(|| tf.first_tag())?;
    tag.get_string(&ItemKey::Lyrics)
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty())
}

fn mp4_codec(p: &Path) -> Option<Mp4Codec> {
    let mut f = std::fs::File::open(p).ok()?;
    let opts = ParseOptions::new().read_tags(false);
    Some(*Mp4File::read_from(&mut f, opts).ok()?.properties().codec())
}

fn mp4_codec_name(codec: Option<Mp4Codec>) -> &'static str {
    match codec {
        Some(Mp4Codec::AAC) => "AAC",
        Some(Mp4Codec::ALAC) => "ALAC",
        Some(Mp4Codec::FLAC) => "FLAC",
        Some(Mp4Codec::MP3) => "MP3",
        _ => "M4A",
    }
}

fn codec_of(ext: &str) -> String {
    match ext {
        "flac" => "FLAC",
        "dsf" | "dff" => "DSD",
        "wav" => "WAV",
        "aiff" | "aif" => "AIFF",
        "ape" => "APE",
        "mp3" => "MP3",
        "aac" => "AAC",
        "ogg" => "OGG",
        "opus" => "OPUS",
        "wma" => "WMA",
        e => return e.to_uppercase(),
    }
    .to_string()
}

fn make_badge(codec: &str, sr: u32, bd: u8) -> String {
    if codec == "DSD" {
        return "DSD".to_string();
    }
    let rate = if sr > 0 && sr % 1000 == 0 {
        format!("{}kHz", sr / 1000)
    } else if sr > 0 {
        format!("{:.1}kHz", sr as f64 / 1000.0)
    } else {
        String::new()
    };
    let mut s = codec.to_string();
    if !rate.is_empty() {
        s.push(' ');
        s.push_str(&rate);
    }
    if bd > 0 && (codec == "FLAC" || codec == "ALAC" || codec == "WAV" || codec == "AIFF") {
        s.push_str(&format!("/{}", bd));
    }
    s
}

#[cfg(test)]
mod cancel_tests {
    use super::*;

    #[test]
    fn scan_until_stops_when_flag_set() {
        assert!(scan_until(env!("CARGO_MANIFEST_DIR"), &AtomicBool::new(true), &|| {}).0.is_empty());
    }

    #[test]
    fn keep_or_delete_judgement() {
        let root = crate::test_util::TempDir::new("keepdel");
        let dir = root.path().to_string_lossy().to_string();
        let gone = root.path().join("gone.flac");
        assert!(scan_until(&dir, &AtomicBool::new(false), &|| {}).1.is_empty());
        assert!(file_deleted(&gone));
        let offline = root.path().join("offline");
        let offline_s = offline.to_string_lossy().to_string();
        assert_eq!(scan_until(&offline_s, &AtomicBool::new(false), &|| {}).1.last(), Some(&offline_s));
        assert!(!file_deleted(&offline.join("a.flac")));
    }

    #[test]
    fn mp4_codec_decides_name_not_extension() {
        assert_eq!(mp4_codec_name(Some(Mp4Codec::AAC)), "AAC");
        assert_eq!(mp4_codec_name(Some(Mp4Codec::ALAC)), "ALAC");
        assert_eq!(mp4_codec_name(Some(Mp4Codec::Unknown)), "M4A");
        assert_eq!(mp4_codec_name(None), "M4A");
        let root = crate::test_util::TempDir::new("badm4a");
        let bad = root.path().join("bad.m4a");
        std::fs::write(&bad, b"not an mp4").unwrap();
        let t = read_one(&bad).unwrap();
        assert_eq!((t.codec.as_str(), t.lossless, t.hires), ("M4A", false, false));
    }

    #[test]
    fn progress_ticks_every_100_tracks() {
        let p = Progress::new();
        let ticks: Vec<usize> = (0..250).filter_map(|_| p.tick()).collect();
        assert!(ticks.contains(&100) && ticks.contains(&200));
        assert_eq!(p.count(), 250);
    }
}

