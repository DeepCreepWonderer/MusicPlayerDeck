use crate::decode::AudioSource;
use crate::loudness;
use crate::gapless::{GaplessChain, NextSlot, Prepared, Switches};
use crate::resample::{self, Resampler};
use crate::spectrum::SpectrumTap;
use crate::wasapi_out::ExclusiveSink;
use lofty::config::ParseOptions;
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::probe::Probe;
use lofty::tag::ItemKey;
use rodio::cpal::traits::{DeviceTrait, HostTrait};
use rodio::cpal::Device;
use rodio::source::SeekError;
use crate::outstream::PausableOut;
use crate::ramp::{FADE_MS, IDLE_STOP_MS};
use rodio::{Sink, Source};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const NBANDS: usize = 10;
const FREQS: [f32; NBANDS] = [
    31.0, 62.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0,
];
const EQ_Q: f32 = 1.41;

#[derive(Clone, serde::Serialize, serde::Deserialize)]
pub struct PFilter {
    pub kind: String,
    pub freq: f32,
    pub gain: f32,
    pub q: f32,
}

#[derive(Clone)]
pub struct EqParams {
    pub gains: [f32; NBANDS],
    pub balance: f32,
    pub profile: Vec<PFilter>,
    pub preamp_db: f32,
    pub version: Arc<AtomicU64>,
}
impl Default for EqParams {
    fn default() -> Self {
        EqParams {
            gains: [0.0; NBANDS],
            balance: 50.0,
            profile: Vec::new(),
            preamp_db: 0.0,
            version: Arc::default(),
        }
    }
}
impl EqParams {
    fn flat(&self) -> bool {
        self.balance == 50.0
            && self.gains.iter().all(|g| g.abs() < 0.01)
            && self.profile.is_empty()
    }
}

fn update_eq(eq: &Mutex<EqParams>, f: impl FnOnce(&mut EqParams)) {
    let mut p = eq.lock().unwrap_or_else(|e| e.into_inner());
    f(&mut p);
    p.version.fetch_add(1, Ordering::Release);
}

#[derive(Clone, Copy, Default)]
struct Biquad {
    b0: f64,
    b1: f64,
    b2: f64,
    a1: f64,
    a2: f64,
    x1: f64,
    x2: f64,
    y1: f64,
    y2: f64,
}
impl Biquad {
    fn clear(&mut self) {
        (self.x1, self.x2, self.y1, self.y2) = (0.0, 0.0, 0.0, 0.0);
    }
    fn copy_state(&mut self, o: &Biquad) {
        (self.x1, self.x2, self.y1, self.y2) = (o.x1, o.x2, o.y1, o.y2);
    }
    fn power(&self, phi: f64) -> f64 {
        let f = |c0: f64, c1: f64, c2: f64| {
            (c0 + c1 + c2).powi(2) - 4.0 * (c0 * c1 + 4.0 * c0 * c2 + c1 * c2) * phi
                + 16.0 * c0 * c2 * phi * phi
        };
        f(self.b0, self.b1, self.b2) / f(1.0, self.a1, self.a2)
    }
    fn set_peaking(&mut self, f0: f64, fs: f64, gain_db: f64, q: f64) {
        if f0 >= fs * 0.5 || gain_db.abs() < 0.01 {
            self.b0 = 1.0;
            self.b1 = 0.0;
            self.b2 = 0.0;
            self.a1 = 0.0;
            self.a2 = 0.0;
            return;
        }
        let a = 10f64.powf(gain_db / 40.0);
        let w0 = 2.0 * std::f64::consts::PI * f0 / fs;
        let alpha = w0.sin() / (2.0 * q);
        let cosw = w0.cos();
        let a0 = 1.0 + alpha / a;
        self.b0 = (1.0 + alpha * a) / a0;
        self.b1 = (-2.0 * cosw) / a0;
        self.b2 = (1.0 - alpha * a) / a0;
        self.a1 = (-2.0 * cosw) / a0;
        self.a2 = (1.0 - alpha / a) / a0;
    }
    fn set_filter(&mut self, kind: &str, freq: f64, fs: f64, gain_db: f64, q: f64) {
        let f0 = freq.clamp(10.0, fs * 0.45);
        let a = 10f64.powf(gain_db / 40.0);
        let w0 = 2.0 * std::f64::consts::PI * f0 / fs;
        let cosw = w0.cos();
        let sinw = w0.sin();
        let alpha = sinw / (2.0 * q.max(0.1));
        let sa = a.sqrt();
        let (b0, b1, b2, a0, a1, a2);
        match kind {
            "low_shelf" => {
                let s = 2.0 * sa * alpha;
                b0 = a * ((a + 1.0) - (a - 1.0) * cosw + s);
                b1 = 2.0 * a * ((a - 1.0) - (a + 1.0) * cosw);
                b2 = a * ((a + 1.0) - (a - 1.0) * cosw - s);
                a0 = (a + 1.0) + (a - 1.0) * cosw + s;
                a1 = -2.0 * ((a - 1.0) + (a + 1.0) * cosw);
                a2 = (a + 1.0) + (a - 1.0) * cosw - s;
            }
            "high_shelf" => {
                let s = 2.0 * sa * alpha;
                b0 = a * ((a + 1.0) + (a - 1.0) * cosw + s);
                b1 = -2.0 * a * ((a - 1.0) + (a + 1.0) * cosw);
                b2 = a * ((a + 1.0) + (a - 1.0) * cosw - s);
                a0 = (a + 1.0) - (a - 1.0) * cosw + s;
                a1 = 2.0 * ((a - 1.0) - (a + 1.0) * cosw);
                a2 = (a + 1.0) - (a - 1.0) * cosw - s;
            }
            _ => {
                b0 = 1.0 + alpha * a;
                b1 = -2.0 * cosw;
                b2 = 1.0 - alpha * a;
                a0 = 1.0 + alpha / a;
                a1 = -2.0 * cosw;
                a2 = 1.0 - alpha / a;
            }
        }
        self.b0 = b0 / a0;
        self.b1 = b1 / a0;
        self.b2 = b2 / a0;
        self.a1 = a1 / a0;
        self.a2 = a2 / a0;
    }
    #[inline]
    fn process(&mut self, x: f64) -> f64 {
        let y = self.b0 * x + self.b1 * self.x1 + self.b2 * self.x2 - self.a1 * self.y1
            - self.a2 * self.y2;
        self.x2 = self.x1;
        self.x1 = x;
        self.y2 = self.y1;
        self.y1 = y;
        y
    }
}

struct Chain {
    pass: bool,
    filters: Vec<[Biquad; NBANDS]>,
    pfilters: Vec<Vec<Biquad>>,
    preamp: f64,
    lgain: f64,
    rgain: f64,
}
impl Chain {
    fn new(channels: usize) -> Self {
        Chain {
            pass: true,
            filters: vec![[Biquad::default(); NBANDS]; channels],
            pfilters: vec![Vec::new(); channels],
            preamp: 1.0,
            lgain: 1.0,
            rgain: 1.0,
        }
    }
    fn load(&mut self, p: &EqParams, sample_rate: u32, bypass: bool) {
        self.pass = bypass || p.flat();
        if self.pass {
            return;
        }
        let fs = sample_rate as f64;
        for chan in self.filters.iter_mut() {
            for (i, bq) in chan.iter_mut().enumerate() {
                bq.set_peaking(FREQS[i] as f64, fs, p.gains[i] as f64, EQ_Q as f64);
            }
        }
        for chan in self.pfilters.iter_mut() {
            chan.resize(p.profile.len(), Biquad::default());
            for (bq, f) in chan.iter_mut().zip(&p.profile) {
                bq.set_filter(&f.kind, f.freq as f64, fs, f.gain as f64, f.q as f64);
            }
        }
        let base = if p.profile.is_empty() { 0.0 } else { p.preamp_db as f64 };
        let boost = self.peak_db(p, fs);
        let preamp_db = if base + boost > 1e-6 { -boost - 0.02 } else { base };
        self.preamp = 10f64.powf(preamp_db / 20.0);
        let d = p.balance as f64 - 50.0;
        self.lgain = if d > 0.0 { 1.0 - d / 50.0 } else { 1.0 };
        self.rgain = if d < 0.0 { 1.0 + d / 50.0 } else { 1.0 };
    }
    fn peak_db(&self, p: &EqParams, fs: f64) -> f64 {
        const POINTS: usize = 480;
        let (lo, hi) = (20.0, (fs * 0.49).min(20_000.0));
        let grid = (0..=POINTS).map(|i| lo * (hi / lo).powf(i as f64 / POINTS as f64));
        let centers = FREQS.iter().copied().chain(p.profile.iter().map(|f| f.freq));
        let max = grid
            .chain(centers.map(|f| (f as f64).max(10.0).min(fs * 0.45)))
            .map(|f| {
                let phi = (std::f64::consts::PI * f / fs).sin().powi(2);
                let chain = self.pfilters[0].iter().chain(&self.filters[0]);
                chain.map(|bq| bq.power(phi)).product::<f64>()
            })
            .fold(0.0, f64::max);
        10.0 * max.log10()
    }
    fn clear(&mut self) {
        self.filters.iter_mut().flatten().for_each(Biquad::clear);
        self.pfilters.iter_mut().flatten().for_each(Biquad::clear);
    }
    fn inherit(&mut self, old: &Chain) {
        self.clear();
        if old.pass {
            return;
        }
        for (n, o) in self.filters.iter_mut().flatten().zip(old.filters.iter().flatten()) {
            n.copy_state(o);
        }
        for (n, o) in self.pfilters.iter_mut().zip(&old.pfilters) {
            if n.len() == o.len() {
                n.iter_mut().zip(o).for_each(|(n, o)| n.copy_state(o));
            }
        }
    }
    #[inline]
    fn process(&mut self, s: f32, ch: usize, pregain: f32) -> f32 {
        if self.pass {
            if pregain == 1.0 {
                return s;
            }
            return (s * pregain).clamp(-1.0, 1.0);
        }
        let mut y = s as f64 * pregain as f64;
        for bq in self.pfilters[ch].iter_mut().chain(&mut self.filters[ch]) {
            y = bq.process(y);
        }
        y *= self.preamp;
        if self.filters.len() >= 2 {
            y *= if ch == 0 { self.lgain } else { self.rgain };
        }
        (y as f32).clamp(-1.0, 1.0)
    }
}

