use rodio::cpal::traits::{DeviceTrait, StreamTrait};
use rodio::cpal::{self, FromSample, SampleRate, SizedSample, SupportedStreamConfig};
use rodio::dynamic_mixer::{self, DynamicMixer, DynamicMixerController};
use rodio::source::SeekError;
use rodio::{Sink, Source};
use crate::ramp::{Ramp, FADE_MS, FLUSH_MS};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const STALL: Duration = Duration::from_millis(1500);

pub struct PausableOut {
    ctrl: Arc<DynamicMixerController<f32>>,
    stream: cpal::Stream,
    stopped: AtomicBool,
    target: Arc<AtomicU32>,
    rate: u32,
    beat: Arc<AtomicU64>,
    failed: Arc<AtomicBool>,
    watch: Mutex<(u64, Instant, Instant)>,
}

fn stalled(w: &mut (u64, Instant, Instant), beat: u64, now: Instant) -> bool {
    let gap = now.duration_since(w.2);
    w.2 = now;
    if beat != w.0 || gap >= Duration::from_millis(300) {
        (w.0, w.1) = (beat, now);
        return false;
    }
    now.duration_since(w.1) >= STALL
}

fn boost_thread() {
    #[cfg(windows)]
    unsafe {
        use windows::Win32::System::Threading::{
            GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_TIME_CRITICAL,
        };
        let _ = SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL);
    }
}

struct Primed<S> {
    queue: S,
    first: Option<(usize, u16, u32)>,
}

impl<S: Source<Item = f32>> Iterator for Primed<S> {
    type Item = f32;
    #[inline]
    fn next(&mut self) -> Option<f32> {
        self.first = None;
        self.queue.next()
    }
}

impl<S: Source<Item = f32>> Source for Primed<S> {
    fn current_frame_len(&self) -> Option<usize> {
        self.first.map_or_else(|| self.queue.current_frame_len(), |f| Some(f.0))
    }
    fn channels(&self) -> u16 {
        self.first.map_or_else(|| self.queue.channels(), |f| f.1)
    }
    fn sample_rate(&self) -> u32 {
        self.first.map_or_else(|| self.queue.sample_rate(), |f| f.2)
    }
    fn total_duration(&self) -> Option<Duration> {
        self.queue.total_duration()
    }
    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.queue.try_seek(pos)
    }
}

pub fn add_sink<S>(ctrl: &DynamicMixerController<f32>, src: S, volume: f32, paused: bool) -> Sink
where
    S: Source<Item = f32> + Send + 'static,
{
    let (sink, queue) = Sink::new_idle();
    sink.set_volume(volume);
    if paused {
        sink.pause();
    }
    let first = src
        .current_frame_len()
        .filter(|&n| n > 0)
        .map(|n| (n, src.channels(), src.sample_rate()));
    sink.append(src);
    ctrl.add(Primed { queue, first });
    sink
}

fn build_typed<T>(
    device: &cpal::Device,
    config: &cpal::StreamConfig,
    mut mixer: DynamicMixer<f32>,
    target: Arc<AtomicU32>,
    beat: Arc<AtomicU64>,
    failed: Arc<AtomicBool>,
) -> Result<cpal::Stream, cpal::BuildStreamError>
where
    T: SizedSample + FromSample<f32> + Send + 'static,
{
    let ch = (config.channels as usize).max(1);
    let mut ramp = Ramp::new(config.sample_rate.0, 0.0);
    let mut boosted = false;
    device.build_output_stream::<T, _, _>(
        config,
        move |data: &mut [T], _| {
            if !boosted {
                boosted = true;
                boost_thread();
            }
            beat.fetch_add(1, Ordering::Relaxed);
            let t = f32::from_bits(target.load(Ordering::Relaxed));
            for frame in data.chunks_mut(ch) {
                let g = ramp.tick(t);
                for d in frame.iter_mut() {
                    *d = mixer
                        .next()
                        .map(|v| T::from_sample(v * g))
                        .unwrap_or(T::EQUILIBRIUM);
                }
            }
        },
        move |_| failed.store(true, Ordering::Relaxed),
        None,
    )
}

fn build_with(
    device: &cpal::Device,
    fmt: &SupportedStreamConfig,
    target: Arc<AtomicU32>,
    beat: Arc<AtomicU64>,
    failed: Arc<AtomicBool>,
) -> Result<(Arc<DynamicMixerController<f32>>, cpal::Stream), cpal::BuildStreamError> {
    let (ctrl, mixer) = dynamic_mixer::mixer::<f32>(fmt.channels(), fmt.sample_rate().0);
    let cfg = fmt.config();
    let stream = match fmt.sample_format() {
        cpal::SampleFormat::F32 => build_typed::<f32>(device, &cfg, mixer, target, beat, failed),
        cpal::SampleFormat::F64 => build_typed::<f64>(device, &cfg, mixer, target, beat, failed),
        cpal::SampleFormat::I8 => build_typed::<i8>(device, &cfg, mixer, target, beat, failed),
        cpal::SampleFormat::I16 => build_typed::<i16>(device, &cfg, mixer, target, beat, failed),
        cpal::SampleFormat::I32 => build_typed::<i32>(device, &cfg, mixer, target, beat, failed),
        cpal::SampleFormat::I64 => build_typed::<i64>(device, &cfg, mixer, target, beat, failed),
        cpal::SampleFormat::U8 => build_typed::<u8>(device, &cfg, mixer, target, beat, failed),
        cpal::SampleFormat::U16 => build_typed::<u16>(device, &cfg, mixer, target, beat, failed),
        cpal::SampleFormat::U32 => build_typed::<u32>(device, &cfg, mixer, target, beat, failed),
        cpal::SampleFormat::U64 => build_typed::<u64>(device, &cfg, mixer, target, beat, failed),
        _ => return Err(cpal::BuildStreamError::StreamConfigNotSupported),
    }?;
    Ok((ctrl, stream))
}

