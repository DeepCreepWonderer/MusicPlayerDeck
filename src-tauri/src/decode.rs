use rodio::source::SeekError;
use rodio::Source;
use std::fs::File;
use std::io::{BufReader, Read, Seek, SeekFrom};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{
    channel, sync_channel, Receiver, RecvTimeoutError, Sender, SyncSender, TryRecvError,
};
use std::time::{Duration, Instant};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{Decoder, DecoderOptions};
use symphonia::core::formats::{FormatOptions, FormatReader, SeekMode, SeekTo};
use symphonia::core::io::{MediaSource, MediaSourceStream};
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;
use symphonia::core::units::Time;

const CHUNKS: usize = 20;
const PRIME_TIMEOUT: Duration = Duration::from_secs(3);
const OFFLINE_WAIT: Duration = Duration::from_secs(3600);

pub static UNDERRUNS: AtomicU64 = AtomicU64::new(0);

struct FileSource {
    inner: BufReader<File>,
    len: u64,
}
impl Read for FileSource {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        self.inner.read(buf)
    }
}
impl Seek for FileSource {
    fn seek(&mut self, pos: SeekFrom) -> std::io::Result<u64> {
        self.inner.seek(pos)
    }
}
impl MediaSource for FileSource {
    fn is_seekable(&self) -> bool {
        true
    }
    fn byte_len(&self) -> Option<u64> {
        Some(self.len)
    }
}

#[cfg(test)]
#[derive(Default)]
struct Hooks {
    delay_ms: AtomicU64,
    panic: std::sync::atomic::AtomicBool,
}

struct Dec {
    format: Box<dyn FormatReader>,
    decoder: Box<dyn Decoder>,
    track_id: u32,
    #[cfg(test)]
    hooks: std::sync::Arc<Hooks>,
}

fn probe(path: &Path) -> Option<(Dec, u32, u16, Option<Duration>)> {
    let file = File::open(path).ok()?;
    let len = file.metadata().ok()?.len();
    let src = FileSource {
        inner: BufReader::new(file),
        len,
    };
    let mss = MediaSourceStream::new(Box::new(src), Default::default());
    let mut hint = Hint::new();
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        hint.with_extension(ext);
    }
    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            mss,
            &FormatOptions {
                enable_gapless: true,
                ..Default::default()
            },
            &MetadataOptions::default(),
        )
        .ok()?;
    let format = probed.format;
    let track = format
        .tracks()
        .iter()
        .find(|t| t.codec_params.sample_rate.is_some())
        .or_else(|| format.tracks().first())?;
    let track_id = track.id;
    let sample_rate = track.codec_params.sample_rate.unwrap_or(44100);
    let channels = track
        .codec_params
        .channels
        .map(|c| c.count() as u16)
        .unwrap_or(2);
    let dur = match (track.codec_params.n_frames, track.codec_params.sample_rate) {
        (Some(n), Some(sr)) if sr > 0 => Some(Duration::from_secs_f64(n as f64 / sr as f64)),
        _ => None,
    };
    let decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .ok()?;
    let dec = Dec {
        format,
        decoder,
        track_id,
        #[cfg(test)]
        hooks: Default::default(),
    };
    Some((dec, sample_rate, channels, dur))
}

impl Dec {
    fn seek(&mut self, pos: Duration) {
        let secs = pos.as_secs();
        let frac = pos.subsec_nanos() as f64 / 1_000_000_000.0;
        let _ = self.format.seek(
            SeekMode::Accurate,
            SeekTo::Time {
                time: Time::new(secs, frac),
                track_id: Some(self.track_id),
            },
        );
        self.decoder.reset();
    }