struct EqSource<I> {
    inner: I,
    channels: u16,
    sample_rate: u32,
    ch: u16,
    params: Arc<Mutex<EqParams>>,
    version: Arc<AtomicU64>,
    applied: (u64, bool),
    cur: Chain,
    old: Chain,
    fade_left: u32,
    started: bool,
    pregain: f32,
    bypass_flag: Arc<AtomicBool>,
}
impl<I: Source<Item = f32>> EqSource<I> {
    fn new(
        inner: I,
        params: Arc<Mutex<EqParams>>,
        pregain: f32,
        bypass_flag: Arc<AtomicBool>,
    ) -> Self {
        let channels = inner.channels().max(1);
        let sample_rate = inner.sample_rate().max(1);
        let version = params.lock().unwrap_or_else(|e| e.into_inner()).version.clone();
        let mut s = EqSource {
            inner,
            channels,
            sample_rate,
            ch: 0,
            params,
            version,
            applied: (0, false),
            cur: Chain::new(channels as usize),
            old: Chain::new(channels as usize),
            fade_left: 0,
            started: false,
            pregain,
            bypass_flag,
        };
        s.reset();
        s
    }
    fn load(&mut self, bypass: bool) {
        let p = self.params.lock().unwrap_or_else(|e| e.into_inner());
        self.applied = (self.version.load(Ordering::Relaxed), bypass);
        self.cur.load(&p, self.sample_rate, bypass);
    }
    fn reset(&mut self) {
        self.load(self.bypass_flag.load(Ordering::Relaxed));
        self.cur.clear();
        self.fade_left = 0;
        self.started = false;
        self.ch = 0;
    }
    fn poll(&mut self) {
        let first = !std::mem::replace(&mut self.started, true);
        if self.fade_left > 0 {
            return;
        }
        let bypass = self.bypass_flag.load(Ordering::Relaxed);
        if (self.version.load(Ordering::Acquire), bypass) == self.applied {
            return;
        }
        std::mem::swap(&mut self.cur, &mut self.old);
        self.load(bypass);
        self.cur.inherit(&self.old);
        if !first && !(self.cur.pass && self.old.pass) {
            self.fade_left = self.fade_frames();
        }
    }
    fn fade_frames(&self) -> u32 {
        (self.sample_rate / 50).max(1)
    }
}
impl<I: Source<Item = f32>> Iterator for EqSource<I> {
    type Item = f32;
    #[inline]
    fn next(&mut self) -> Option<f32> {
        let s = self.inner.next()?;
        let ch = self.ch as usize;
        if ch == 0 {
            self.poll();
        }
        self.ch = (self.ch + 1) % self.channels;
        let mut y = self.cur.process(s, ch, self.pregain);
        if self.fade_left > 0 {
            let old = self.old.process(s, ch, self.pregain);
            let t = 1.0 - self.fade_left as f32 / (self.fade_frames() + 1) as f32;
            y = old + (y - old) * t;
            if self.ch == 0 {
                self.fade_left -= 1;
            }
        }
        Some(y)
    }
}
impl<I: Source<Item = f32>> Source for EqSource<I> {
    fn current_frame_len(&self) -> Option<usize> {
        self.inner.current_frame_len()
    }
    fn channels(&self) -> u16 {
        self.channels
    }
    fn sample_rate(&self) -> u32 {
        self.sample_rate
    }
    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }
    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.inner.try_seek(pos)?;
        self.reset();
        Ok(())
    }
}

struct FadeSource<I> {
    inner: I,
    channels: u16,
    sample_rate: u32,
    total: Option<u64>,
    pos: u64,
    fade_ms: Arc<AtomicU64>,
    skip_in: bool,
    next_ready: Arc<AtomicBool>,
}
impl<I: Source<Item = f32>> FadeSource<I> {
    fn new(
        inner: I,
        fade_ms: Arc<AtomicU64>,
        is_gapless_transition: bool,
        next_ready: Arc<AtomicBool>,
    ) -> Self {
        let channels = inner.channels().max(1);
        let sample_rate = inner.sample_rate().max(1);
        let total = inner
            .total_duration()
            .map(|d| (d.as_secs_f64() * sample_rate as f64 * channels as f64) as u64);
        FadeSource {
            inner,
            channels,
            sample_rate,
            total,
            pos: 0,
            fade_ms,
            skip_in: is_gapless_transition,
            next_ready,
        }
    }
    #[inline]
    fn fade_samples(&self) -> u64 {
        let ms = self.fade_ms.load(Ordering::Relaxed);
        (ms * self.sample_rate as u64 / 1000) * self.channels as u64
    }
    #[inline]
    fn gain(&self) -> f32 {
        let fs = self.fade_samples();
        if fs == 0 {
            return 1.0;
        }
        let mut g = 1.0f32;
        if self.pos < fs && !self.skip_in {
            g = self.pos as f32 / fs as f32;
        }
        if let Some(total) = self.total {
            let remaining = total.saturating_sub(self.pos);
            if remaining < fs && !self.next_ready.load(Ordering::Relaxed) {
                let go = remaining as f32 / fs as f32;
                if go < g {
                    g = go;
                }
            }
        }
        g
    }
}
impl<I: Source<Item = f32>> Iterator for FadeSource<I> {
    type Item = f32;
    #[inline]
    fn next(&mut self) -> Option<f32> {
        let s = self.inner.next()?;
        let g = self.gain();
        self.pos += 1;
        Some(s * g)
    }
}
impl<I: Source<Item = f32>> Source for FadeSource<I> {
    fn current_frame_len(&self) -> Option<usize> {
        self.inner.current_frame_len()
    }
    fn channels(&self) -> u16 {
        self.channels
    }
    fn sample_rate(&self) -> u32 {
        self.sample_rate
    }
    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }
    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.inner.try_seek(pos)?;
        self.pos =
            (pos.as_secs_f64() * self.sample_rate as f64 * self.channels as f64) as u64;
        Ok(())
    }
}

#[derive(Clone, Default, serde::Serialize)]
pub struct Status {
    pub playing: bool,
    pub pos_ms: u64,
    pub dur_ms: u64,
    pub path: String,
    pub ended: bool,
    pub exclusive: bool,
    pub bit_perfect: bool,
    pub out_desc: String,
    pub play_seq: u64,
    pub gapless_seq: u64,
    pub open_failed: bool,
}

enum Cmd {
    Play(PathBuf, u64, u64, Option<f32>, u64, bool),
    Pause,
    Resume,
    Seek(u64),
    Volume(f32),
    Rebuild,
    QueueNext(u64, Option<(PathBuf, u64)>),
}

fn coalesce(cmds: Vec<Cmd>, mut play_seq: u64) -> Vec<Cmd> {
    let last = cmds
        .iter()
        .enumerate()
        .filter_map(|(i, c)| match c {
            Cmd::Play(_, _, s, ..) if *s >= play_seq => Some((*s, i)),
            _ => None,
        })
        .max()
        .map(|(_, i)| i);
    let mut vol = None;
    let mut out = Vec::new();
    for (i, mut c) in cmds.into_iter().enumerate() {
        match &mut c {
            Cmd::Play(_, _, s, v, ..) => {
                if Some(i) != last {
                    if *s >= play_seq {
                        play_seq = *s;
                        vol = v.or(vol);
                    }
                    continue;
                }
                *v = v.or(vol);
            }
            Cmd::Volume(_) => vol = None,
            Cmd::Seek(_) if last.is_some_and(|l| i < l) => continue,
            Cmd::Seek(_) if matches!(out.last(), Some(Cmd::Seek(_))) => {
                out.pop();
            }
            _ => {}
        }
        out.push(c);
    }
    out
}

