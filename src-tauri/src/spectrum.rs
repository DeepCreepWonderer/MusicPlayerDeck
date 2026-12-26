use rustfft::num_complex::Complex;
use rustfft::{Fft, FftPlanner};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

pub const BANDS: usize = 48;
const RING: usize = 1 << 15;
const MASK: usize = RING - 1;
const MAX_FFT: usize = 16384;
const FRAME: Duration = Duration::from_micros(33_333);
const IDLE: Duration = Duration::from_millis(100);
const HIDDEN: Duration = Duration::from_millis(200);
const F_LO: f32 = 40.0;
const F_HI: f32 = 16000.0;
const DB_FLOOR: f32 = -75.0;
const DB_SPAN: f32 = 65.0;

pub struct SpectrumTap {
    buf: Box<[AtomicU32]>,
    widx: AtomicU64,
    on: AtomicBool,
    rate: AtomicU32,
    waker: Mutex<Option<std::thread::Thread>>,
}

impl Default for SpectrumTap {
    fn default() -> Self {
        SpectrumTap {
            buf: (0..RING)
                .map(|_| AtomicU32::new(0))
                .collect::<Vec<_>>()
                .into_boxed_slice(),
            widx: AtomicU64::new(0),
            on: AtomicBool::new(false),
            rate: AtomicU32::new(44100),
            waker: Mutex::new(None),
        }
    }
}

impl SpectrumTap {
    #[inline]
    pub fn is_on(&self) -> bool {
        self.on.load(Ordering::Relaxed)
    }

    #[inline]
    pub fn push(&self, v: f32) {
        let w = self.widx.load(Ordering::Relaxed);
        self.buf[(w as usize) & MASK].store(v.to_bits(), Ordering::Relaxed);
        self.widx.store(w.wrapping_add(1), Ordering::Release);
    }

    #[inline]
    pub fn note_rate(&self, rate: u32) {
        if self.rate.load(Ordering::Relaxed) != rate {
            self.rate.store(rate, Ordering::Relaxed);
        }
    }

    pub fn rate(&self) -> u32 {
        self.rate.load(Ordering::Relaxed).max(8000)
    }

    pub fn written(&self) -> u64 {
        self.widx.load(Ordering::Acquire)
    }

    pub fn read_latest(&self, out: &mut [f32]) {
        let w = self.widx.load(Ordering::Acquire);
        let n = out.len() as u64;
        for (i, o) in out.iter_mut().enumerate() {
            let pos = (w + i as u64).wrapping_sub(n);
            *o = if w < n && pos >= w {
                0.0
            } else {
                f32::from_bits(self.buf[(pos as usize) & MASK].load(Ordering::Relaxed))
            };
        }
    }

    pub fn set_enabled(&self, on: bool) {
        self.on.store(on, Ordering::SeqCst);
        if on {
            if let Some(t) = self.waker.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
                t.unpark();
            }
        }
    }
}

pub fn fft_size(rate: u32) -> usize {
    if rate <= 52_000 {
        4096
    } else if rate <= 100_000 {
        8192
    } else {
        MAX_FFT
    }
}

pub struct Analyzer {
    planner: FftPlanner<f32>,
    plans: HashMap<usize, Arc<dyn Fft<f32>>>,
    windows: HashMap<usize, Vec<f32>>,
    cx: Vec<Complex<f32>>,
    scratch: Vec<Complex<f32>>,
    mag: Vec<f32>,
    held: [f32; BANDS],
}

impl Default for Analyzer {
    fn default() -> Self {
        Self::new()
    }
}

impl Analyzer {
    pub fn new() -> Self {
        Analyzer {
            planner: FftPlanner::new(),
            plans: HashMap::new(),
            windows: HashMap::new(),
            cx: Vec::new(),
            scratch: Vec::new(),
            mag: Vec::new(),
            held: [0.0; BANDS],
        }
    }

    pub fn reset(&mut self) {
        self.held = [0.0; BANDS];
    }

    pub fn band_edges(rate: u32) -> [f32; BANDS + 1] {
        let hi = F_HI.min(rate as f32 * 0.45);
        let mut e = [0.0; BANDS + 1];
        for (i, v) in e.iter_mut().enumerate() {
            *v = F_LO * (hi / F_LO).powf(i as f32 / BANDS as f32);
        }
        e
    }