    fn decode(&mut self, out: &mut Vec<f32>) -> bool {
        #[cfg(test)]
        {
            std::thread::sleep(Duration::from_millis(self.hooks.delay_ms.load(Ordering::SeqCst)));
            assert!(!self.hooks.panic.load(Ordering::SeqCst), "test: decoder panic");
        }
        loop {
            let packet = match self.format.next_packet() {
                Ok(p) => p,
                Err(_) => return false,
            };
            if packet.track_id() != self.track_id {
                continue;
            }
            match self.decoder.decode(&packet) {
                Ok(decoded) => {
                    let spec = *decoded.spec();
                    let mut sb = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
                    sb.copy_interleaved_ref(decoded);
                    if !sb.samples().is_empty() {
                        out.extend_from_slice(sb.samples());
                        return true;
                    }
                }
                Err(_) => continue,
            }
        }
    }
}

pub fn packets(
    path: &Path,
) -> Option<(u32, u16, Option<Duration>, impl FnMut(&mut Vec<f32>) -> bool)> {
    let (mut dec, sample_rate, channels, dur) = probe(path)?;
    Some((sample_rate, channels, dur, move |out: &mut Vec<f32>| dec.decode(out)))
}

struct Block {
    gen: u64,
    data: Vec<f32>,
    last: bool,
}

fn decode_loop(
    mut dec: Dec,
    chunk: usize,
    req: Receiver<(u64, Duration)>,
    tx: SyncSender<Block>,
    back: Receiver<Vec<f32>>,
) {
    let mut gen = 0;
    let mut done = false;
    let mut pend = Vec::new();
    loop {
        let mut seek = None;
        if done {
            match req.recv() {
                Ok(r) => seek = Some(r),
                Err(_) => return,
            }
        }
        loop {
            match req.try_recv() {
                Ok(r) => seek = Some(r),
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => return,
            }
        }
        if let Some((g, pos)) = seek {
            gen = g;
            dec.seek(pos);
            pend.clear();
        }
        done = !dec.decode(&mut pend);
        while done || pend.len() >= chunk {
            let n = pend.len().min(chunk);
            let last = done && n == pend.len();
            let mut data: Vec<f32> = back.try_recv().unwrap_or_default();
            data.clear();
            data.extend(pend.drain(..n));
            if tx.send(Block { gen, data, last }).is_err() {
                return;
            }
            if last {
                break;
            }
        }
    }
}

pub struct AudioSource {
    sample_rate: u32,
    channels: u16,
    dur: Option<Duration>,
    req: Sender<(u64, Duration)>,
    rx: Receiver<Block>,
    back: SyncSender<Vec<f32>>,
    gen: u64,
    buf: Vec<f32>,
    idx: usize,
    last: bool,
    pad: u16,
    wait: Duration,
    #[cfg(test)]
    hooks: std::sync::Arc<Hooks>,
}

impl AudioSource {
    pub fn open(path: &Path) -> Option<AudioSource> {
        let (dec, sample_rate, channels, dur) = probe(path)?;
        let chunk = (sample_rate / 10).max(1) as usize * channels.max(1) as usize;
        let (req, req_rx) = channel();
        let (tx, rx) = sync_channel(CHUNKS);
        let (back, back_rx) = sync_channel(CHUNKS + 2);
        #[cfg(test)]
        let hooks = dec.hooks.clone();
        std::thread::Builder::new()
            .name("decode".into())
            .spawn(move || decode_loop(dec, chunk, req_rx, tx, back_rx))
            .ok()?;
        Some(AudioSource {
            sample_rate,
            channels,
            dur,
            req,
            rx,
            back,
            gen: 0,
            buf: Vec::new(),
            idx: 0,
            last: false,
            pad: 0,
            wait: Duration::ZERO,
            #[cfg(test)]
            hooks,
        })
    }

    pub fn blocking(mut self) -> Self {
        self.wait = OFFLINE_WAIT;
        self
    }

    pub fn seek(&mut self, pos: Duration) {
        self.gen += 1;
        self.idx = self.buf.len();
        self.last = false;
        self.pad = 0;
        let _ = self.req.send((self.gen, pos));
        self.pull(Duration::ZERO);
    }

    pub fn prime(&mut self) {
        if self.idx >= self.buf.len() && !self.last {
            self.pull(PRIME_TIMEOUT);
        }
    }