fn snap_vol(v: f32) -> f32 {
    if v >= 0.999 {
        1.0
    } else {
        v
    }
}

fn source_bits(path: &str) -> u8 {
    let opts = ParseOptions::new().read_cover_art(false);
    Probe::open(path)
        .ok()
        .and_then(|p| p.options(opts).read().ok())
        .and_then(|t| t.properties().bit_depth())
        .unwrap_or(0)
}

fn keeps_depth(out_desc: &str, src_bits: u8) -> bool {
    src_bits <= 24
        && out_desc
            .split('-')
            .next()
            .and_then(|b| b.parse::<u8>().ok())
            .is_some_and(|b| b >= src_bits)
}

type TrackChain = FadeSource<EqSource<AudioSource>>;

#[derive(Clone)]
struct GaplessCtx {
    slot: Arc<NextSlot<TrackChain>>,
    sw: Arc<Switches>,
    tap: Arc<SpectrumTap>,
    cross: Arc<AtomicBool>,
}

struct QueuedMeta {
    id: u64,
    path: PathBuf,
    dur: u64,
    rg: (u8, f32),
}

pub struct Audio {
    tx: Mutex<Sender<Cmd>>,
    status: Arc<Mutex<Status>>,
    eq: Arc<Mutex<EqParams>>,
    sel: Arc<Mutex<Option<String>>>,
    fade_ms: Arc<AtomicU64>,
    exclusive: Arc<AtomicBool>,
    eq_bypass: Arc<AtomicBool>,
    rg_mode: Arc<AtomicU32>,
    crossfeed: Arc<AtomicBool>,
    tap: Arc<SpectrumTap>,
}

fn default_out_name() -> String {
    rodio::cpal::default_host()
        .default_output_device()
        .and_then(|d| d.name().ok())
        .unwrap_or_default()
}

fn list_output_names() -> Vec<String> {
    rodio::cpal::default_host()
        .output_devices()
        .map(|ds| ds.filter_map(|d| d.name().ok()).collect())
        .unwrap_or_default()
}

fn find_output(name: &str) -> Option<Device> {
    rodio::cpal::default_host()
        .output_devices()
        .ok()?
        .find(|d| d.name().map(|n| n == name).unwrap_or(false))
}

fn target_output(want: &Option<String>) -> String {
    want.clone()
        .filter(|n| find_output(n).is_some())
        .unwrap_or_else(default_out_name)
}

const FOLLOW_RETRY: Duration = Duration::from_secs(5);

fn follow_needed(target: &str, dev: &str, tried: &mut Option<(String, Instant)>, now: Instant) -> bool {
    if target == dev {
        *tried = None;
        return false;
    }
    !target.is_empty()
        && !matches!(tried, Some((t, at)) if t == target && now.duration_since(*at) < FOLLOW_RETRY)
}

fn build_stream(
    sel: &Option<String>,
    autostart: bool,
) -> Option<(PausableOut, String, u32)> {
    let dev = match sel {
        Some(name) => find_output(name)
            .or_else(|| rodio::cpal::default_host().default_output_device()),
        None => rodio::cpal::default_host().default_output_device(),
    };
    if let Some(dev) = dev {
        let name = dev.name().unwrap_or_default();
        let def_rate = dev
            .default_output_config()
            .map(|c| c.sample_rate().0)
            .unwrap_or(0);
        if let Some(s) = PausableOut::open_default(&dev, autostart) {
            return Some((s, name, def_rate));
        }
    }
    let devices = rodio::cpal::default_host().output_devices().ok()?;
    for d in devices {
        if let Some(s) = PausableOut::open_default(&d, autostart) {
            return Some((s, d.name().unwrap_or_default(), 0));
        }
    }
    None
}

enum Started {
    Excl {
        sink: ExclusiveSink,
    },
    Shared {
        stream: PausableOut,
        name: String,
        sink: Sink,
    },
}

fn parse_first_f32(s: &str) -> Option<f32> {
    s.split_whitespace().next()?.parse::<f32>().ok()
}

pub(crate) fn replaygain(path: &Path, mode: u8) -> f32 {
    if mode == 0 {
        return 1.0;
    }
    match tag_gain(path, mode) {
        Some((db, peak)) => rg_linear(db, peak),
        None => loudness::lookup(path).map_or(1.0, |(lufs, peak)| {
            rg_linear(loudness::TARGET_LUFS - lufs, Some(peak))
        }),
    }
}

pub(crate) fn tag_gain(path: &Path, mode: u8) -> Option<(f32, Option<f32>)> {
    let opts = ParseOptions::new().read_cover_art(false);
    let tagged = Probe::open(path).ok()?.options(opts).read().ok()?;
    let tag = tagged.primary_tag().or_else(|| tagged.first_tag())?;
    let g = |k: &ItemKey| tag.get_string(k).and_then(parse_first_f32);
    let (gain_db, peak) = if mode == 2 {
        (
            g(&ItemKey::ReplayGainAlbumGain).or_else(|| g(&ItemKey::ReplayGainTrackGain)),
            g(&ItemKey::ReplayGainAlbumPeak).or_else(|| g(&ItemKey::ReplayGainTrackPeak)),
        )
    } else {
        (
            g(&ItemKey::ReplayGainTrackGain),
            g(&ItemKey::ReplayGainTrackPeak),
        )
    };
    Some((gain_db?, peak))
}

pub(crate) fn rg_linear(gain_db: f32, peak: Option<f32>) -> f32 {
    let mut lin = 10f32.powf(gain_db / 20.0);
    if let Some(pk) = peak {
        if pk > 0.0 && lin * pk > 1.0 {
            lin = 1.0 / pk;
        }
    }
    lin.clamp(0.03, 4.0)
}

fn hold_gain(held: &mut Option<(u8, f32)>, mode: u8, calc: impl FnOnce() -> f32) -> f32 {
    match *held {
        Some((m, g)) if m == mode => g,
        _ => {
            let g = calc();
            *held = Some((mode, g));
            g
        }
    }
}

fn rate_label(rate: u32) -> String {
    if rate == 0 {
        String::new()
    } else if rate % 1000 == 0 {
        format!("{}kHz", rate / 1000)
    } else {
        format!("{:.1}kHz", rate as f64 / 1000.0)
    }
}

enum OpenErr {
    NoDevice,
    BadFile,
}

fn hold_pos(pos: u64, dur: u64) -> u64 {
    if dur > PAUSED_SEEK_GUARD_MS {
        pos.min(dur - PAUSED_SEEK_GUARD_MS)
    } else {
        pos
    }
}

fn held(resume_at: Option<Instant>, starting: bool, now: Instant) -> Option<Instant> {
    if starting { resume_at.map(|_| now) } else { resume_at }
}

fn seek_and_prime(fs: &mut TrackChain, pos_ms: u64) {
    if pos_ms > 0 {
        let _ = fs.try_seek(Duration::from_millis(pos_ms));
    }
    fs.inner.inner.prime();
}

#[allow(clippy::too_many_arguments)]
fn open_track(
    path: &PathBuf,
    pos_ms: u64,
    playing: bool,
    want_excl: bool,
    sel: &Option<String>,
    eq: &Arc<Mutex<EqParams>>,
    fade: &Arc<AtomicU64>,
    ex_vol: &Arc<AtomicU32>,
    vol: f32,
    bypass: &Arc<AtomicBool>,
    pregain: f32,
    gl: &GaplessCtx,
    reuse_shared: Option<(PausableOut, String)>,
    reuse_excl: Option<ExclusiveSink>,
) -> Result<(Started, u64, String), OpenErr> {
    let mut reuse_excl = reuse_excl;
    if want_excl {
        if let Some(src) = AudioSource::open(path) {
            let dur = src.total_duration().map(|d| d.as_millis() as u64).unwrap_or(0);
            let eqs = EqSource::new(src, eq.clone(), pregain, bypass.clone());
            let mut fs = FadeSource::new(eqs, fade.clone(), false, gl.slot.ready_flag());
            seek_and_prime(&mut fs, pos_ms);
            let chain = GaplessChain::new(fs, gl.slot.clone(), gl.sw.clone(), true)
                .with_tap(gl.tap.clone())
                .with_crossfeed(gl.cross.clone());
            if let Some(sink) = reuse_excl.take() {
                sink.replace(Box::new(chain), Duration::ZERO);
                let link = format!("独占 · {}", sink.desc());
                return Ok((Started::Excl { sink }, dur, link));
            }
            if let Some(sink) = ExclusiveSink::open(
                sel,
                Box::new(chain),
                Duration::ZERO,
                ex_vol.clone(),
                !playing,
            ) {
                let link = format!("独占 · {}", sink.desc());
                return Ok((Started::Excl { sink }, dur, link));
            }
        }
    }
    drop(reuse_excl);
    let (stream, name, out_rate) = match reuse_shared {
        Some((s, n)) => {
            let r = s.rate();
            (s, n, r)
        }
        None => build_stream(sel, playing).ok_or(OpenErr::NoDevice)?,
    };
    let src = AudioSource::open(path).ok_or(OpenErr::BadFile)?;
    let dur = src.total_duration().map(|d| d.as_millis() as u64).unwrap_or(0);
    let eqs = EqSource::new(src, eq.clone(), pregain, bypass.clone());
    let mut fs = FadeSource::new(eqs, fade.clone(), false, gl.slot.ready_flag());
    seek_and_prime(&mut fs, pos_ms);
    let chain = GaplessChain::new(fs, gl.slot.clone(), gl.sw.clone(), false)
        .with_tap(gl.tap.clone())
        .with_crossfeed(gl.cross.clone());
    let sink = stream.new_sink(Resampler::new(chain, stream.rate()), vol, !playing);
    if playing {
        stream.set_stopped(false);
        stream.fade_in();
    } else {
        stream.set_stopped(true);
    }
    let rl = rate_label(out_rate);
    let link = if rl.is_empty() {
        "共享混音".to_string()
    } else {
        format!("共享 · {}", rl)
    };
    Ok((Started::Shared { stream, name, sink }, dur, link))
}