    pub fn analyze(&mut self, samples: &[f32], rate: u32) -> [f32; BANDS] {
        let n = samples.len();
        if n == 0 || !n.is_power_of_two() {
            return [0.0; BANDS];
        }
        if !self.plans.contains_key(&n) {
            let plan = self.planner.plan_fft_forward(n);
            self.plans.insert(n, plan);
            let w: Vec<f32> = (0..n)
                .map(|i| 0.5 * (1.0 - (2.0 * std::f32::consts::PI * i as f32 / (n - 1) as f32).cos()))
                .collect();
            self.windows.insert(n, w);
        }
        let plan = self.plans[&n].clone();
        let win = &self.windows[&n];
        self.cx.clear();
        self.cx
            .extend(samples.iter().zip(win.iter()).map(|(s, w)| Complex::new(s * w, 0.0)));
        self.scratch.resize(plan.get_inplace_scratch_len(), Complex::new(0.0, 0.0));
        plan.process_with_scratch(&mut self.cx, &mut self.scratch);
        let half = n / 2;
        let norm = 4.0 / n as f32;
        self.mag.clear();
        self.mag.extend(self.cx[..half].iter().map(|c| c.norm() * norm));

        let bin_hz = rate as f32 / n as f32;
        let edges = Self::band_edges(rate);
        let mut out = [0.0f32; BANDS];
        for (i, o) in out.iter_mut().enumerate() {
            let lo = edges[i] / bin_hz;
            let hi = edges[i + 1] / bin_hz;
            let b0 = lo.floor() as usize;
            let b1 = (hi.ceil() as usize).min(half - 1);
            let amp = if b1 > b0 + 1 {
                self.mag[b0.min(half - 1)..=b1].iter().cloned().fold(0.0f32, f32::max)
            } else {
                let c = (lo + hi) * 0.5;
                let k = (c.floor() as usize).min(half - 2);
                let f = (c - k as f32).clamp(0.0, 1.0);
                self.mag[k] * (1.0 - f) + self.mag[k + 1] * f
            };
            let fc = (edges[i] * edges[i + 1]).sqrt();
            let db = 20.0 * (amp + 1e-7).log10() + 3.0 * (fc / 1000.0).log2();
            *o = ((db - DB_FLOOR) / DB_SPAN).clamp(0.0, 1.0);
        }
        out
    }

    pub fn smooth(&mut self, raw: &[f32; BANDS]) -> [u8; BANDS] {
        let mut out = [0u8; BANDS];
        for i in 0..BANDS {
            let h = self.held[i];
            let r = raw[i];
            let v = if r > h { h + (r - h) * 0.7 } else { h + (r - h) * 0.22 };
            let v = if v < 0.02 { 0.0 } else { v };
            self.held[i] = v;
            out[i] = (v * 255.0).round() as u8;
        }
        out
    }
}

#[cfg(windows)]
fn window_hidden(h: isize) -> bool {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{IsIconic, IsWindowVisible};
    if h == 0 {
        return false;
    }
    let w = HWND(h as *mut std::ffi::c_void);
    unsafe { IsIconic(w).as_bool() || !IsWindowVisible(w).as_bool() }
}

#[cfg(not(windows))]
fn window_hidden(_h: isize) -> bool {
    false
}

pub fn spawn(app: tauri::AppHandle, tap: Arc<SpectrumTap>, hwnd: isize) {
    let t = tap.clone();
    if let Ok(h) = std::thread::Builder::new()
        .name("spectrum".into())
        .spawn(move || run(app, t, hwnd))
    {
        *tap.waker.lock().unwrap_or_else(|e| e.into_inner()) = Some(h.thread().clone());
    }
}

