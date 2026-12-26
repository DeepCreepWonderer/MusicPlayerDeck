use crate::crossfeed::Crossfeed;
use crate::spectrum::SpectrumTap;
use crate::wasapi_out::ExSource;
use rodio::source::SeekError;
use rodio::Source;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub struct Prepared<S> {
    pub src: S,
    pub id: u64,
}

pub struct NextSlot<S> {
    inner: Mutex<Option<Prepared<S>>>,
    ready: Arc<AtomicBool>,
}

impl<S> Default for NextSlot<S> {
    fn default() -> Self {
        NextSlot {
            inner: Mutex::new(None),
            ready: Arc::new(AtomicBool::new(false)),
        }
    }
}

impl<S> NextSlot<S> {
    pub fn ready_flag(&self) -> Arc<AtomicBool> {
        self.ready.clone()
    }
    pub fn set(&self, p: Prepared<S>) {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        *g = Some(p);
        self.ready.store(true, Ordering::SeqCst);
    }
    pub fn clear(&self) {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        *g = None;
        self.ready.store(false, Ordering::SeqCst);
    }
    pub fn take(&self) -> Option<Prepared<S>> {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let p = g.take();
        self.ready.store(false, Ordering::SeqCst);
        p
    }
    pub fn is_filled(&self) -> bool {
        self.inner.lock().unwrap_or_else(|e| e.into_inner()).is_some()
    }
}

#[derive(Default)]
pub struct Switches {
    count: AtomicU64,
    last_id: AtomicU64,
}

impl Switches {
    pub fn count(&self) -> u64 {
        self.count.load(Ordering::Acquire)
    }
    pub fn last_id(&self) -> u64 {
        self.last_id.load(Ordering::Acquire)
    }
    fn record(&self, id: u64) {
        self.last_id.store(id, Ordering::Release);
        self.count.fetch_add(1, Ordering::AcqRel);
    }
}

pub struct GaplessChain<S> {
    cur: S,
    ch: u16,
    rate: u32,
    slot: Arc<NextSlot<S>>,
    sw: Arc<Switches>,
    split_format: bool,
    deferred: Option<S>,
    finished: bool,
    tap: Option<Arc<SpectrumTap>>,
    tap_acc: f32,
    tap_n: u16,
    cross: Option<Crossfeed>,
    held: Option<f32>,
}

impl<S: Source<Item = f32>> GaplessChain<S> {
    pub fn new(cur: S, slot: Arc<NextSlot<S>>, sw: Arc<Switches>, split_format: bool) -> Self {
        let ch = cur.channels().max(1);
        let rate = cur.sample_rate().max(1);
        GaplessChain {
            cur,
            ch,
            rate,
            slot,
            sw,
            split_format,
            deferred: None,
            finished: false,
            tap: None,
            tap_acc: 0.0,
            tap_n: 0,
            cross: None,
            held: None,
        }
    }

    pub fn with_tap(mut self, tap: Arc<SpectrumTap>) -> Self {
        tap.note_rate(self.rate);
        self.tap = Some(tap);
        self
    }

    pub fn with_crossfeed(mut self, on: Arc<AtomicBool>) -> Self {
        self.cross = Some(Crossfeed::new(on));
        self
    }

    #[inline]
    fn pull_frame(&mut self) -> Option<f32> {
        if let Some(r) = self.held.take() {
            return Some(r);
        }
        let l = self.pull()?;
        if self.ch != 2 {
            if let Some(c) = &mut self.cross {
                c.reset();
            }
            return Some(l);
        }
        if self.cross.is_none() {
            return Some(l);
        }
        let Some(r) = self.pull() else { return Some(l) };
        let (l, r) = match &mut self.cross {
            Some(c) => c.process(l, r, self.rate),
            None => (l, r),
        };
        self.held = Some(r);
        Some(l)
    }

    #[inline]
    fn tap_feed(&mut self, v: f32) {
        let t = match &self.tap {
            Some(t) => t,
            None => return,
        };
        let on = t.is_on();
        if on {
            self.tap_acc += v;
        }
        self.tap_n += 1;
        if self.tap_n >= self.ch {
            if on {
                t.push(self.tap_acc / self.ch as f32);
            }
            self.tap_acc = 0.0;
            self.tap_n = 0;
        }
    }

    #[inline]
    fn pull(&mut self) -> Option<f32> {
        loop {
            if let Some(v) = self.cur.next() {
                return Some(v);
            }
            if self.finished {
                return None;
            }
            let p = match self.slot.take() {
                Some(p) => p,
                None => {
                    self.finished = true;
                    return None;
                }
            };
            let pch = p.src.channels().max(1);
            let prate = p.src.sample_rate().max(1);
            self.sw.record(p.id);
            #[cfg(feature = "gapless-probe")]
            probe::on_boundary(self.rate, prate);
            if self.split_format && (pch != self.ch || prate != self.rate) {
                self.deferred = Some(p.src);
                self.finished = true;
                return None;
            }
            self.cur = p.src;
            self.ch = pch;
            self.rate = prate;
            if let Some(t) = &self.tap {
                t.note_rate(prate);
            }
            self.tap_acc = 0.0;
            self.tap_n = 0;
        }
    }
}