const PAUSED_SEEK_GUARD_MS: u64 = 1500;

fn quiet_drop(shared: &mut Option<(PausableOut, Sink)>) {
    if let Some((o, s)) = shared.take() {
        o.fade_out();
        s.stop();
        drop(s);
        drop(o);
    }
}

#[allow(clippy::too_many_arguments)]
fn apply_started(
    res: Result<(Started, u64, String), OpenErr>,
    want: &Option<String>,
    dev_name: &mut String,
    excl: &mut Option<ExclusiveSink>,
    shared: &mut Option<(PausableOut, Sink)>,
    link: &mut String,
    dur_ms: &mut u64,
    tried: &mut Option<(String, Instant)>,
    no_dev: &mut bool,
) -> bool {
    *no_dev = matches!(res, Err(OpenErr::NoDevice));
    if *no_dev {
        dev_name.clear();
        link.clear();
        *tried = Some((target_output(want), Instant::now()));
    }
    let Ok((started, du, l)) = res else {
        return false;
    };
    match started {
        Started::Excl { sink } => {
            *dev_name = target_output(want);
            *excl = Some(sink);
        }
        Started::Shared { stream, name, sink } => {
            let target = target_output(want);
            if name != target {
                *tried = Some((target, Instant::now()));
            }
            *dev_name = name;
            *shared = Some((stream, sink));
        }
    }
    *link = l;
    if du > 0 {
        *dur_ms = du;
    }
    true
}

fn prepare_next(
    path: &PathBuf,
    id: u64,
    eq: &Arc<Mutex<EqParams>>,
    fade: &Arc<AtomicU64>,
    bypass: &Arc<AtomicBool>,
    pregain: f32,
    gl: &GaplessCtx,
    shared_rate: Option<u32>,
) -> Option<u64> {
    let mut src = AudioSource::open(path)?;
    src.prime();
    if let Some(r) = shared_rate {
        resample::table(Source::sample_rate(&src), r);
    }
    let dur = src.total_duration().map(|d| d.as_millis() as u64).unwrap_or(0);
    let eqs = EqSource::new(src, eq.clone(), pregain, bypass.clone());
    let fs = FadeSource::new(eqs, fade.clone(), true, gl.slot.ready_flag());
    gl.slot.set(Prepared { src: fs, id });
    Some(dur)
}