    fn pull(&mut self, wait: Duration) -> bool {
        let until = Instant::now() + wait;
        loop {
            let got = if wait.is_zero() {
                self.rx
                    .try_recv()
                    .map_err(|e| e == TryRecvError::Disconnected)
            } else {
                self.rx
                    .recv_timeout(until.saturating_duration_since(Instant::now()))
                    .map_err(|e| e == RecvTimeoutError::Disconnected)
            };
            match got {
                Ok(b) => {
                    let old = std::mem::replace(&mut self.buf, b.data);
                    if old.capacity() > 0 {
                        let _ = self.back.try_send(old);
                    }
                    if b.gen == self.gen {
                        self.idx = 0;
                        self.last = b.last;
                        return true;
                    }
                    self.idx = self.buf.len();
                }
                Err(gone) => {
                    self.last |= gone;
                    return false;
                }
            }
        }
    }
}

impl Iterator for AudioSource {
    type Item = f32;
    #[inline]
    fn next(&mut self) -> Option<f32> {
        if self.pad > 0 {
            self.pad -= 1;
            return Some(0.0);
        }
        while self.idx >= self.buf.len() {
            if self.last {
                return None;
            }
            if !self.pull(self.wait) && !self.last {
                UNDERRUNS.fetch_add(1, Ordering::Relaxed);
                self.pad = self.channels.max(1) - 1;
                return Some(0.0);
            }
        }
        let s = self.buf[self.idx];
        self.idx += 1;
        Some(s)
    }
}

impl Source for AudioSource {
    fn current_frame_len(&self) -> Option<usize> {
        None
    }
    fn channels(&self) -> u16 {
        self.channels
    }
    fn sample_rate(&self) -> u32 {
        self.sample_rate
    }
    fn total_duration(&self) -> Option<Duration> {
        self.dur
    }
    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.seek(pos);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::resample::Resampler;
    use std::path::PathBuf;
    use std::sync::Arc;

    const RATE: u32 = 48000;

    fn wav(name: &str, frames: u32) -> PathBuf {
        let p = std::env::temp_dir().join(format!("mpdeck-dec-{}-{name}.wav", std::process::id()));
        let mut b = Vec::new();
        b.extend_from_slice(b"RIFF");
        b.extend_from_slice(&(36 + frames * 4).to_le_bytes());
        b.extend_from_slice(b"WAVEfmt ");
        for v in [16u32, 0x0002_0001, RATE, RATE * 4, 0x0010_0004] {
            b.extend_from_slice(&v.to_le_bytes());
        }
        b.extend_from_slice(b"data");
        b.extend_from_slice(&(frames * 4).to_le_bytes());
        for i in 0..frames {
            b.extend_from_slice(&((i % 20000) as i16 + 1).to_le_bytes());
            b.extend_from_slice(&(-((i % 17000) as i16) - 1).to_le_bytes());
        }
        std::fs::write(&p, b).unwrap();
        p
    }

    fn direct(p: &Path, at: Option<Duration>) -> Vec<f32> {
        let mut dec = probe(p).unwrap().0;
        if let Some(at) = at {
            dec.seek(at);
        }
        let mut out = Vec::new();
        while dec.decode(&mut out) {}
        out
    }

    fn open(p: &Path) -> AudioSource {
        AudioSource::open(p).unwrap()
    }

    fn secs(s: u64) -> Duration {
        Duration::from_secs(s)
    }

    fn exited(w: &std::sync::Weak<Hooks>) -> bool {
        let t = Instant::now();
        while w.strong_count() > 0 && t.elapsed() < secs(1) {
            std::thread::sleep(Duration::from_millis(5));
        }
        w.strong_count() == 0
    }

