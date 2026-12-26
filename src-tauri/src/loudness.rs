use crate::decode;
use crate::scan_cache::{stamp, Stamp};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Condvar, Mutex, MutexGuard, Once, OnceLock};

const VERSION: u32 = 1;
pub const TARGET_LUFS: f32 = -18.0;

pub type Loud = (f32, f32);

#[derive(Serialize, Deserialize)]
struct Entry {
    mtime: u64,
    size: u64,
    loud: Option<Loud>,
}

type Map = HashMap<String, Entry>;

#[derive(Deserialize)]
struct FileData {
    version: u32,
    entries: Map,
}

struct State {
    cache: Map,
    failed: HashSet<(String, Stamp)>,
}

struct Want {
    ver: u64,
    mode: u8,
    paths: [Option<PathBuf>; 2],
}

static FILE: OnceLock<PathBuf> = OnceLock::new();
static WANT: Mutex<Want> = Mutex::new(Want { ver: 0, mode: 0, paths: [None, None] });
static WAKE: Condvar = Condvar::new();
static DONE: AtomicU64 = AtomicU64::new(0);

pub fn init(file: PathBuf) {
    let _ = FILE.set(file);
}

fn state() -> MutexGuard<'static, State> {
    static STATE: OnceLock<Mutex<State>> = OnceLock::new();
    STATE
        .get_or_init(|| {
            let cache = FILE.get().map_or_else(Map::new, |f| load(f));
            Mutex::new(State { cache, failed: HashSet::new() })
        })
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

fn load(file: &Path) -> Map {
    std::fs::read(file)
        .ok()
        .and_then(|b| serde_json::from_slice::<FileData>(&b).ok())
        .filter(|d| d.version == VERSION)
        .map(|d| d.entries)
        .unwrap_or_default()
}

fn stamp_of(path: &Path) -> Option<Stamp> {
    stamp(&std::fs::metadata(path).ok()?)
}

fn hit<'a>(cache: &'a Map, key: &str, now: Stamp) -> Option<&'a Entry> {
    cache.get(key).filter(|e| (e.mtime, e.size) == now)
}

pub fn lookup(path: &Path) -> Option<Loud> {
    let now = stamp_of(path)?;
    hit(&state().cache, &path.to_string_lossy(), now)?.loud
}

pub fn done_count() -> u64 {
    DONE.load(Ordering::SeqCst)
}

fn want_lock() -> MutexGuard<'static, Want> {
    WANT.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn want(mode: u8, paths: [Option<&Path>; 2]) {
    let paths = if mode == 0 { [None, None] } else { paths };
    let mut w = want_lock();
    if w.mode == mode && w.paths.iter().map(Option::as_deref).eq(paths) {
        return;
    }
    w.mode = mode;
    w.paths = paths.map(|p| p.map(Path::to_path_buf));
    w.ver += 1;
    drop(w);
    if mode != 0 {
        static WORKER: Once = Once::new();
        WORKER.call_once(|| {
            let _ = std::thread::Builder::new().name("loudness".into()).spawn(worker);
        });
    }
    WAKE.notify_one();
}

fn wanted(path: &Path) -> bool {
    want_lock().paths.iter().flatten().any(|p| p == path)
}

fn worker() {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::System::Threading::{GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_LOWEST};
        let _ = SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_LOWEST);
    }
    let mut seen = 0;
    loop {
        let (mode, paths) = {
            let mut w = want_lock();
            while w.ver == seen {
                w = WAKE.wait(w).unwrap_or_else(|e| e.into_inner());
            }
            seen = w.ver;
            (w.mode, w.paths.clone())
        };
        for p in paths.iter().flatten() {
            if wanted(p) && crate::audio::tag_gain(p, mode).is_none() {
                measure(p, &|| wanted(p));
            }
        }
    }
}