impl Audio {
    pub fn new() -> Self {
        let (tx, rx) = channel::<Cmd>();
        let status = Arc::new(Mutex::new(Status::default()));
        let eq = Arc::new(Mutex::new(EqParams::default()));
        let sel = Arc::new(Mutex::new(None::<String>));
        let fade_ms = Arc::new(AtomicU64::new(0));
        let exclusive = Arc::new(AtomicBool::new(false));
        let ex_vol = Arc::new(AtomicU32::new(0.0f32.to_bits()));
        let eq_bypass = Arc::new(AtomicBool::new(false));
        let rg_mode = Arc::new(AtomicU32::new(0));
        let crossfeed = Arc::new(AtomicBool::new(false));
        let cross_thread = crossfeed.clone();
        let st = status.clone();
        let eq_thread = eq.clone();
        let sel_thread = sel.clone();
        let fade_thread = fade_ms.clone();
        let excl_thread = exclusive.clone();
        let exvol_thread = ex_vol.clone();
        let bypass_thread = eq_bypass.clone();
        let rg_thread = rg_mode.clone();
        let tap = Arc::new(SpectrumTap::default());
        let tap_thread = tap.clone();

        std::thread::spawn(move || {
            let mut shared: Option<(PausableOut, Sink)> = None;
            let mut excl: Option<ExclusiveSink> = None;
            let mut dev_name = default_out_name();
            let mut vol = 0.0f32;
            let mut idle_stop_at: Option<Instant> = None;
            let mut pending_seek: Option<u64> = None;
            let mut seek_fade_at: Option<Instant> = None;
            let mut last_seek: Option<Instant> = None;

            let mut dur_ms = 0u64;
            let mut base_ms = 0u64;
            let mut resume_at: Option<Instant> = None;
            let mut path = String::new();
            let mut depth = (String::new(), 0u8);
            let mut was_empty = true;
            let mut cur_path: Option<PathBuf> = None;
            let mut cur_rg: Option<(u8, f32)> = None;
            let mut seen_loud = loudness::done_count();
            let mut dev_checked_at = Instant::now();
            let mut tried_dev: Option<(String, Instant)> = None;
            let mut link = String::new();
            let gl = GaplessCtx {
                slot: Arc::new(NextSlot::default()),
                sw: Arc::new(Switches::default()),
                tap: tap_thread,
                cross: cross_thread,
            };
            let mut want_next: Option<(PathBuf, u64)> = None;
            let mut held_next: Option<(u64, Option<(PathBuf, u64)>)> = None;
            let mut queued: Vec<QueuedMeta> = Vec::new();
            let mut next_dirty = false;
            let mut seek_dirty_at: Option<Instant> = None;
            let mut next_id = 0u64;
            let mut seen_sw = 0u64;
            let mut play_seq = 0u64;
            let mut gseq = 0u64;
            let mut open_failed = false;
            let mut reopen_shared = false;
            let mut no_dev = false;

            let is_empty = |shared: &Option<(PausableOut, Sink)>,
                            excl: &Option<ExclusiveSink>| {
                if let Some(e) = excl {
                    e.empty()
                } else if let Some((_, s)) = shared {
                    s.empty()
                } else {
                    true
                }
            };
            let is_paused = |shared: &Option<(PausableOut, Sink)>,
                             excl: &Option<ExclusiveSink>| {
                if let Some(e) = excl {
                    e.is_paused()
                } else if let Some((_, s)) = shared {
                    s.is_paused()
                } else {
                    true
                }
            };
            let is_failed = |excl: &Option<ExclusiveSink>| excl.as_ref().map(|e| e.failed()).unwrap_or(false);

            let mut woke_by: Option<Cmd> = None;
            loop {
                let batch: Vec<Cmd> = woke_by.take().into_iter().chain(rx.try_iter()).collect();
                resume_at = held(resume_at, excl.as_ref().is_some_and(|e| e.starting()), Instant::now());
                for cmd in coalesce(batch, play_seq) {
                    match cmd {
                        Cmd::Play(p, d, seq, pv, start_ms, paused) => {
                            if seq < play_seq {
                                continue;
                            }
                            #[cfg(feature = "gapless-probe")]
                            crate::gapless::probe::reset();
                            if let Some(v) = pv {
                                vol = v;
                                exvol_thread.store(v.to_bits(), Ordering::Relaxed);
                            }
                            idle_stop_at = None;
                            pending_seek = None;
                            seek_fade_at = None;
                            reopen_shared = false;
                            let want_dev = { sel_thread.lock().unwrap_or_else(|e| e.into_inner()).clone() };
                            let want_ex = excl_thread.load(Ordering::Relaxed);
                            let reuse_sh = if !paused
                                && !want_ex
                                && excl.is_none()
                                && dev_name == target_output(&want_dev)
                                && shared.as_ref().map_or(false, |(o, _)| !o.dead())
                            {
                                shared.take()
                            } else {
                                None
                            };
                            let reuse_ex = if !paused
                                && want_ex
                                && dev_name == target_output(&want_dev)
                                && excl.as_ref().map(|e| !e.failed()).unwrap_or(false)
                            {
                                excl.take()
                            } else {
                                None
                            };
                            quiet_drop(&mut shared);
                            excl = None;
                            let reuse_sh = reuse_sh.map(|(o, s)| {
                                o.fade_out();
                                s.stop();
                                drop(s);
                                if !o.is_stopped() {
                                    std::thread::sleep(Duration::from_millis(10));
                                }
                                (o, dev_name.clone())
                            });
                            gl.slot.clear();
                            queued.clear();
                            want_next = None;
                            next_dirty = false;
                            seek_dirty_at = None;
                            play_seq = seq;
                            gseq = 0;
                            seen_sw = gl.sw.count();
                            dur_ms = d;
                            let want = { sel_thread.lock().unwrap_or_else(|e| e.into_inner()).clone() };
                            let want_excl = excl_thread.load(Ordering::Relaxed);
                            let rgm = rg_thread.load(Ordering::Relaxed) as u8;
                            link.clear();
                            cur_rg = None;
                            let gain = hold_gain(&mut cur_rg, rgm, || replaygain(&p, rgm));
                            let res = open_track(
                                &p, start_ms, !paused, want_excl, &want, &eq_thread, &fade_thread,
                                &exvol_thread, vol, &bypass_thread, gain, &gl, reuse_sh, reuse_ex,
                            );
                            open_failed = !apply_started(
                                res, &want, &mut dev_name, &mut excl, &mut shared, &mut link,
                                &mut dur_ms, &mut tried_dev, &mut no_dev,
                            ) && !no_dev;
                            path = p.to_string_lossy().to_string();
                            cur_path = Some(p);
                            base_ms = start_ms;
                            resume_at = if paused { None } else { Some(Instant::now()) };
                            was_empty = false;
                        }
                        Cmd::Pause => {
                            if let Some(e) = &excl {
                                let unheard = e.unheard();
                                e.pause();
                                if let Some(t) = resume_at.take().filter(|_| !unheard) {
                                    base_ms += t.elapsed().as_millis() as u64 + FADE_MS;
                                }
                            } else if let Some((o, s)) = &shared {
                                if !s.is_paused() {
                                    seek_fade_at = None;
                                    o.fade_out();
                                    s.pause();
                                    if let Some(t) = resume_at.take() {
                                        base_ms += t.elapsed().as_millis() as u64;
                                    }
                                    o.flush();
                                    idle_stop_at =
                                        Some(Instant::now() + Duration::from_millis(IDLE_STOP_MS));
                                }
                            } else if let Some(t) = resume_at.take() {
                                base_ms += t.elapsed().as_millis() as u64;
                            }
                        }
                        Cmd::Resume => {
                            if no_dev {
                                resume_at = Some(Instant::now());
                                reopen_shared = true;
                            } else if resume_at.is_none() && !is_empty(&shared, &excl) {
                                if let Some(e) = &excl {
                                    e.resume();
                                } else if let Some((o, s)) = &shared {
                                    idle_stop_at = None;
                                    o.set_stopped(false);
                                    if pending_seek.take().is_some() {
                                        if o.pulling() {
                                            let _ = s.try_seek(Duration::from_millis(base_ms));
                                        } else {
                                            reopen_shared = true;
                                        }
                                    }
                                    s.play();
                                    o.fade_in();
                                }
                                resume_at = Some(Instant::now());
                            }
                        }
                        Cmd::Seek(ms) => {
                            let ms = if is_paused(&shared, &excl) && dur_ms > PAUSED_SEEK_GUARD_MS {
                                ms.min(dur_ms - PAUSED_SEEK_GUARD_MS)
                            } else {
                                ms
                            };
                            if let Some(e) = &excl {
                                e.seek(Duration::from_millis(ms));
                            } else if let Some((o, s)) = &shared {
                                if s.is_paused() {
                                    if o.is_stopped() {
                                        pending_seek = Some(ms);
                                    } else if o.pulling() {
                                        let _ = s.try_seek(Duration::from_millis(ms));
                                    } else {
                                        reopen_shared = true;
                                    }
                                } else {
                                    let dragging = last_seek
                                        .map(|t| t.elapsed() < Duration::from_millis(250))
                                        .unwrap_or(false);
                                    if !dragging {
                                        o.fade_out();
                                    }
                                    if o.pulling() {
                                        let _ = s.try_seek(Duration::from_millis(ms));
                                    } else {
                                        reopen_shared = true;
                                    }
                                    seek_fade_at = Some(Instant::now() + Duration::from_millis(120));
                                }
                            }
                            last_seek = Some(Instant::now());
                            base_ms = ms;
                            resume_at = if is_paused(&shared, &excl) {
                                None
                            } else {
                                Some(Instant::now())
                            };
                            seek_dirty_at = Some(Instant::now() + Duration::from_millis(300));
                        }
                        Cmd::Volume(v) => {
                            vol = v;
                            exvol_thread.store(v.to_bits(), Ordering::Relaxed);
                            if let Some((_, s)) = &shared {
                                s.set_volume(v);
                            }
                        }
                        Cmd::Rebuild => {
                            if let (Some(p), false) = (cur_path.clone(), was_empty) {
                                let pos = base_ms + resume_at.map_or(0, |t| t.elapsed().as_millis() as u64);
                                let was_playing = resume_at.is_some();
                                let want = { sel_thread.lock().unwrap_or_else(|e| e.into_inner()).clone() };
                                let want_excl = excl_thread.load(Ordering::Relaxed);
                                let rgm = rg_thread.load(Ordering::Relaxed) as u8;
                                idle_stop_at = None;
                                pending_seek = None;
                                seek_fade_at = None;
                                reopen_shared = false;
                                quiet_drop(&mut shared);
                                excl = None;
                                seen_sw = gl.sw.count();
                                next_dirty = true;
                                link.clear();
                                let gain = hold_gain(&mut cur_rg, rgm, || replaygain(&p, rgm));
                                let res = open_track(
                                    &p, pos, was_playing, want_excl, &want, &eq_thread,
                                    &fade_thread, &exvol_thread, vol, &bypass_thread, gain, &gl,
                                    None, None,
                                );
                                apply_started(
                                    res, &want, &mut dev_name, &mut excl, &mut shared, &mut link,
                                    &mut dur_ms, &mut tried_dev, &mut no_dev,
                                );
                                (base_ms, resume_at) = (pos, was_playing.then(Instant::now));
                            }
                        }
                        Cmd::QueueNext(seq, np) => {
                            if seq >= play_seq {
                                held_next = Some((seq, np));
                            }
                        }
                    }
                }

                if let Some((seq, _)) = &held_next {
                    if *seq < play_seq {
                        held_next = None;
                    } else if *seq == play_seq {
                        match held_next.take().and_then(|(_, np)| np) {
                            None => {
                                want_next = None;
                                gl.slot.clear();
                                queued.clear();
                            }
                            Some((p, d)) => {
                                let same = gl.slot.is_filled()
                                    && want_next.as_ref().map(|(wp, _)| wp == &p).unwrap_or(false);
                                want_next = Some((p, d));
                                if !same {
                                    next_dirty = true;
                                }
                            }
                        }
                    }
                }

                let now_sw = gl.sw.count();
                if now_sw != seen_sw {
                    seen_sw = now_sw;
                    let id = gl.sw.last_id();
                    if let Some(i) = queued.iter().position(|m| m.id == id) {
                        let m = queued.remove(i);
                        gl.slot.clear();
                        queued.clear();
                        want_next = None;
                        if m.dur > 0 {
                            dur_ms = m.dur;
                        }
                        cur_rg = Some(m.rg);
                        path = m.path.to_string_lossy().to_string();
                        cur_path = Some(m.path);
                        base_ms = 0;
                        if resume_at.is_some() {
                            resume_at = Some(Instant::now());
                        } else {
                            eprintln!("[audio] handover while paused, holding next track paused");
                            if let Some(e) = &excl {
                                e.pause();
                            } else if let Some((o, s)) = &shared {
                                o.fade_out();
                                s.pause();
                                idle_stop_at =
                                    Some(Instant::now() + Duration::from_millis(IDLE_STOP_MS));
                            }
                        }
                        was_empty = false;
                        gseq += 1;
                    }
                }

                if is_failed(&excl) {
                    excl = None;
                    if let (Some(p), false) = (cur_path.clone(), was_empty) {
                        let pos = base_ms + resume_at.map_or(0, |t| t.elapsed().as_millis() as u64);
                        let was_playing = resume_at.is_some();
                        let want = { sel_thread.lock().unwrap_or_else(|e| e.into_inner()).clone() };
                        let rgm = rg_thread.load(Ordering::Relaxed) as u8;
                        link.clear();
                        seen_sw = gl.sw.count();
                        next_dirty = true;
                        let gain = hold_gain(&mut cur_rg, rgm, || replaygain(&p, rgm));
                        let res = open_track(
                            &p, pos, was_playing, false, &want, &eq_thread, &fade_thread,
                            &exvol_thread, vol, &bypass_thread, gain, &gl, None, None,
                        );
                        if !apply_started(
                            res, &want, &mut dev_name, &mut excl, &mut shared, &mut link,
                            &mut dur_ms, &mut tried_dev, &mut no_dev,
                        ) {
                            dev_name = String::new();
                        }
                        (base_ms, resume_at) = (pos, was_playing.then(Instant::now));
                    }
                }

                if reopen_shared || shared.as_ref().map_or(false, |(o, _)| o.dead()) {
                    reopen_shared = false;
                    eprintln!("[audio] shared output stalled, reopening");
                    idle_stop_at = None;
                    pending_seek = None;
                    seek_fade_at = None;
                    quiet_drop(&mut shared);
                    if let (Some(p), false) = (cur_path.clone(), was_empty) {
                        let pos = base_ms + resume_at.map_or(0, |t| t.elapsed().as_millis() as u64);
                        let was_playing = resume_at.is_some();
                        let want = { sel_thread.lock().unwrap_or_else(|e| e.into_inner()).clone() };
                        let rgm = rg_thread.load(Ordering::Relaxed) as u8;
                        link.clear();
                        seen_sw = gl.sw.count();
                        next_dirty = true;
                        let want_excl = no_dev && excl_thread.load(Ordering::Relaxed);
                        let gain = hold_gain(&mut cur_rg, rgm, || replaygain(&p, rgm));
                        let res = open_track(
                            &p, pos, was_playing, want_excl, &want, &eq_thread, &fade_thread,
                            &exvol_thread, vol, &bypass_thread, gain, &gl, None, None,
                        );
                        if !apply_started(
                            res, &want, &mut dev_name, &mut excl, &mut shared, &mut link,
                            &mut dur_ms, &mut tried_dev, &mut no_dev,
                        ) {
                            dev_name = String::new();
                        }
                        (base_ms, resume_at) = (pos, was_playing.then(Instant::now));
                    }
                }

                if excl.is_none() && dev_checked_at.elapsed() >= Duration::from_millis(480) {
                    let want = { sel_thread.lock().unwrap_or_else(|e| e.into_inner()).clone() };
                    let target = target_output(&want);
                    if follow_needed(&target, &dev_name, &mut tried_dev, Instant::now()) {
                        if let (Some(p), false) = (cur_path.clone(), was_empty) {
                            let pos = base_ms + resume_at.map_or(0, |t| t.elapsed().as_millis() as u64);
                            let was_playing = resume_at.is_some();
                            idle_stop_at = None;
                            pending_seek = None;
                            seek_fade_at = None;
                            quiet_drop(&mut shared);
                            seen_sw = gl.sw.count();
                            next_dirty = true;
                            let rgm = rg_thread.load(Ordering::Relaxed) as u8;
                            let want_excl = no_dev && excl_thread.load(Ordering::Relaxed);
                            let gain = hold_gain(&mut cur_rg, rgm, || replaygain(&p, rgm));
                            let res = open_track(
                                &p, pos, was_playing, want_excl, &want, &eq_thread, &fade_thread,
                                &exvol_thread, vol, &bypass_thread, gain, &gl, None, None,
                            );
                            apply_started(
                                res, &want, &mut dev_name, &mut excl, &mut shared, &mut link,
                                &mut dur_ms, &mut tried_dev, &mut no_dev,
                            );
                            (base_ms, resume_at) = (pos, was_playing.then(Instant::now));
                        } else {
                            quiet_drop(&mut shared);
                            dev_name = target;
                        }
                    }
                    dev_checked_at = Instant::now();
                }

                if seek_dirty_at.map(|t| Instant::now() >= t).unwrap_or(false) {
                    seek_dirty_at = None;
                    next_dirty = true;
                }
                if next_dirty && !(gl.slot.take().is_none() && !queued.is_empty()) {
                    next_dirty = false;
                    queued.clear();
                    if let Some((p, d)) = want_next.clone() {
                        if !was_empty && cur_path.is_some() && !is_empty(&shared, &excl) {
                            next_id += 1;
                            let rgm = rg_thread.load(Ordering::Relaxed) as u8;
                            let gain = replaygain(&p, rgm);
                            let prep = prepare_next(
                                &p, next_id, &eq_thread, &fade_thread, &bypass_thread, gain, &gl,
                                shared.as_ref().map(|(o, _)| o.rate()),
                            );
                            if let Some(du) = prep {
                                queued.push(QueuedMeta {
                                    id: next_id,
                                    path: p,
                                    dur: if d > 0 { d } else { du },
                                    rg: (rgm, gain),
                                });
                            }
                        }
                    }
                }

                let rg = rg_thread.load(Ordering::Relaxed) as u8;
                loudness::want(rg, [cur_path.as_deref(), want_next.as_ref().map(|(p, _)| p.as_path())]);
                if seen_loud != loudness::done_count() {
                    seen_loud = loudness::done_count();
                    let pos = base_ms + resume_at.map_or(0, |t| t.elapsed().as_millis() as u64);
                    next_dirty |= dur_ms > pos + 10_000 + fade_thread.load(Ordering::Relaxed)
                        && queued.last().is_some_and(|m| replaygain(&m.path, m.rg.0) != m.rg.1);
                }

                if let Some(e) = &excl {
                    link = format!("独占 · {}", e.desc());
                }

                if let Some(t) = seek_fade_at {
                    if Instant::now() >= t {
                        seek_fade_at = None;
                        if let Some((o, s)) = &shared {
                            if !s.is_paused() {
                                o.fade_in();
                            }
                        }
                    }
                }
                if let Some(t) = idle_stop_at {
                    if Instant::now() >= t {
                        idle_stop_at = None;
                        if let Some((o, s)) = &shared {
                            if s.is_paused() || s.empty() {
                                o.set_stopped(true);
                            }
                        }
                    }
                }

                if no_dev {
                    base_ms += resume_at.take().map_or(0, |t| t.elapsed().as_millis() as u64);
                    base_ms = hold_pos(base_ms, dur_ms);
                }

                {
                    let empty = !no_dev && is_empty(&shared, &excl);
                    let mut pos =
                        base_ms + resume_at.map(|t| t.elapsed().as_millis() as u64).unwrap_or(0);
                    let ended = empty && !was_empty && dur_ms > 0;
                    if empty && dur_ms > 0 {
                        pos = dur_ms;
                    }
                    if pos > dur_ms && dur_ms > 0 {
                        pos = dur_ms;
                    }
                    if empty && !was_empty {
                        if let Some(e) = &excl {
                            e.pause();
                        } else if shared.is_some() {
                            idle_stop_at =
                                Some(Instant::now() + Duration::from_millis(IDLE_STOP_MS));
                        }
                    }
                    if empty {
                        was_empty = true;
                        resume_at = None;
                    }
                    let ex_on = excl.is_some();
                    let eff_flat =
                        bypass_thread.load(Ordering::Relaxed) || eq_thread.lock().unwrap_or_else(|e| e.into_inner()).flat();
                    let rg_off = rg_thread.load(Ordering::Relaxed) == 0;
                    if ex_on && depth.0 != path {
                        depth = (path.clone(), source_bits(&path));
                    }
                    let bit_perfect = eff_flat
                        && rg_off
                        && !gl.cross.load(Ordering::Relaxed)
                        && vol >= 0.999
                        && excl.as_ref().is_some_and(|e| keeps_depth(&e.desc(), depth.1));
                    let mut s = st.lock().unwrap_or_else(|e| e.into_inner());
                    s.playing = resume_at.is_some() && !empty;
                    s.pos_ms = pos;
                    s.dur_ms = dur_ms;
                    s.path = path.clone();
                    s.ended = ended;
                    s.exclusive = ex_on;
                    s.bit_perfect = bit_perfect;
                    s.out_desc = link.clone();
                    s.play_seq = play_seq;
                    s.gapless_seq = gseq;
                    s.open_failed = open_failed;
                }
                match rx.recv_timeout(Duration::from_millis(60)) {
                    Ok(cmd) => woke_by = Some(cmd),
                    Err(RecvTimeoutError::Timeout) => {}
                    Err(RecvTimeoutError::Disconnected) => break,
                }
            }
        });

        Audio {
            tx: Mutex::new(tx),
            status,
            eq,
            sel,
            fade_ms,
            exclusive,
            eq_bypass,
            rg_mode,
            crossfeed,
            tap,
        }
    }