    #[test]
    fn matches_direct_decode_seek_and_after_eof() {
        let p = wav("exact", RATE * 6 + 123);
        let all = direct(&p, None);
        assert_eq!(all.len(), (RATE as usize * 6 + 123) * 2);
        let mut a = open(&p).blocking();
        assert!(a.by_ref().eq(all.iter().copied()));
        a.seek(secs(3));
        let mid = direct(&p, Some(secs(3)));
        assert!(!mid.is_empty() && mid.len() < all.len());
        assert!(a.by_ref().eq(mid.iter().copied()));
        let mut b = open(&p).blocking();
        b.seek(secs(3));
        assert!(b.eq(mid.iter().copied()));
        a.seek(Duration::ZERO);
        assert!(a.eq(all.iter().copied()));
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn rapid_seek_on_full_buffer_lands_on_last() {
        let p = wav("rapid", RATE * 8);
        let want = direct(&p, Some(secs(2)));
        let mut a = open(&p);
        a.prime();
        a.by_ref().take(1000).for_each(drop);
        std::thread::sleep(Duration::from_millis(200));
        for s in [5, 1, 6, 2] {
            a.seek(secs(s));
        }
        std::thread::sleep(Duration::from_millis(200));
        let a = a.blocking();
        assert!(a.eq(want.iter().copied()));
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn slow_read_pads_whole_frames_without_blocking() {
        let p = wav("slow", RATE * 6);
        let want = direct(&p, Some(secs(1)));
        let before = UNDERRUNS.load(Ordering::Relaxed);
        let mut a = open(&p);
        a.hooks.delay_ms.store(60, Ordering::SeqCst);
        a.seek(secs(1));
        let t = Instant::now();
        for _ in 0..2000 {
            assert_eq!(a.next(), Some(0.0));
        }
        assert!(t.elapsed() < Duration::from_millis(50), "{:?}", t.elapsed());
        let (mut got, mut gaps, t) = (0, 0, Instant::now());
        while got < RATE as usize {
            let f = [a.next().unwrap(), a.next().unwrap()];
            if f == [0.0, 0.0] {
                gaps += 1;
                std::thread::sleep(Duration::from_micros(200));
            } else {
                assert_eq!(f, [want[got], want[got + 1]], "at {got}");
                got += 2;
            }
            assert!(t.elapsed() < secs(30), "stuck at {got}");
        }
        assert!(gaps > 0);
        assert!(UNDERRUNS.load(Ordering::Relaxed) > before);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn primed_start_has_no_silence_through_resampler() {
        let p = wav("prime", RATE * 3);
        for at in [None, Some(secs(1))] {
            let mk = |a: AudioSource| {
                let mut a = a;
                if let Some(at) = at {
                    a.seek(at);
                }
                a.prime();
                a
            };
            for rate in [RATE, 44100] {
                let want: Vec<f32> = Resampler::new(mk(open(&p)).blocking(), rate).take(2000).collect();
                let got: Vec<f32> = Resampler::new(mk(open(&p)), rate).take(2000).collect();
                assert!(got == want, "at={at:?} rate={rate}");
            }
        }
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn decoder_panic_ends_the_track() {
        let p = wav("panic", RATE * 6);
        let mut a = open(&p);
        a.prime();
        a.hooks.panic.store(true, Ordering::SeqCst);
        a.seek(secs(1));
        let t = Instant::now();
        while a.next().is_some() {
            assert!(t.elapsed() < secs(2), "silent forever");
        }
        a.seek(Duration::ZERO);
        assert_eq!(a.blocking().next(), None);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn drop_stops_the_thread() {
        let long = wav("drop-long", RATE * 8);
        let short = wav("drop-short", 100);
        let weak: Vec<_> = (0..100)
            .map(|i| {
                let a = open(if i % 2 == 0 { &long } else { &short });
                Arc::downgrade(&a.hooks)
            })
            .collect();
        assert!(weak.iter().all(exited));
        for p in [&long, &short] {
            let mut a = open(p);
            a.prime();
            std::thread::sleep(Duration::from_millis(200));
            let w = Arc::downgrade(&a.hooks);
            assert!(w.strong_count() == 2, "thread should be waiting");
            drop(a);
            assert!(exited(&w));
        }
        let _ = std::fs::remove_file(long);
        let _ = std::fs::remove_file(short);
    }
}
