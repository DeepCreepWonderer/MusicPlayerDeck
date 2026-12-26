use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

const CUTOFF_HZ: f64 = 700.0;
const FEED_DB: f64 = -4.5;

pub struct Crossfeed {
    on: Arc<AtomicBool>,
    rate: u32,
    coef: f64,
    step: f64,
    gain: f64,
    low: f64,
    mix: f64,
    fresh: bool,
}

impl Crossfeed {
    pub fn new(on: Arc<AtomicBool>) -> Self {
        let r = 10f64.powf(FEED_DB / 20.0);
        Crossfeed {
            on,
            rate: 0,
            coef: 0.0,
            step: 0.0,
            gain: r / (1.0 + r),
            low: 0.0,
            mix: 0.0,
            fresh: true,
        }
    }
    pub fn flag(&self) -> Arc<AtomicBool> {
        self.on.clone()
    }
    pub fn reset(&mut self) {
        self.low = 0.0;
        self.fresh = true;
    }
    #[inline]
    pub fn process(&mut self, l: f32, r: f32, rate: u32) -> (f32, f32) {
        let on = self.on.load(Ordering::Relaxed);
        if std::mem::take(&mut self.fresh) {
            self.mix = if on { 1.0 } else { 0.0 };
        }
        if !on && self.mix == 0.0 {
            self.low = 0.0;
            return (l, r);
        }
        if rate != self.rate {
            self.rate = rate;
            self.coef = 1.0 - (-std::f64::consts::TAU * CUTOFF_HZ / rate as f64).exp();
            self.step = 50.0 / rate as f64;
        }
        self.mix = (self.mix + if on { self.step } else { -self.step }).clamp(0.0, 1.0);
        self.low += self.coef * ((r as f64 - l as f64) - self.low);
        let d = self.gain * self.mix * self.low;
        ((l as f64 + d) as f32, (r as f64 - d) as f32)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gapless::{GaplessChain, NextSlot, Prepared, Switches};
    use rodio::buffer::SamplesBuffer;
    use rodio::Source;
    use std::f64::consts::TAU;
    use std::time::Duration;

    const FS: u32 = 44_100;
    const FRAMES: usize = 8192;
    const FREQS: [f64; 13] = [
        20.0, 50.0, 100.0, 200.0, 400.0, 700.0, 1000.0, 1500.0, 2000.0, 4000.0, 8000.0, 12000.0,
        16000.0,
    ];

    type Chain = GaplessChain<SamplesBuffer<f32>>;

    fn flag(on: bool) -> Arc<AtomicBool> {
        Arc::new(AtomicBool::new(on))
    }

    fn chain_with(slot: Arc<NextSlot<SamplesBuffer<f32>>>, ch: u16, data: &[f32], on: &Arc<AtomicBool>) -> Chain {
        let src = SamplesBuffer::new(ch, FS, data.to_vec());
        GaplessChain::new(src, slot, Arc::new(Switches::default()), false).with_crossfeed(on.clone())
    }

    fn run(ch: u16, data: &[f32], on: bool) -> Vec<f32> {
        chain_with(Arc::default(), ch, data, &flag(on)).collect()
    }

    fn sine(f: f64, al: f64, ar: f64, ph: f64) -> Vec<f32> {
        (0..FRAMES)
            .flat_map(|i| {
                let w = TAU * f * i as f64 / FS as f64;
                [(al * w.sin()) as f32, (ar * (w + ph).sin()) as f32]
            })
            .collect()
    }

    fn peak(v: &[f32], c: usize) -> f64 {
        v[v.len() / 2..].iter().skip(c).step_by(2).fold(0.0, |m, s| m.max(s.abs() as f64))
    }

    fn db(x: f64) -> f64 {
        20.0 * x.log10()
    }

    fn bits(v: &[f32]) -> Vec<u32> {
        v.iter().map(|s| s.to_bits()).collect()
    }

    #[test]
    fn equal_channels_are_unchanged() {
        for f in FREQS {
            let input = sine(f, 1.0, 1.0, 0.0);
            let out = run(2, &input, true);
            assert_eq!(out.len(), input.len());
            assert!(db(peak(&out, 0) / peak(&input, 0)).abs() <= 0.1, "{f}Hz");
            assert_eq!(bits(&out), bits(&input), "{f}Hz");
        }
    }

    #[test]
    fn left_only_feeds_lows_more_than_highs() {
        let ratio = |f| {
            let out = run(2, &sine(f, 1.0, 0.0, 0.0), true);
            db(peak(&out, 1) / peak(&out, 0))
        };
        assert!((ratio(50.0) + 4.5).abs() < 0.2, "{}", ratio(50.0));
        assert!(ratio(10_000.0) < -20.0, "{}", ratio(10_000.0));
    }

    #[test]
    fn full_scale_sines_gain_at_most_1db() {
        for fs in [44_100u32, 96_000, 192_000] {
            let peak_of = |wave: &dyn Fn(usize) -> (f32, f32)| {
                let mut c = Crossfeed::new(flag(true));
                (0..fs as usize / 5).fold(0.0f64, |m, i| {
                    let (l, r) = wave(i);
                    let (l, r) = c.process(l, r, fs);
                    if i < fs as usize / 50 { m } else { m.max(l.abs().max(r.abs()) as f64) }
                })
            };
            let mut worst = (f64::MIN, 0.0, 0);
            for f in FREQS.into_iter().chain([850.0, 1200.0]) {
                for deg in (0..360).step_by(5) {
                    let ph = (deg as f64).to_radians();
                    let up = db(peak_of(&|i| {
                        let w = TAU * f * i as f64 / fs as f64;
                        (w.sin() as f32, (w + ph).sin() as f32)
                    }));
                    if up > worst.0 {
                        worst = (up, f, deg);
                    }
                }
            }
            let square = db(peak_of(&|i| {
                let s = if (i / (fs as usize / 100)) % 2 == 0 { 1.0 } else { -1.0 };
                (s, -s)
            }));
            println!("{fs}: sine worst +{:.3}dB at {}Hz phase {}, anti-phase square +{square:.3}dB", worst.0, worst.1, worst.2);
            assert!(worst.0 <= 1.0 && worst.0 > 0.5, "{fs} {}", worst.0);
        }
    }

    #[test]
    fn off_is_bit_identical() {
        let input: Vec<f32> = (-3000..3000).map(|i| i as f32 / 2000.0).chain([-0.0, 0.0, 1.0, -1.0]).collect();
        assert_eq!(bits(&run(2, &input, false)), bits(&input));
    }

    #[test]
    fn mono_and_six_channels_pass_through() {
        let input: Vec<f32> = (0..6000).map(|i| ((i % 97) as f32 - 48.0) / 49.0).collect();
        for ch in [1, 6] {
            assert_eq!(bits(&run(ch, &input, true)), bits(&input), "{ch}ch");
        }
    }

    #[test]
    fn toggling_has_no_jump() {
        let input: Vec<f32> = [1.0, 0.0].repeat(9000);
        let on = flag(false);
        let mut c = chain_with(Arc::default(), 2, &input, &on);
        let mut out: Vec<f32> = c.by_ref().take(6000).collect();
        on.store(true, Ordering::Relaxed);
        out.extend(c.by_ref().take(6000));
        let g = Crossfeed::new(on.clone()).gain as f32;
        assert!((out[out.len() - 2] - (1.0 - g)).abs() < 1e-4 && (out[out.len() - 1] - g).abs() < 1e-4);
        on.store(false, Ordering::Relaxed);
        out.extend(c);
        assert_eq!(out.len(), input.len());
        assert_eq!(bits(&out[out.len() - 2..]), bits(&[1.0, 0.0]));
        for ch in 0..2 {
            let side: Vec<f32> = out.iter().skip(ch).step_by(2).copied().collect();
            assert!(side.windows(2).all(|w| (w[1] - w[0]).abs() < 0.002), "ch {ch}");
        }
    }

    #[test]
    fn gapless_seam_keeps_filter_state() {
        let input = sine(300.0, 0.8, 0.5, 2.0);
        let cut = 6002;
        let slot = Arc::new(NextSlot::default());
        let c = chain_with(slot.clone(), 2, &input[..cut], &flag(true));
        slot.set(Prepared { src: SamplesBuffer::new(2, FS, input[cut..].to_vec()), id: 1 });
        assert_eq!(bits(&c.collect::<Vec<_>>()), bits(&run(2, &input, true)));
    }

    #[test]
    fn seek_clears_state() {
        let input = sine(300.0, 0.8, 0.5, 2.0);
        let mut c = chain_with(Arc::default(), 2, &input, &flag(true));
        c.by_ref().take(1001).for_each(drop);
        c.try_seek(Duration::from_millis(100)).unwrap();
        assert_eq!(bits(&c.collect::<Vec<_>>()), bits(&run(2, &input[8820..], true)));
    }
}