fn measure(path: &Path, keep: &dyn Fn() -> bool) {
    let Some(before) = stamp_of(path) else { return };
    let key = path.to_string_lossy().into_owned();
    {
        let s = state();
        if hit(&s.cache, &key, before).is_some() || s.failed.contains(&(key.clone(), before)) {
            return;
        }
    }
    let res = catch_unwind(AssertUnwindSafe(|| analyze(path, keep))).unwrap_or(Some(Err(())));
    let Some(res) = res else { return };
    let after = stamp_of(path);
    let mut s = state();
    let loud = match res {
        Ok(loud) if after == Some(before) => loud,
        _ => {
            s.failed.insert((key, before));
            return;
        }
    };
    s.cache.insert(key, Entry { mtime: before.0, size: before.1, loud });
    let data = FILE.get().map(|_| serde_json::json!({ "version": VERSION, "entries": &s.cache }));
    drop(s);
    if let (Some(file), Some(data)) = (FILE.get(), data) {
        crate::write_json_atomic(file, &data);
    }
    DONE.fetch_add(1, Ordering::SeqCst);
}

fn analyze(path: &Path, keep: &dyn Fn() -> bool) -> Option<Result<Option<Loud>, ()>> {
    let Some((rate, channels, dur, mut next)) = decode::packets(path) else {
        return Some(Err(()));
    };
    let mut meter = Meter::new(rate, channels);
    let (mut buf, mut samples) = (Vec::new(), 0usize);
    loop {
        if !keep() {
            return None;
        }
        buf.clear();
        if !next(&mut buf) {
            break;
        }
        samples += buf.len();
        meter.push(&buf);
    }
    let frames = (samples / channels.max(1) as usize) as f64;
    let short = dur.is_some_and(|d| frames < d.as_secs_f64() * rate as f64 * 0.9);
    Some(if samples == 0 || short { Err(()) } else { Ok(meter.finish()) })
}

#[derive(Clone, Copy)]
struct Biquad {
    b: [f64; 3],
    a: [f64; 2],
}

fn k_filters(rate: u32) -> [Biquad; 2] {
    let warp = |f0: f64| (std::f64::consts::PI * f0 / rate as f64).tan();
    let (k, q) = (warp(1681.974450955533), 0.7071752369554196);
    let vh = 10f64.powf(3.999843853973347 / 20.0);
    let vb = vh.powf(0.4996667741545416);
    let a0 = 1.0 + k / q + k * k;
    let shelf = Biquad {
        b: [(vh + vb * k / q + k * k) / a0, 2.0 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0],
        a: [2.0 * (k * k - 1.0) / a0, (1.0 - k / q + k * k) / a0],
    };
    let (k, q) = (warp(38.13547087602444), 0.5003270373238773);
    let a0 = 1.0 + k / q + k * k;
    let highpass = Biquad {
        b: [1.0, -2.0, 1.0],
        a: [2.0 * (k * k - 1.0) / a0, (1.0 - k / q + k * k) / a0],
    };
    [shelf, highpass]
}

fn lufs(energy: f64) -> f64 {
    -0.691 + 10.0 * energy.log10()
}

struct Meter {
    filters: [Biquad; 2],
    weights: Vec<f64>,
    z: Vec<[[f64; 2]; 2]>,
    hop: usize,
    n: usize,
    sum: f64,
    segs: Vec<f64>,
    peak: f32,
}

impl Meter {
    fn new(rate: u32, channels: u16) -> Meter {
        let weights = match channels {
            6 => vec![1.0, 1.0, 1.0, 0.0, 1.41, 1.41],
            5 => vec![1.0, 1.0, 1.0, 1.41, 1.41],
            n => vec![1.0; n.max(1) as usize],
        };
        Meter {
            filters: k_filters(rate),
            z: vec![Default::default(); weights.len()],
            weights,
            hop: (rate / 10).max(1) as usize,
            n: 0,
            sum: 0.0,
            segs: Vec::new(),
            peak: 0.0,
        }
    }

    fn push(&mut self, samples: &[f32]) {
        for frame in samples.chunks_exact(self.weights.len()) {
            for ((&x, z), g) in frame.iter().zip(&mut self.z).zip(&self.weights) {
                if x.abs() > self.peak && x.is_finite() {
                    self.peak = x.abs();
                }
                let mut v = x as f64;
                for (f, z) in self.filters.iter().zip(z) {
                    let y = f.b[0] * v + z[0];
                    z[0] = f.b[1] * v - f.a[0] * y + z[1];
                    z[1] = f.b[2] * v - f.a[1] * y;
                    v = y;
                }
                self.sum += g * v * v;
            }
            self.n += 1;
            if self.n == self.hop {
                self.segs.push(self.sum);
                (self.n, self.sum) = (0, 0.0);
            }
        }
    }