    pub fn spectrum(&self) -> Arc<SpectrumTap> {
        self.tap.clone()
    }

    fn send(&self, c: Cmd) {
        let _ = self.tx.lock().unwrap_or_else(|e| e.into_inner()).send(c);
    }
    pub fn list_outputs(&self) -> Vec<String> {
        list_output_names()
    }
    pub fn set_output(&self, name: Option<String>) {
        *self.sel.lock().unwrap_or_else(|e| e.into_inner()) = name;
        self.send(Cmd::Rebuild);
    }
    pub fn set_exclusive(&self, on: bool) {
        self.exclusive.store(on, Ordering::SeqCst);
        self.send(Cmd::Rebuild);
    }
    pub fn set_eq_bypass(&self, on: bool) {
        self.eq_bypass.store(on, Ordering::SeqCst);
    }
    pub fn set_crossfeed(&self, on: bool) {
        self.crossfeed.store(on, Ordering::SeqCst);
    }
    pub fn set_replaygain(&self, mode: u8) {
        self.rg_mode.store(mode as u32, Ordering::SeqCst);
        self.send(Cmd::Rebuild);
    }
    pub fn set_fade(&self, ms: u64) {
        self.fade_ms.store(ms.min(30_000), Ordering::SeqCst);
    }
    pub fn play(&self, p: PathBuf, dur: u64, seq: u64, vol: Option<f32>, start_ms: u64, paused: bool) {
        self.send(Cmd::Play(p, dur, seq, vol.map(snap_vol), start_ms, paused));
    }
    pub fn pause(&self) {
        self.send(Cmd::Pause);
    }
    pub fn resume(&self) {
        self.send(Cmd::Resume);
    }
    pub fn seek(&self, ms: u64) {
        self.send(Cmd::Seek(ms));
    }
    pub fn queue_next(&self, seq: u64, path: Option<PathBuf>, dur: u64) {
        self.send(Cmd::QueueNext(seq, path.map(|p| (p, dur))));
    }
    pub fn set_volume(&self, v: f32) {
        self.send(Cmd::Volume(snap_vol(v)));
    }
    pub fn set_eq(&self, gains: Vec<f32>) {
        update_eq(&self.eq, |p| {
            for (i, g) in gains.iter().take(NBANDS).enumerate() {
                p.gains[i] = g.clamp(-12.0, 12.0);
            }
        });
    }
    pub fn set_balance(&self, b: f32) {
        update_eq(&self.eq, |p| p.balance = b.clamp(0.0, 100.0));
    }
    pub fn set_profile(&self, filters: Vec<PFilter>, preamp_db: f32) {
        update_eq(&self.eq, |p| {
            p.profile = filters;
            p.preamp_db = preamp_db;
        });
    }
    pub fn status(&self) -> Status {
        self.status.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }
}

