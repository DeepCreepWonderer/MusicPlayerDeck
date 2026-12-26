use rodio::source::SeekError;
use rodio::Source;
use std::f64::consts::PI;
use std::sync::{Arc, Mutex};
use std::time::Duration;

const HALF: usize = 80;
const CUTOFF: f64 = 0.953;
const BETA: f64 = 11.38;
const MAX_PHASES: u32 = 1024;

pub struct Table {
    l: u32,
    m: u32,
    phases: u32,
    half: usize,
    taps: usize,
    coef: Vec<f32>,
}

static TABLES: Mutex<Vec<Arc<Table>>> = Mutex::new(Vec::new());

pub fn table(from: u32, to: u32) -> Option<Arc<Table>> {
    let from = from.min(to.saturating_mul(32));
    if from == to {
        return None;
    }
    let (mut a, mut b) = (from, to);
    while b != 0 {
        (a, b) = (b, a % b);
    }
    let (l, m) = (to / a, from / a);
    let cache = || TABLES.lock().unwrap_or_else(|e| e.into_inner());
    let found = cache().iter().find(|t| t.l == l && t.m == m).cloned();
    if found.is_some() {
        return found;
    }
    let t = Arc::new(Table::new(l, m));
    cache().push(t.clone());
    Some(t)
}

fn bessel_i0(x: f64) -> f64 {
    let (q, mut term, mut sum) = (x * x / 4.0, 1.0, 1.0);
    for k in 1..64 {
        term *= q / (k * k) as f64;
        sum += term;
        if term < sum * 1e-17 {
            break;
        }
    }
    sum
}

impl Table {
    fn new(l: u32, m: u32) -> Table {
        let scale = (l as f64 / m as f64).min(1.0);
        let half = ((HALF as f64 / scale).ceil() as usize).next_multiple_of(4);
        let taps = 2 * half;
        let phases = l.min(MAX_PHASES);
        let mut coef = Vec::with_capacity((phases as usize + 1) * taps);
        let mut row = vec![0.0f64; taps];
        for p in 0..=phases {
            let d = p as f64 / phases as f64;
            for (j, v) in row.iter_mut().enumerate() {
                let x = j as f64 - (half - 1) as f64 - d;
                let r = x / half as f64;
                let a = PI * CUTOFF * scale * x;
                let sinc = if a == 0.0 { 1.0 } else { a.sin() / a };
                *v = sinc * bessel_i0(BETA * (1.0 - r * r).max(0.0).sqrt());
            }
            let sum: f64 = row.iter().sum();
            coef.extend(row.iter().map(|v| (v / sum) as f32));
        }
        Table { l, m, phases, half, taps, coef }
    }

    fn row(&self, p: usize) -> &[f32] {
        &self.coef[p * self.taps..(p + 1) * self.taps]
    }
}

#[inline]
fn dot(a: &[f32], b: &[f32]) -> f32 {
    let mut s = [0.0f32; 8];
    for (x, y) in a.chunks_exact(8).zip(b.chunks_exact(8)) {
        for i in 0..8 {
            s[i] += x[i] * y[i];
        }
    }
    s.iter().sum()
}

pub struct Resampler<S> {
    inner: S,
    out_rate: u32,
    in_rate: u32,
    ch: usize,
    table: Option<Arc<Table>>,
    hist: Vec<Vec<f32>>,
    pos: usize,
    acc: u32,
    end: Option<usize>,
    pending: Option<f32>,
    block: Vec<f32>,
    i: usize,
}

impl<S: Source<Item = f32>> Resampler<S> {
    pub fn new(inner: S, out_rate: u32) -> Self {
        let mut r = Resampler {
            inner,
            out_rate,
            in_rate: 0,
            ch: 1,
            table: None,
            hist: Vec::new(),
            pos: 0,
            acc: 0,
            end: None,
            pending: None,
            block: Vec::new(),
            i: 0,
        };
        r.reset();
        r.refill();
        r
    }