fn run(app: tauri::AppHandle, tap: Arc<SpectrumTap>, hwnd: isize) {
    use tauri::Emitter;
    let mut an = Analyzer::new();
    let mut buf = vec![0f32; MAX_FFT];
    let mut last_w = tap.written();
    let mut sent_zero = false;
    let mut next = Instant::now();
    loop {
        if !tap.is_on() {
            an.reset();
            sent_zero = false;
            std::thread::park();
            last_w = tap.written();
            next = Instant::now();
            continue;
        }
        if window_hidden(hwnd) {
            an.reset();
            sent_zero = false;
            std::thread::park_timeout(HIDDEN);
            last_w = tap.written();
            next = Instant::now();
            continue;
        }
        let w = tap.written();
        let fresh = w != last_w;
        last_w = w;
        let raw = if fresh {
            let rate = tap.rate();
            let n = fft_size(rate);
            tap.read_latest(&mut buf[..n]);
            an.analyze(&buf[..n], rate)
        } else {
            [0.0; BANDS]
        };
        let out = an.smooth(&raw);
        let zero = out.iter().all(|&v| v == 0);
        if fresh || !(zero && sent_zero) {
            let _ = app.emit_to("main", "spectrum", out.to_vec());
            sent_zero = zero;
        }
        if zero && sent_zero && !fresh {
            std::thread::park_timeout(IDLE);
            next = Instant::now();
            continue;
        }
        next += FRAME;
        let now = Instant::now();
        if next > now {
            std::thread::sleep(next - now);
        } else {
            next = now;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sine(rate: u32, hz: f32, n: usize, amp: f32) -> Vec<f32> {
        (0..n)
            .map(|i| amp * (2.0 * std::f32::consts::PI * hz * i as f32 / rate as f32).sin())
            .collect()
    }

    fn peak(raw: &[f32; BANDS]) -> usize {
        raw.iter()
            .enumerate()
            .max_by(|a, b| a.1.partial_cmp(b.1).unwrap())
            .map(|(i, _)| i)
            .unwrap()
    }

    #[test]
    fn ring_returns_latest_in_order() {
        let t = SpectrumTap::default();
        for i in 0..(RING + 100) {
            t.push(i as f32);
        }
        let mut out = vec![0.0; 8];
        t.read_latest(&mut out);
        let last = (RING + 100) as f32;
        let want: Vec<f32> = (0..8).map(|i| last - 8.0 + i as f32).collect();
        assert_eq!(out, want);
    }

    #[test]
    fn ring_pads_zero_before_first_write() {
        let t = SpectrumTap::default();
        t.push(1.0);
        t.push(2.0);
        let mut out = vec![9.0; 4];
        t.read_latest(&mut out);
        assert_eq!(out, vec![0.0, 0.0, 1.0, 2.0]);
    }

    #[test]
    fn tone_lands_in_matching_band() {
        for rate in [44100u32, 96000, 192000] {
            let mut an = Analyzer::new();
            let n = fft_size(rate);
            for hz in [120.0f32, 1000.0, 5000.0] {
                let raw = an.analyze(&sine(rate, hz, n, 0.5), rate);
                let edges = Analyzer::band_edges(rate);
                let b = peak(&raw);
                let fc = (edges[b] * edges[b + 1]).sqrt();
                assert!(
                    (fc / hz).log2().abs() < 0.5,
                    "rate {} tone {} peak band centre {}",
                    rate,
                    hz,
                    fc
                );
                assert!(raw[b] > 0.5, "rate {} tone {} level {}", rate, hz, raw[b]);
            }
        }
    }

    #[test]
    fn silence_is_zero_and_decay_reaches_zero() {
        let mut an = Analyzer::new();
        let raw = an.analyze(&vec![0.0; 4096], 44100);
        assert!(raw.iter().all(|&v| v == 0.0));
        let loud = an.analyze(&sine(44100, 1000.0, 4096, 0.8), 44100);
        let first = an.smooth(&loud);
        assert!(first.iter().any(|&v| v > 100));
        let mut last = first;
        for _ in 0..60 {
            last = an.smooth(&raw);
        }
        assert!(last.iter().all(|&v| v == 0));
    }

    struct Synth {
        ch: u16,
        rate: u32,
        left: usize,
        state: u64,
    }
    impl Synth {
        fn new(ch: u16, rate: u32, frames: usize, seed: u64) -> Self {
            Synth { ch, rate, left: frames * ch as usize, state: seed }
        }
    }
    impl Iterator for Synth {
        type Item = f32;
        fn next(&mut self) -> Option<f32> {
            if self.left == 0 {
                return None;
            }
            self.left -= 1;
            self.state = self.state.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            Some(((self.state >> 40) as i32 - (1 << 23)) as f32 / (1 << 23) as f32)
        }
    }
    impl rodio::Source for Synth {
        fn current_frame_len(&self) -> Option<usize> {
            None
        }
        fn channels(&self) -> u16 {
            self.ch
        }
        fn sample_rate(&self) -> u32 {
            self.rate
        }
        fn total_duration(&self) -> Option<Duration> {
            None
        }
    }

    use crate::gapless::{GaplessChain, NextSlot, Prepared, Switches};
    use crate::wasapi_out::{fill_bytes, ExSource, Fmt};

    fn chain(tap: Option<Arc<SpectrumTap>>, with_next: bool, ch: u16) -> GaplessChain<Synth> {
        let slot: Arc<NextSlot<Synth>> = Arc::new(NextSlot::default());
        if with_next {
            slot.set(Prepared { src: Synth::new(ch, 44100, 3000, 99), id: 1 });
        }
        let c = GaplessChain::new(Synth::new(ch, 44100, 5000, 7), slot, Arc::new(Switches::default()), false);
        match tap {
            Some(t) => c.with_tap(t),
            None => c,
        }
    }

    fn bits(c: GaplessChain<Synth>) -> Vec<u32> {
        c.map(|v| v.to_bits()).collect()
    }

    fn bytes(mut c: GaplessChain<Synth>, fmt: Fmt, toggle: Option<Arc<SpectrumTap>>) -> Vec<u8> {
        crate::wasapi_out::reset_dither();
        let ch = ExSource::channels(&c) as usize;
        let frames = 256usize;
        let bps = fmt.bits() as usize / 8;
        let mut all = Vec::new();
        let mut buf = vec![0u8; frames * ch * bps];
        for round in 0..40 {
            if let Some(t) = &toggle {
                t.set_enabled(round % 2 == 1);
            }
            fill_bytes(&mut buf, frames, ch, fmt, &mut c, 0.8);
            all.extend_from_slice(&buf);
        }
        all
    }

    #[test]
    fn tap_leaves_shared_samples_bit_identical() {
        for ch in [1u16, 2, 6] {
            let base = bits(chain(None, true, ch));
            let off = Arc::new(SpectrumTap::default());
            let off_bits = bits(chain(Some(off.clone()), true, ch));
            assert_eq!(base, off_bits, "tap off, ch {}", ch);
            assert_eq!(off.written(), 0);
            let on = Arc::new(SpectrumTap::default());
            on.set_enabled(true);
            let on_bits = bits(chain(Some(on.clone()), true, ch));
            assert_eq!(base, on_bits, "tap on, ch {}", ch);
            assert_eq!(on.written(), 8000);
        }
    }

    #[test]
    fn tap_leaves_exclusive_bytes_identical_for_every_format() {
        for fmt in [Fmt::F32, Fmt::S32, Fmt::S24In32, Fmt::S24, Fmt::S16] {
            let base = bytes(chain(None, true, 2), fmt, None);
            let off = Arc::new(SpectrumTap::default());
            assert_eq!(base, bytes(chain(Some(off.clone()), true, 2), fmt, None));
            let on = Arc::new(SpectrumTap::default());
            on.set_enabled(true);
            assert_eq!(base, bytes(chain(Some(on.clone()), true, 2), fmt, None));
            assert!(on.written() > 0);
            let flip = Arc::new(SpectrumTap::default());
            assert_eq!(base, bytes(chain(Some(flip.clone()), true, 2), fmt, Some(flip.clone())));
            assert!(flip.written() > 0 && flip.written() < on.written());
        }
    }

    #[test]
    fn tap_receives_mono_downmix() {
        let tap = Arc::new(SpectrumTap::default());
        tap.set_enabled(true);
        let src: Vec<f32> = Synth::new(2, 44100, 64, 5).collect();
        let slot: Arc<NextSlot<Synth>> = Arc::new(NextSlot::default());
        let c = GaplessChain::new(Synth::new(2, 44100, 64, 5), slot, Arc::new(Switches::default()), false)
            .with_tap(tap.clone());
        let _: Vec<f32> = c.collect();
        let mut out = vec![0.0; 64];
        tap.read_latest(&mut out);
        for (i, o) in out.iter().enumerate() {
            let want = (src[i * 2] + src[i * 2 + 1]) / 2.0;
            assert_eq!(*o, want);
        }
    }

    #[test]
    fn tap_survives_exclusive_format_reopen() {
        let tap = Arc::new(SpectrumTap::default());
        tap.set_enabled(true);
        let slot: Arc<NextSlot<Synth>> = Arc::new(NextSlot::default());
        slot.set(Prepared { src: Synth::new(2, 48000, 700, 3), id: 1 });
        let mut c = GaplessChain::new(Synth::new(2, 44100, 900, 4), slot, Arc::new(Switches::default()), true)
            .with_tap(tap.clone());
        let mut first = 0;
        while ExSource::next_sample(&mut c).is_some() {
            first += 1;
        }
        assert_eq!(first, 900 * 2);
        assert_eq!(tap.written(), 900);
        let mut next = c.take_deferred().expect("deferred successor");
        assert_eq!(next.sample_rate(), 48000);
        let mut second = 0;
        while next.next_sample().is_some() {
            second += 1;
        }
        assert_eq!(second, 700 * 2);
        assert_eq!(tap.written(), 1600);
        assert_eq!(tap.rate(), 48000);
    }
}