    fn finish(self) -> Option<Loud> {
        let size = (4 * self.hop) as f64;
        let blocks: Vec<f64> = self
            .segs
            .windows(4)
            .map(|w| w.iter().sum::<f64>() / size)
            .filter(|&e| lufs(e) > -70.0)
            .collect();
        let mean = |v: &[f64]| v.iter().sum::<f64>() / v.len() as f64;
        let gate = mean(&blocks) * 0.1;
        let kept: Vec<f64> = blocks.into_iter().filter(|&e| e > gate).collect();
        let l = lufs(mean(&kept)) as f32;
        l.is_finite().then_some((l, self.peak))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::{replaygain, rg_linear};
    use crate::test_util::TempDir;
    use std::time::{Duration, Instant};

    fn tone(rate: u32, channels: usize, parts: &[(f64, f64)]) -> Vec<f32> {
        let mut out = Vec::new();
        let mut i = 0u64;
        for &(secs, db) in parts {
            let amp = 10f64.powf(db / 20.0);
            for _ in 0..(secs * rate as f64) as usize {
                let v = (amp * (std::f64::consts::TAU * 997.0 * i as f64 / rate as f64).sin()) as f32;
                out.extend(std::iter::repeat(v).take(channels));
                i += 1;
            }
        }
        out
    }

    fn run(rate: u32, channels: u16, parts: &[(f64, f64)]) -> Option<f32> {
        let mut m = Meter::new(rate, channels);
        m.push(&tone(rate, channels as usize, parts));
        m.finish().map(|l| l.0)
    }

    fn near(got: Option<f32>, want: f32) {
        assert!(got.is_some_and(|g| (g - want).abs() <= 0.1), "{got:?} != {want}");
    }

    #[test]
    fn k_filters_match_bs1770_at_48k() {
        let [s, h] = k_filters(48000);
        let got = [s.b[0], s.b[1], s.b[2], s.a[0], s.a[1], h.a[0], h.a[1]];
        let want = [
            1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241,
            0.73248077421585, -1.99004745483398, 0.99007225036621,
        ];
        assert!(got.iter().zip(want).all(|(g, w)| (g - w).abs() < 1e-9), "{got:?}");
    }

    #[test]
    fn sine_levels_at_common_rates() {
        for rate in [44100, 48000, 96000] {
            near(run(rate, 1, &[(5.0, 0.0)]), -3.01);
            near(run(rate, 2, &[(5.0, 0.0)]), 0.0);
            near(run(rate, 2, &[(5.0, -23.0)]), -23.0);
        }
    }

    #[test]
    fn gates_silence_and_quiet_parts() {
        let silent = -200.0;
        near(run(48000, 2, &[(10.0, silent), (10.0, -23.0)]), -23.0);
        near(run(48000, 2, &[(10.0, -23.0), (10.0, -50.0)]), -23.0);
        assert_eq!(run(48000, 2, &[(5.0, silent)]), None);
        assert_eq!(run(48000, 2, &[(0.39, 0.0)]), None);
        assert!(run(48000, 2, &[(0.4, 0.0)]).is_some());
    }

    #[test]
    fn gain_targets_minus_18_with_peak_guard() {
        let gain = |lufs: f32, peak: f32| rg_linear(TARGET_LUFS - lufs, Some(peak));
        assert!((gain(-12.0, 0.5) - 10f32.powf(-0.3)).abs() < 1e-6);
        assert_eq!(gain(-24.0, 0.8), 1.25);
        assert_eq!(gain(-60.0, 0.01), 4.0);
        assert_eq!(gain(20.0, 1.0), 0.03);
    }

    fn wav(path: &Path, secs: f64, db: f64) {
        let data: Vec<u8> = tone(8000, 1, &[(secs, db)])
            .iter()
            .flat_map(|&v| ((v * 32767.0) as i16).to_le_bytes())
            .collect();
        let mut b = b"RIFF".to_vec();
        b.extend((36 + data.len() as u32).to_le_bytes());
        b.extend(b"WAVEfmt ");
        for v in [16u32, 0x0001_0001, 8000, 16000, 0x0010_0002] {
            b.extend(v.to_le_bytes());
        }
        b.extend(b"data");
        b.extend((data.len() as u32).to_le_bytes());
        b.extend(data);
        std::fs::write(path, b).unwrap();
    }

    #[test]
    fn worker_measures_untagged_only_and_cache_follows_the_file() {
        use lofty::tag::{ItemKey, Tag, TagExt, TagType};
        let dir = TempDir::new("loud");
        let (tagged, plain) = (dir.path().join("tagged.wav"), dir.path().join("plain.wav"));
        wav(&tagged, 2.0, -6.0);
        wav(&plain, 2.0, -6.0);
        let mut tag = Tag::new(TagType::Id3v2);
        tag.insert_text(ItemKey::ReplayGainTrackGain, "-6.00 dB".into());
        tag.save_to_path(&tagged, Default::default()).unwrap();
        assert!(crate::audio::tag_gain(&tagged, 1).is_some());
        assert_eq!(replaygain(&plain, 1), 1.0);

        let t = Instant::now();
        while lookup(&plain).is_none() {
            want(1, [Some(&tagged), Some(&plain)]);
            assert!(t.elapsed() < Duration::from_secs(30), "worker stuck");
            std::thread::sleep(Duration::from_millis(5));
        }
        want(0, [Some(&tagged), Some(&plain)]);
        assert!(!wanted(&plain));
        assert!(!state().cache.contains_key(&*tagged.to_string_lossy()));
        let (l, peak) = lookup(&plain).unwrap();
        near(Some(l), -9.0);
        assert!((peak - 0.501).abs() < 0.01);
        assert_eq!(replaygain(&plain, 1), rg_linear(TARGET_LUFS - l, Some(peak)));
        assert_eq!(replaygain(&plain, 0), 1.0);

        let f = std::fs::File::options().write(true).open(&plain).unwrap();
        f.set_modified(std::time::UNIX_EPOCH + Duration::from_secs(1)).unwrap();
        drop(f);
        assert_eq!(lookup(&plain), None);
        wav(&plain, 3.0, -6.0);
        assert_eq!(lookup(&plain), None);
    }

    #[test]
    fn truncated_bad_or_aborted_is_not_cached() {
        let dir = TempDir::new("loudbad");
        let (cut, junk, ok) = (dir.path().join("cut.wav"), dir.path().join("junk.wav"), dir.path().join("ok.wav"));
        wav(&cut, 10.0, -6.0);
        let f = std::fs::File::options().write(true).open(&cut).unwrap();
        f.set_len(44 + 2 * 16000).unwrap();
        drop(f);
        std::fs::write(&junk, b"not audio").unwrap();
        wav(&ok, 2.0, -6.0);
        let entry = |p: &Path| {
            let key = p.to_string_lossy().into_owned();
            let s = state();
            (s.cache.contains_key(&key), s.failed.contains(&(key, stamp_of(p).unwrap())))
        };
        for p in [&cut, &junk] {
            measure(p, &|| true);
            assert_eq!(entry(p), (false, true), "{p:?}");
        }
        measure(&ok, &|| false);
        assert_eq!(entry(&ok), (false, false));
        measure(&ok, &|| true);
        assert_eq!(entry(&ok), (true, false));
    }

    #[test]
    fn corrupt_or_old_cache_file_is_empty() {
        let dir = TempDir::new("loudfile");
        let file = dir.path().join("loudness.json");
        let write = |s: &str| std::fs::write(&file, s).unwrap();
        write(r#"{"version":1,"entries":{"a":{"mtime":1,"size":2,"loud":[-9.0,0.5]},"b":{"mtime":1,"size":2,"loud":null}}}"#);
        assert_eq!(load(&file)["a"].loud, Some((-9.0, 0.5)));
        assert_eq!(load(&file)["b"].loud, None);
        write(r#"{"version":0,"entries":{}}"#);
        assert!(load(&file).is_empty());
        write(r#"{"version":1,"entr"#);
        assert!(load(&file).is_empty());
    }
}