    fn reset(&mut self) {
        self.ch = self.inner.channels().max(1) as usize;
        self.in_rate = self.inner.sample_rate().max(1);
        self.table = table(self.in_rate, self.out_rate);
        self.pos = 0;
        self.acc = 0;
        self.end = None;
        self.hist.resize_with(self.ch, Vec::new);
        for h in &mut self.hist {
            h.clear();
            if let Some(t) = &self.table {
                h.reserve(t.taps * 3 + 4096);
                h.resize(t.half - 1, 0.0);
            }
        }
    }

    fn read_frame(&mut self) -> bool {
        for c in 0..self.ch {
            let v = match self.pending.take() {
                Some(v) => Some(v),
                None => match self.inner.next() {
                    Some(v)
                        if self.inner.channels().max(1) as usize != self.ch
                            || self.inner.sample_rate().max(1) != self.in_rate =>
                    {
                        self.pending = Some(v);
                        None
                    }
                    v => v,
                },
            };
            let Some(v) = v else {
                if self.table.is_none() {
                    self.block.truncate(self.block.len() - c);
                } else {
                    for h in &mut self.hist[..c] {
                        h.pop();
                    }
                }
                return false;
            };
            if self.table.is_none() {
                self.block.push(v);
            } else {
                self.hist[c].push(v);
            }
        }
        true
    }

    fn filter(&mut self, t: &Table, want: usize) {
        while self.block.len() < want {
            if let Some(end) = self.end {
                if self.pos >= end {
                    return;
                }
            } else if self.pos + t.taps > self.hist[0].len() {
                if self.hist[0].len() >= t.taps * 2 + 4096 {
                    for h in &mut self.hist {
                        h.copy_within(self.pos.., 0);
                        h.truncate(h.len() - self.pos);
                    }
                    self.pos = 0;
                }
                if !self.read_frame() {
                    self.end = Some(self.hist[0].len() - (t.half - 1));
                    for h in &mut self.hist {
                        h.resize(h.len() + t.half, 0.0);
                    }
                }
                continue;
            }
            let x = self.acc as u64 * t.phases as u64;
            let (p, r) = ((x / t.l as u64) as usize, x % t.l as u64);
            for h in &self.hist {
                let seg = &h[self.pos..self.pos + t.taps];
                let mut v = dot(seg, t.row(p));
                if r != 0 {
                    v += (dot(seg, t.row(p + 1)) - v) * (r as f32 / t.l as f32);
                }
                self.block.push(v);
            }
            self.acc += t.m;
            self.pos += (self.acc / t.l) as usize;
            self.acc %= t.l;
        }
    }

    fn refill(&mut self) {
        self.block.clear();
        self.i = 0;
        loop {
            let want = (self.out_rate / 100).max(1) as usize * self.ch;
            match self.table.clone() {
                Some(t) => self.filter(&t, want),
                None => {
                    while self.end.is_none() && self.block.len() < want {
                        if !self.read_frame() {
                            self.end = Some(0);
                        }
                    }
                }
            }
            if !self.block.is_empty() || self.pending.is_none() {
                return;
            }
            self.reset();
        }
    }
}

impl<S: Source<Item = f32>> Iterator for Resampler<S> {
    type Item = f32;
    #[inline]
    fn next(&mut self) -> Option<f32> {
        let v = *self.block.get(self.i)?;
        self.i += 1;
        if self.i == self.block.len() {
            self.refill();
        }
        Some(v)
    }
}