impl<S: Source<Item = f32>> Iterator for GaplessChain<S> {
    type Item = f32;
    #[inline]
    fn next(&mut self) -> Option<f32> {
        let v = self.pull_frame();
        if let Some(x) = v {
            self.tap_feed(x);
        }
        #[cfg(feature = "gapless-probe")]
        probe::on_sample(v, self.ch);
        v
    }
}

impl<S: Source<Item = f32>> Source for GaplessChain<S> {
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
        self.cur.total_duration()
    }
    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.cur.try_seek(pos)?;
        self.held = None;
        if let Some(c) = &mut self.cross {
            c.reset();
        }
        if self.deferred.is_none() {
            self.finished = false;
        }
        Ok(())
    }
}

impl<S: Source<Item = f32> + Send + 'static> ExSource for GaplessChain<S> {
    fn next_sample(&mut self) -> Option<f32> {
        Iterator::next(self)
    }
    fn seek(&mut self, pos: Duration) {
        let _ = Source::try_seek(self, pos);
    }
    fn channels(&self) -> u16 {
        Source::channels(self)
    }
    fn sample_rate(&self) -> u32 {
        Source::sample_rate(self)
    }
    fn take_deferred(&mut self) -> Option<Box<dyn ExSource>> {
        let src = self.deferred.take()?;
        let mut next = GaplessChain::new(src, self.slot.clone(), self.sw.clone(), self.split_format);
        if let Some(t) = &self.tap {
            next = next.with_tap(t.clone());
        }
        if let Some(c) = &self.cross {
            next = next.with_crossfeed(c.flag());
        }
        Some(Box::new(next))
    }
}

#[cfg(feature = "gapless-probe")]
pub mod probe {
    use std::sync::Mutex;

    #[derive(Clone, Default, serde::Serialize)]
    pub struct Report {
        pub boundary_detected: bool,
        pub boundaries: u32,
        pub silence_samples_at_boundary: u64,
        pub zero_frames_before: u64,
        pub zero_frames_after: u64,
        pub frames_before_boundary: u64,
        pub total_frames: u64,
        pub channels: u16,
        pub rate_before: u32,
        pub rate_after: u32,
        pub reopen_pad_frames: u64,
        pub reopen_gap_us: u64,
    }

    #[derive(Default)]
    struct State {
        rep: Report,
        frame_n: u16,
        frame_zero: bool,
        zero_run: u64,
        counting: bool,
        window_left: u64,
        after_run: u64,
    }

    static STATE: Mutex<Option<State>> = Mutex::new(None);

    fn with<R>(f: impl FnOnce(&mut State) -> R) -> R {
        let mut g = STATE.lock().unwrap_or_else(|e| e.into_inner());
        f(g.get_or_insert_with(State::default))
    }

    pub fn reset() {
        *STATE.lock().unwrap_or_else(|e| e.into_inner()) = None;
    }

    pub fn on_sample(v: Option<f32>, ch: u16) {
        let Some(v) = v else { return };
        with(|s| {
            if s.frame_n == 0 {
                s.frame_zero = true;
            }
            s.frame_zero &= v == 0.0;
            s.frame_n += 1;
            if s.frame_n < ch {
                return;
            }
            s.frame_n = 0;
            s.rep.total_frames += 1;
            s.rep.channels = ch;
            if s.counting {
                if s.frame_zero {
                    s.after_run += 1;
                } else {
                    s.counting = false;
                }
                s.window_left = s.window_left.saturating_sub(1);
                if s.window_left == 0 {
                    s.counting = false;
                }
            }
            s.zero_run = if s.frame_zero { s.zero_run + 1 } else { 0 };
        });
    }

    pub fn on_boundary(rate_before: u32, rate_after: u32) {
        with(|s| {
            s.rep.boundary_detected = true;
            s.rep.boundaries += 1;
            s.rep.frames_before_boundary = s.rep.total_frames;
            s.rep.zero_frames_before = s.zero_run;
            s.rep.rate_before = rate_before;
            s.rep.rate_after = rate_after;
            s.after_run = 0;
            s.counting = true;
            s.window_left = (rate_after / 2) as u64;
        });
    }

    pub fn note_reopen_pad(frames: u64) {
        with(|s| s.rep.reopen_pad_frames = frames);
    }

    pub fn note_reopen_gap(us: u64) {
        with(|s| s.rep.reopen_gap_us = us);
    }

    pub fn report() -> Report {
        with(|s| {
            let mut r = s.rep.clone();
            r.zero_frames_after = s.after_run;
            r.silence_samples_at_boundary = r.zero_frames_before + r.zero_frames_after;
            r
        })
    }
}