#[cfg(test)]
#[path = "gapless_tests.rs"]
mod gapless_tests;

#[cfg(test)]
mod bit_perfect_tests {
    use super::*;
    use rodio::buffer::SamplesBuffer;

    #[test]
    fn flat_chain_is_bit_identical() {
        let input: Vec<f32> = (-2000..2000).map(|i| i as f32 * 16.0 / 32768.0).chain([1.0, -1.0]).collect();
        let eq = Arc::new(Mutex::new(EqParams::default()));
        for fade in [0, 1] {
            let src = SamplesBuffer::new(2, 1000, input.clone());
            let eqs = EqSource::new(src, eq.clone(), 1.0, Arc::new(AtomicBool::new(false)));
            let next_ready = Arc::new(AtomicBool::new(false));
            let out: Vec<f32> = FadeSource::new(eqs, Arc::new(AtomicU64::new(fade)), true, next_ready).collect();
            let steady = out.len() - 4;
            assert!(out[..steady].iter().zip(&input).all(|(a, b)| a.to_bits() == b.to_bits()));
        }
    }

    #[test]
    fn reopen_keeps_gain_until_mode_changes() {
        let mut held = None;
        assert_eq!(hold_gain(&mut held, 1, || 1.0), 1.0);
        assert_eq!(hold_gain(&mut held, 1, || 0.5), 1.0);
        assert_eq!(hold_gain(&mut held, 2, || 0.5), 0.5);
        assert_eq!(hold_gain(&mut held, 0, || 1.0), 1.0);
        assert_eq!(hold_gain(&mut held, 1, || 0.5), 0.5);
    }

    #[test]
    fn flat_includes_balance() {
        let p = EqParams { balance: 51.0, ..Default::default() };
        assert!(!p.flat() && EqParams::default().flat());
    }

    #[test]
    fn volume_snaps_and_depth_is_checked() {
        assert_eq!(snap_vol(0.9995), 1.0);
        assert_eq!(snap_vol(0.99), 0.99);
        assert!(keeps_depth("24-bit · 96.0kHz", 24) && keeps_depth("32-bit Float · 44.1kHz", 24));
        assert!(keeps_depth("16-bit · 44.1kHz", 0));
        assert!(!keeps_depth("16-bit · 44.1kHz", 24) && !keeps_depth("24-bit · 96.0kHz", 32));
        assert!(!keeps_depth("", 16));
        assert!(!keeps_depth("32-bit · 96.0kHz", 32) && keeps_depth("32-bit · 96.0kHz", 24));
    }
}

#[cfg(test)]
mod coalesce_tests {
    use super::*;

    fn play(seq: u64, vol: Option<f32>) -> Cmd {
        Cmd::Play(PathBuf::new(), 0, seq, vol, 0, false)
    }

    fn run(cmds: Vec<Cmd>, cur: u64) -> String {
        coalesce(cmds, cur)
            .iter()
            .map(|c| match c {
                Cmd::Play(_, _, s, v, ..) => format!("P{s}{}", v.map_or(String::new(), |v| format!("@{v}"))),
                Cmd::Pause => "pause".into(),
                Cmd::Resume => "resume".into(),
                Cmd::Seek(ms) => format!("S{ms}"),
                Cmd::Volume(v) => format!("V{v}"),
                Cmd::Rebuild => "rebuild".into(),
                Cmd::QueueNext(s, _) => format!("Q{s}"),
            })
            .collect::<Vec<_>>()
            .join(" ")
    }

    #[test]
    fn keeps_only_newest_play() {
        assert_eq!(run(vec![play(1, None), play(2, None), play(3, None)], 0), "P3");
        assert_eq!(run(vec![play(3, None), play(2, None)], 0), "P3");
        assert_eq!(run(vec![Cmd::Seek(5), play(2, None)], 3), "S5");
    }

    #[test]
    fn keeps_what_follows_play() {
        let cmds = vec![
            Cmd::Seek(1),
            play(1, None),
            Cmd::Seek(2),
            Cmd::QueueNext(1, None),
            play(2, None),
            Cmd::Pause,
            Cmd::Seek(3),
            Cmd::Seek(4),
            Cmd::QueueNext(2, None),
        ];
        assert_eq!(run(cmds, 0), "Q1 P2 pause S4 Q2");
    }

    #[test]
    fn keeps_settings_and_volume() {
        let cmds = vec![play(1, Some(0.5)), Cmd::Rebuild, Cmd::Resume, play(2, None)];
        assert_eq!(run(cmds, 0), "rebuild resume P2@0.5");
        let cmds = vec![play(1, Some(0.5)), Cmd::Volume(0.2), play(2, None)];
        assert_eq!(run(cmds, 0), "V0.2 P2");
        assert_eq!(run(vec![play(1, Some(0.5)), play(2, Some(0.7))], 0), "P2@0.7");
    }

    #[test]
    fn separated_seeks_stay() {
        let cmds = vec![Cmd::Seek(1), Cmd::Seek(2), Cmd::Pause, Cmd::Seek(3), Cmd::Volume(1.0), Cmd::Seek(4)];
        assert_eq!(run(cmds, 0), "S2 pause S3 V1 S4");
    }
}

#[cfg(test)]
mod eq_tests {
    use super::*;
    use rodio::buffer::SamplesBuffer;
    use std::f64::consts::PI;

    type Src = EqSource<SamplesBuffer<f32>>;

    fn sine(freq: f64, fs: u32, amp: f64, frames: usize, ch: usize) -> Vec<f32> {
        (0..frames * ch)
            .map(|i| (amp * (2.0 * PI * freq * (i / ch) as f64 / fs as f64).sin()) as f32)
            .collect()
    }
    fn source(eq: &Arc<Mutex<EqParams>>, bypass: &Arc<AtomicBool>, ch: u16, fs: u32, input: Vec<f32>) -> Src {
        EqSource::new(SamplesBuffer::new(ch, fs, input), eq.clone(), 1.0, bypass.clone())
    }
    fn params(f: impl FnOnce(&mut EqParams)) -> Arc<Mutex<EqParams>> {
        let eq = Arc::new(Mutex::new(EqParams::default()));
        update_eq(&eq, f);
        eq
    }
    fn peak_filter(freq: f32, gain: f32, q: f32) -> PFilter {
        PFilter { kind: "peak".into(), freq, gain, q }
    }
    fn rms(x: &[f32]) -> f64 {
        (x.iter().map(|v| (*v as f64).powi(2)).sum::<f64>() / x.len() as f64).sqrt()
    }
    fn measure_db(eq: &Arc<Mutex<EqParams>>, freq: f64) -> f64 {
        let fs = 48000;
        let input = sine(freq, fs, 0.2, 2 * fs as usize, 1);
        let out: Vec<f32> = source(eq, &Arc::default(), 1, fs, input.clone()).collect();
        let n = fs as usize;
        20.0 * (rms(&out[n..]) / rms(&input[n..])).log10()
    }
    fn bell_db(f: f64, f0: f64, gain: f64, q: f64) -> f64 {
        let a = 10f64.powf(gain / 40.0);
        let w = (PI * f / 48000.0).tan() / (PI * f0 / 48000.0).tan();
        let re = (1.0 - w * w).powi(2);
        10.0 * ((re + (w * a / q).powi(2)) / (re + (w / (a * q)).powi(2))).log10()
    }
    fn manual_db(gains: &[f32; NBANDS], f: f64) -> f64 {
        (0..NBANDS).map(|i| bell_db(f, FREQS[i] as f64, gains[i] as f64, EQ_Q as f64)).sum()
    }
    fn expected_db(gains: &[f32; NBANDS], f: f64) -> f64 {
        let peak = (0..=20000).map(|i| manual_db(gains, 20.0 * 1000f64.powf(i as f64 / 20000.0))).fold(0.0, f64::max);
        manual_db(gains, f) - peak
    }