impl<S: Source<Item = f32>> Source for Resampler<S> {
    fn current_frame_len(&self) -> Option<usize> {
        Some(self.block.len() - self.i)
    }
    fn channels(&self) -> u16 {
        self.ch as u16
    }
    fn sample_rate(&self) -> u32 {
        self.out_rate
    }
    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }
    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.inner.try_seek(pos)?;
        let phase = self.i % self.ch;
        self.pending = None;
        self.reset();
        self.refill();
        if phase < self.block.len() {
            self.i = phase;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gapless::{GaplessChain, NextSlot, Prepared, Switches};
    use crate::outstream::add_sink;
    use rodio::buffer::SamplesBuffer;

    type Chain = GaplessChain<SamplesBuffer<f32>>;

    fn tone(freq: f64, rate: u32, n: usize) -> f64 {
        (2.0 * PI * freq * n as f64 / rate as f64).sin()
    }

    fn sine(freq: f64, rate: u32, frames: usize) -> Vec<f32> {
        (0..frames).map(|n| (0.5 * tone(freq, rate, n)) as f32).collect()
    }

    fn run(input: Vec<f32>, ch: u16, from: u32, to: u32) -> Vec<f32> {
        Resampler::new(SamplesBuffer::new(ch, from, input), to).collect()
    }

    fn chain(first: SamplesBuffer<f32>, next: SamplesBuffer<f32>) -> Chain {
        let slot = Arc::new(NextSlot::default());
        slot.set(Prepared { src: next, id: 1 });
        GaplessChain::new(first, slot, Arc::new(Switches::default()), false)
    }

    fn rms(x: &[f64]) -> f64 {
        (x.iter().map(|v| v * v).sum::<f64>() / x.len() as f64).sqrt()
    }

    fn db(v: f64) -> f64 {
        20.0 * v.max(1e-30).log10()
    }

    fn measure(freq: f64, from: u32, to: u32) -> (f64, f64) {
        let y = run(sine(freq, from, from as usize / 4), 1, from, to);
        let skip = to as usize / 50;
        let w = skip..y.len() - skip;
        let basis = |n: usize| (2.0 * PI * freq * n as f64 / to as f64).sin_cos();
        let (mut ss, mut cc, mut sc, mut ys, mut yc) = (0.0, 0.0, 0.0, 0.0, 0.0);
        for n in w.clone() {
            let (s, c) = basis(n);
            let v = y[n] as f64;
            ss += s * s;
            cc += c * c;
            sc += s * c;
            ys += v * s;
            yc += v * c;
        }
        let det = ss * cc - sc * sc;
        let (a, b) = ((ys * cc - yc * sc) / det, (yc * ss - ys * sc) / det);
        let res: Vec<f64> = w
            .map(|n| {
                let (s, c) = basis(n);
                y[n] as f64 - a * s - b * c
            })
            .collect();
        let amp = a.hypot(b);
        (db(amp / 0.5), db(rms(&res) / (amp / 2f64.sqrt())))
    }

    fn level(freq: f64, from: u32, to: u32) -> f64 {
        let y = run(sine(freq, from, from as usize / 4), 1, from, to);
        let skip = to as usize / 50;
        let y: Vec<f64> = y[skip..y.len() - skip].iter().map(|&v| v as f64).collect();
        db(rms(&y) / (0.5 / 2f64.sqrt()))
    }

    #[test]
    fn passband_flat_and_images_low() {
        for (from, to) in [
            (44100, 48000),
            (48000, 44100),
            (96000, 48000),
            (192000, 48000),
            (44100, 192000),
            (44101, 48000),
        ] {
            let top = (0.86 * from.min(to) as f64 / 2.0).min(19000.0);
            let (mut worst_gain, mut worst_res) = (0.0f64, -999.0f64);
            for f in [20.0, 100.0, 1000.0, 5000.0, 10000.0, 15000.0, 18000.0, top] {
                let (g, r) = measure(f.min(top), from, to);
                worst_gain = worst_gain.max(g.abs());
                worst_res = worst_res.max(r);
            }
            println!("{from}->{to}: gain {worst_gain:.5} dB, residue {worst_res:.1} dB");
            assert!(worst_gain <= 0.1, "{from}->{to} gain {worst_gain}");
            assert!(worst_res <= -100.0, "{from}->{to} residue {worst_res}");
        }
    }

    #[test]
    fn stopband() {
        let a = level(30000.0, 96000, 48000);
        println!("96->48 30k: {a:.1} dB");
        assert!(a <= -100.0);
        for f in [24100.0, 25000.0] {
            let v = level(f, 96000, 48000);
            println!("96->48 {f}: {v:.1} dB");
            assert!(v <= -100.0);
        }
        for f in [20000.0, 21000.0, 21500.0, 22000.0] {
            let (g, r) = measure(f, 44100, 48000);
            println!("44.1->48 {f}: gain {g:.3} dB, residue {r:.1} dB");
        }
        println!("96->48 23000 gain {:.3} dB", level(23000.0, 96000, 48000));
    }

    #[test]
    fn same_rate_is_bit_exact() {
        let x: Vec<f32> = (0..20_002).map(|n| (n as f32 * 1.7).sin()).collect();
        let y = run(x.clone(), 2, 48000, 48000);
        assert_eq!(x.len(), y.len());
        assert!(x.iter().zip(&y).all(|(a, b)| a.to_bits() == b.to_bits()));
    }

    #[test]
    fn every_pair_keeps_length_and_alignment() {
        assert_eq!(table(u32::MAX, 48000).unwrap().taps, 2 * 32 * HALF);
        let rates = [8000, 22050, 32000, 44100, 48000, 88200, 96000, 176400, 192000];
        for from in rates {
            for to in rates {
                let n = from as usize / 20 + 7;
                let y = run(sine(1000.0, from, n), 1, from, to);
                let want = (n as u64 * to as u64).div_ceil(from as u64) as usize;
                assert_eq!(y.len(), want, "{from}->{to}");
                let skip = to as usize * 12 / 1000;
                for k in skip..y.len() - skip {
                    let e = y[k] as f64 - 0.5 * tone(1000.0, to, k);
                    assert!(e.abs() < 1e-4, "{from}->{to} at {k}: {e}");
                }
            }
        }
    }

    #[test]
    fn split_tracks_join_seamlessly() {
        let x: Vec<f32> = sine(997.0, 44100, 8000).iter().flat_map(|&v| [v, -v]).collect();
        let cut = 2 * 3001;
        let whole = run(x.clone(), 2, 44100, 48000);
        let joined: Vec<f32> = Resampler::new(
            chain(
                SamplesBuffer::new(2, 44100, x[..cut].to_vec()),
                SamplesBuffer::new(2, 44100, x[cut..].to_vec()),
            ),
            48000,
        )
        .collect();
        assert_eq!(whole.len(), joined.len());
        assert!(whole.iter().zip(&joined).all(|(a, b)| (a - b).abs() <= 1e-5));
    }

    fn format_change() -> (Chain, Vec<f32>, Vec<f32>) {
        let a: Vec<f32> = (0..4410)
            .flat_map(|n| [(0.4 + 0.3 * tone(500.0, 44100, n)) as f32, -0.25])
            .collect();
        let b: Vec<f32> = (0..9600)
            .map(|n| (0.5 + 0.2 * tone(700.0, 96000, n)) as f32)
            .collect();
        let ya = run(a.clone(), 2, 44100, 48000);
        let yb = run(b.clone(), 1, 96000, 48000);
        assert_eq!((ya.len(), yb.len()), (4800 * 2, 4800));
        let c = chain(SamplesBuffer::new(2, 44100, a), SamplesBuffer::new(1, 96000, b));
        (c, ya, yb)
    }

    #[test]
    fn format_change_mid_chain() {
        let (c, ya, yb) = format_change();
        let mut r = Resampler::new(c, 48000);
        let mut got = [Vec::new(), Vec::new()];
        loop {
            let ch = r.channels();
            let Some(v) = r.next() else { break };
            got[(ch == 1) as usize].push(v);
        }
        assert_eq!(got, [ya, yb]);
    }

    fn mixed<S: Source<Item = f32> + Send + 'static>(src: S, volume: f32, n: usize) -> Vec<f32> {
        let (ctrl, mut mixer) = rodio::dynamic_mixer::mixer::<f32>(2, 48000);
        let _sink = add_sink(&ctrl, src, volume, false);
        (0..n).map(|_| mixer.next().unwrap()).collect()
    }

    fn resampled(x: &[f32], ch: u16, from: u32) -> Resampler<SamplesBuffer<f32>> {
        Resampler::new(SamplesBuffer::new(ch, from, x.to_vec()), 48000)
    }

    fn stereo(rate: u32, frames: usize) -> Vec<f32> {
        (0..frames)
            .flat_map(|n| [(0.3 + 0.2 * tone(500.0, rate, n)) as f32, -0.25])
            .collect()
    }

    #[test]
    fn format_change_through_rodio_mixer() {
        let (c, mut want, yb) = format_change();
        want.extend(yb.iter().flat_map(|&v| [v, v]));
        assert_eq!(mixed(Resampler::new(c, 48000), 1.0, want.len()), want);
    }

    #[test]
    fn mixer_output_is_right_from_first_sample() {
        for from in [44100, 48000] {
            let x = stereo(from, 4410);
            let mut want = run(x.clone(), 2, from, 48000);
            if from == 48000 {
                assert_eq!(want, x);
            }
            want.resize(want.len() + 2000, 0.0);
            let got = mixed(resampled(&x, 2, from), 1.0, want.len());
            assert!(got.iter().zip(&want).all(|(a, b)| a.to_bits() == b.to_bits()), "{from}");
        }
    }

    #[test]
    fn mixer_mono_with_volume_and_empty_track() {
        let x = sine(997.0, 44100, 4410);
        let want: Vec<f32> = run(x.clone(), 1, 44100, 48000)
            .iter()
            .flat_map(|&v| [v * 0.5, v * 0.5])
            .collect();
        assert_eq!(mixed(resampled(&x, 1, 44100), 0.5, want.len()), want);

        let (ctrl, mut mixer) = rodio::dynamic_mixer::mixer::<f32>(2, 48000);
        let sink = add_sink(&ctrl, resampled(&[], 2, 44100), 1.0, false);
        assert!((0..4000).all(|_| mixer.next() == Some(0.0)));
        assert!(sink.empty());
    }

    #[test]
    fn paused_start_is_silent_and_seek_leaves_no_old_sample() {
        let x = stereo(44100, 44100);
        let (ctrl, mut mixer) = rodio::dynamic_mixer::mixer::<f32>(2, 48000);
        let sink = add_sink(&ctrl, resampled(&x, 2, 44100), 1.0, true);
        let mut frame = move || [mixer.next().unwrap(), mixer.next().unwrap()];
        assert!((0..2400).all(|_| frame() == [0.0; 2]));
        let seek = std::thread::spawn(move || {
            sink.try_seek(Duration::from_millis(500)).unwrap();
            sink
        });
        while !seek.is_finished() {
            assert_eq!(frame(), [0.0; 2]);
        }
        let sink = seek.join().unwrap();
        sink.play();
        let want = run(x[2 * 22050..].to_vec(), 2, 44100, 48000);
        let got: Vec<f32> = (0..2000)
            .map(|_| frame())
            .skip_while(|f| *f == [0.0; 2])
            .flatten()
            .collect();
        assert!(got.len() > 1000);
        assert_eq!(got[..], want[..got.len()]);
    }

    #[test]
    fn seek_drops_history() {
        let x: Vec<f32> = (0..44100)
            .flat_map(|n| {
                let f = if n < 22050 { 300.0 } else { 3000.0 };
                [(0.5 * tone(f, 44100, n)) as f32, 0.1]
            })
            .collect();
        let fresh = run(x[2 * 22050..].to_vec(), 2, 44100, 48000);
        let mut r = Resampler::new(
            chain(SamplesBuffer::new(2, 44100, x), SamplesBuffer::new(2, 44100, vec![])),
            48000,
        );
        for _ in 0..1001 {
            r.next();
        }
        r.try_seek(Duration::from_millis(500)).unwrap();
        let y: Vec<f32> = r.collect();
        assert_eq!(y, fresh[1..]);
    }

    #[test]
    #[ignore]
    fn cost() {
        for (from, to) in [(192000, 48000), (44100, 192000)] {
            let secs = 30;
            let x: Vec<f32> = sine(997.0, from, from as usize * secs * 2);
            let t0 = std::time::Instant::now();
            std::hint::black_box(table(from, to));
            let build = t0.elapsed();
            let r = Resampler::new(SamplesBuffer::new(2, from, x), to);
            let t0 = std::time::Instant::now();
            let n = r.map(std::hint::black_box).count();
            let pct = t0.elapsed().as_secs_f64() / secs as f64 * 100.0;
            println!("{from}->{to} stereo: {pct:.2}% of realtime, table {build:?}, {n} samples");
        }
    }
}