impl PausableOut {
    pub fn open(
        device: &cpal::Device,
        config: SupportedStreamConfig,
        autostart: bool,
    ) -> Option<Self> {
        let target = Arc::new(AtomicU32::new(0.0f32.to_bits()));
        let beat = Arc::new(AtomicU64::new(0));
        let failed = Arc::new(AtomicBool::new(false));
        let built = build_with(device, &config, target.clone(), beat.clone(), failed.clone()).ok().map(|b| (b, config.sample_rate().0)).or_else(|| {
            let mut all: Vec<_> = device.supported_output_configs().ok()?.collect();
            all.sort_by(|a, b| b.cmp_default_heuristics(a));
            all.into_iter().find_map(|r| {
                let max = r.max_sample_rate();
                let min = r.min_sample_rate();
                let mut tries = vec![r.with_max_sample_rate()];
                if SampleRate(44_100) > min && SampleRate(44_100) < max {
                    tries.push(r.with_sample_rate(SampleRate(44_100)));
                }
                tries.push(r.with_sample_rate(min));
                tries.iter().find_map(|f| {
                    build_with(device, f, target.clone(), beat.clone(), failed.clone()).ok().map(|b| (b, f.sample_rate().0))
                })
            })
        })?;
        let ((ctrl, stream), rate) = built;
        if autostart {
            stream.play().ok()?;
        }
        Some(PausableOut {
            ctrl,
            stream,
            stopped: AtomicBool::new(!autostart),
            target,
            rate,
            beat,
            failed,
            watch: Mutex::new((0, Instant::now(), Instant::now())),
        })
    }

    pub fn open_default(device: &cpal::Device, autostart: bool) -> Option<Self> {
        let cfg = device.default_output_config().ok()?;
        Self::open(device, cfg, autostart)
    }

    pub fn rate(&self) -> u32 {
        self.rate
    }

    pub fn new_sink<S>(&self, src: S, volume: f32, paused: bool) -> Sink
    where
        S: Source<Item = f32> + Send + 'static,
    {
        add_sink(&self.ctrl, src, volume, paused)
    }

    pub fn set_stopped(&self, stop: bool) {
        if self.stopped.swap(stop, Ordering::SeqCst) == stop {
            return;
        }
        let res = if stop {
            self.stream.pause().is_ok()
        } else {
            let now = Instant::now();
            *self.watch.lock().unwrap_or_else(|e| e.into_inner()) =
                (self.beat.load(Ordering::Relaxed), now, now);
            self.stream.play().is_ok()
        };
        if !res {
            self.failed.store(true, Ordering::Relaxed);
        }
    }

    pub fn dead(&self) -> bool {
        if self.failed.load(Ordering::Relaxed) {
            return true;
        }
        if self.is_stopped() {
            return false;
        }
        let mut w = self.watch.lock().unwrap_or_else(|e| e.into_inner());
        stalled(&mut w, self.beat.load(Ordering::Relaxed), Instant::now())
    }

    pub fn pulling(&self) -> bool {
        if self.failed.load(Ordering::Relaxed) || self.is_stopped() {
            return false;
        }
        let b = self.beat.load(Ordering::Relaxed);
        for _ in 0..40 {
            if self.beat.load(Ordering::Relaxed) != b {
                return true;
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        false
    }

    pub fn is_stopped(&self) -> bool {
        self.stopped.load(Ordering::SeqCst)
    }

    pub fn fade_in(&self) {
        self.target.store(1.0f32.to_bits(), Ordering::SeqCst);
    }

    pub fn fade_out(&self) {
        let was = self.target.swap(0.0f32.to_bits(), Ordering::SeqCst);
        if f32::from_bits(was) == 0.0 || self.is_stopped() {
            return;
        }
        std::thread::sleep(Duration::from_millis(FADE_MS + 6));
    }

    pub fn flush(&self) {
        if !self.is_stopped() {
            std::thread::sleep(Duration::from_millis(FLUSH_MS));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rodio::source::SineWave;
    use std::sync::mpsc::channel;

    #[test]
    fn stall_detect() {
        let t0 = Instant::now();
        let ms = |n| t0 + Duration::from_millis(n);
        let mut w = (0u64, t0, t0);
        assert!(!stalled(&mut w, 5, ms(100)));
        for n in (160..1600).step_by(60) {
            assert!(!stalled(&mut w, 5, ms(n)));
        }
        assert!(stalled(&mut w, 5, ms(1660)));
        assert!(!stalled(&mut w, 6, ms(1720)));
        assert!(!stalled(&mut w, 6, ms(7_200_000)));
        assert!(!stalled(&mut w, 6, ms(7_200_060)));
    }

    #[test]
    fn try_seek_blocks_without_pull() {
        let (sink, _queue_out) = Sink::new_idle();
        sink.append(SineWave::new(440.0));
        let (tx, rx) = channel();
        std::thread::spawn(move || {
            let _ = sink.try_seek(Duration::from_secs(1));
            let _ = tx.send(());
        });
        assert!(rx.recv_timeout(Duration::from_millis(500)).is_err());
    }
}