    #[test]
    fn measured_gain_matches_response() {
        let gains = [3.0, -4.0, 0.0, 6.0, 6.0, -2.0, 5.0, 0.0, -8.0, 4.0];
        let eq = params(|p| p.gains = gains);
        for f in [31.0, 100.0, 440.0, 1000.0, 2500.0, 8000.0, 15000.0] {
            let (got, want) = (measure_db(&eq, f), expected_db(&gains, f));
            assert!((got - want).abs() <= 0.1, "{f}Hz {got} {want}");
        }
        let cut = [0.0, 0.0, 0.0, 0.0, 0.0, -6.0, 0.0, 0.0, 0.0, 0.0];
        assert!((measure_db(&params(|p| p.gains = cut), 1000.0) + 6.0).abs() <= 0.1);
        for (preamp, boost, want) in [(-6.0, 3.0, -3.0), (-2.0, 8.0, 0.0)] {
            let eq = params(|p| {
                p.profile = vec![peak_filter(1000.0, boost, 1.0)];
                p.preamp_db = preamp;
            });
            let got = measure_db(&eq, 1000.0);
            assert!((got - want).abs() <= 0.1, "{preamp} {boost} {got}");
        }
    }

    #[test]
    fn boosted_full_scale_sweep_does_not_clip() {
        let fs = 48000u32;
        let (secs, ratio) = (8.0, 1000f64);
        let sweep: Vec<f32> = (0..(secs * fs as f64) as usize)
            .map(|i| {
                let t = i as f64 / fs as f64;
                (2.0 * PI * 20.0 * secs / ratio.ln() * (ratio.powf(t / secs) - 1.0)).sin() as f32
            })
            .collect();
        let mut adjacent = [0.0; NBANDS];
        adjacent[3..8].fill(12.0);
        let stacked = params(|p| {
            p.gains = [12.0; NBANDS];
            p.profile = vec![
                PFilter { kind: "low_shelf".into(), freq: 105.0, gain: 6.0, q: 0.7 },
                peak_filter(3150.0, 7.0, 4.0),
            ];
            p.preamp_db = -3.0;
        });
        for eq in [params(|p| p.gains = adjacent), params(|p| p.gains = [12.0; NBANDS]), stacked] {
            let out = source(&eq, &Arc::default(), 1, fs, sweep.clone());
            let peak = out.fold(0.0f32, |m, v| m.max(v.abs()));
            assert!(peak < 1.0 && peak > 0.9, "{peak}");
        }
    }

    #[test]
    fn low_frequency_high_q_noise_floor() {
        let fs = 192000u32;
        let n = fs as usize;
        let eq = params(|p| p.profile = vec![peak_filter(30.0, 12.0, 10.0)]);
        let out: Vec<f32> = source(&eq, &Arc::default(), 1, fs, sine(30.0, fs, 0.5, 4 * n, 1)).collect();
        let tail = &out[3 * n..];
        let w = |i: usize| 2.0 * PI * 30.0 * (3 * n + i) as f64 / fs as f64;
        let proj = |f: fn(f64) -> f64| 2.0 / n as f64 * tail.iter().enumerate().map(|(i, v)| *v as f64 * f(w(i))).sum::<f64>();
        let (a, b) = (proj(f64::sin), proj(f64::cos));
        let err = tail.iter().enumerate().map(|(i, v)| (*v as f64 - a * w(i).sin() - b * w(i).cos()).powi(2)).sum::<f64>();
        let noise_db = 10.0 * (err / n as f64).log10();
        assert!(a.hypot(b) > 0.4 && noise_db <= -120.0, "{noise_db}");
    }

    #[test]
    fn live_changes_do_not_click() {
        let (fs, freq) = (48000u32, 700.0);
        let frames = 40000;
        let eq = params(|_| {});
        let bypass = Arc::new(AtomicBool::new(false));
        let mut src = source(&eq, &bypass, 2, fs, sine(freq, fs, 0.5, frames, 2));
        let crest = |k: usize| ((k as f64 + 0.25) * fs as f64 / freq) as usize;
        let mut out = Vec::new();
        for i in 0..frames {
            if i == crest(40) {
                update_eq(&eq, |p| p.gains[5] = 12.0);
            } else if i == crest(80) || i == crest(120) {
                bypass.store(i == crest(80), Ordering::SeqCst);
            } else if i == crest(160) {
                update_eq(&eq, |p| p.balance = 90.0);
            } else if i == crest(200) {
                update_eq(&eq, |p| p.profile = vec![peak_filter(700.0, 9.0, 2.0)]);
            } else if i == crest(240) {
                update_eq(&eq, |p| p.profile.clear());
            } else if i >= crest(280) && i < crest(360) && i % 100 == 0 {
                update_eq(&eq, |p| p.gains[5] = ((i / 100) % 25) as f32 - 12.0);
            } else if i == crest(400) {
                update_eq(&eq, |p| {
                    p.gains = [0.0; NBANDS];
                    p.balance = 50.0;
                });
            }
            out.push(src.next().unwrap());
            out.push(src.next().unwrap());
        }
        let limit = 1.5 * (0.5 * 2.0 * PI * freq / fs as f64) as f32;
        for ch in 0..2 {
            let y: Vec<f32> = out.iter().skip(ch).step_by(2).copied().collect();
            let worst = y.windows(2).map(|w| (w[1] - w[0]).abs()).fold(0.0, f32::max);
            assert!(worst <= limit, "ch{ch} {worst} {limit}");
        }
        let tail = crest(400) + 2000;
        let input = sine(freq, fs, 0.5, frames, 2);
        assert!(out[tail * 2..].iter().zip(&input[tail * 2..]).all(|(a, b)| a.to_bits() == b.to_bits()));
    }

    #[test]
    fn last_of_rapid_changes_wins() {
        let fs = 48000u32;
        let eq = params(|_| {});
        let input = sine(1000.0, fs, 0.2, 2 * fs as usize, 1);
        let mut src = source(&eq, &Arc::default(), 1, fs, input.clone());
        let mut out = Vec::new();
        for g in [6.0, -6.0, 12.0, -12.0, 3.0, -3.0, 9.0, 1.0, 5.0, -9.0] {
            update_eq(&eq, |p| p.gains[5] = g);
            out.extend(src.by_ref().take(50));
        }
        out.extend(src);
        let n = fs as usize;
        let got = 20.0 * (rms(&out[n..]) / rms(&input[n..])).log10();
        assert!((got + 9.0).abs() <= 0.1, "{got}");
    }

    #[test]
    fn unplayed_and_seeked_sources_start_with_latest_params() {
        let fs = 48000u32;
        let input = sine(1000.0, fs, 0.5, 4000, 2);
        let eq = params(|p| p.gains[5] = 6.0);
        let mut early = source(&eq, &Arc::default(), 2, fs, input.clone());
        let mut seeked = source(&eq, &Arc::default(), 2, fs, input.clone());
        seeked.by_ref().take(1000).for_each(drop);
        update_eq(&eq, |p| p.gains[5] = -6.0);
        let want: Vec<f32> = source(&eq, &Arc::default(), 2, fs, input.clone()).collect();
        assert_eq!(early.by_ref().collect::<Vec<_>>(), want);
        seeked.try_seek(Duration::ZERO).unwrap();
        assert_eq!(seeked.collect::<Vec<_>>(), want);
    }

    #[test]
    fn flat_stays_bit_identical_across_updates() {
        let input = sine(997.0, 48000, 0.9, 4000, 2);
        let eq = params(|_| {});
        let mut src = source(&eq, &Arc::default(), 2, 48000, input.clone());
        let mut out = Vec::new();
        while out.len() < input.len() {
            update_eq(&eq, |_| {});
            out.extend(src.by_ref().take(64));
        }
        assert!(out.iter().zip(&input).all(|(a, b)| a.to_bits() == b.to_bits()));
    }
}

#[cfg(test)]
mod clock_tests {
    use super::*;

    #[test]
    fn starting_holds_running_clock_only() {
        let t = Instant::now();
        let now = t + Duration::from_secs(2);
        assert_eq!(held(Some(t), true, now), Some(now));
        assert_eq!(held(None, true, now), None);
        assert_eq!(held(Some(t), false, now), Some(t));
    }
}
