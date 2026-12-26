use crate::ramp::Ramp;
use std::time::Duration;

pub trait ExSource: Send {
    fn next_sample(&mut self) -> Option<f32>;
    fn seek(&mut self, pos: Duration);
    fn channels(&self) -> u16;
    fn sample_rate(&self) -> u32;
    fn take_deferred(&mut self) -> Option<Box<dyn ExSource>> {
        None
    }
}

#[derive(Clone, Copy)]
pub enum Fmt {
    F32,
    S32,
    S24In32,
    S24,
    S16,
}
impl Fmt {
    pub fn bits(&self) -> u16 {
        match self {
            Fmt::F32 | Fmt::S32 | Fmt::S24In32 => 32,
            Fmt::S24 => 24,
            Fmt::S16 => 16,
        }
    }
    pub fn valid_bits(&self) -> u16 {
        match self {
            Fmt::S24In32 => 24,
            _ => self.bits(),
        }
    }
    pub fn label(&self) -> &'static str {
        match self {
            Fmt::F32 => "32-bit Float",
            Fmt::S32 => "32-bit",
            Fmt::S24In32 | Fmt::S24 => "24-bit",
            Fmt::S16 => "16-bit",
        }
    }
    #[inline]
    pub fn write(&self, s: f32, out: &mut [u8], o: usize) {
        let v = s.clamp(-1.0, 1.0);
        let x = v as f64;
        match self {
            Fmt::F32 => out[o..o + 4].copy_from_slice(&v.to_le_bytes()),
            Fmt::S32 => {
                let i = (x * 2_147_483_648.0).round() as i32;
                out[o..o + 4].copy_from_slice(&i.to_le_bytes());
            }
            Fmt::S24In32 => out[o..o + 4].copy_from_slice(&(to_s24(x) << 8).to_le_bytes()),
            Fmt::S24 => out[o..o + 3].copy_from_slice(&to_s24(x).to_le_bytes()[0..3]),
            Fmt::S16 => {
                let mut y = x * 32768.0;
                if y.fract() != 0.0 {
                    y = (y + tpdf()).round();
                }
                out[o..o + 2].copy_from_slice(&(y as i16).to_le_bytes());
            }
        }
    }
}

#[inline]
fn to_s24(x: f64) -> i32 {
    ((x * 8_388_608.0).round() as i32).min(8_388_607)
}

const DITHER_SEED: u32 = 0x9E37_79B9;
thread_local!(static SEED: std::cell::Cell<u32> = const { std::cell::Cell::new(DITHER_SEED) });

#[cfg(test)]
pub(crate) fn reset_dither() {
    SEED.with(|c| c.set(DITHER_SEED));
}

#[inline]
fn tpdf() -> f64 {
    SEED.with(|c| {
        let mut s = c.get();
        let mut next = || {
            s ^= s << 13;
            s ^= s >> 17;
            s ^= s << 5;
            s as f64 / 4_294_967_296.0
        };
        let d = next() - next();
        c.set(s);
        d
    })
}

pub struct Fill {
    pub ended: bool,
    pub samples: usize,
}

#[allow(clippy::too_many_arguments)]
pub fn fill_ramped(
    out: &mut [u8],
    frames: usize,
    ch: usize,
    fmt: Fmt,
    src: &mut dyn ExSource,
    gain: f32,
    ramp: &mut Ramp,
    target: f32,
) -> Fill {
    let bps = fmt.bits() as usize / 8;
    let mut ended = false;
    let mut samples = 0usize;
    let mut o = 0usize;
    if ramp.silent(target) {
        for _ in 0..frames * ch {
            fmt.write(0.0, out, o);
            o += bps;
        }
        return Fill { ended, samples };
    }
    for _ in 0..frames {
        let g = ramp.tick(target);
        if g == 0.0 && target == 0.0 {
            for _ in 0..ch {
                fmt.write(0.0, out, o);
                o += bps;
            }
            continue;
        }
        for _ in 0..ch {
            let s = if ended {
                0.0
            } else {
                match src.next_sample() {
                    Some(v) => {
                        samples += 1;
                        v * gain * g
                    }
                    None => {
                        ended = true;
                        0.0
                    }
                }
            };
            fmt.write(s, out, o);
            o += bps;
        }
    }
    Fill { ended, samples }
}

#[cfg(test)]
pub fn fill_bytes(
    out: &mut [u8],
    frames: usize,
    ch: usize,
    fmt: Fmt,
    src: &mut dyn ExSource,
    gain: f32,
) -> Fill {
    fill_ramped(out, frames, ch, fmt, src, gain, &mut Ramp::unity(), 1.0)
}

#[cfg(not(windows))]
pub struct ExclusiveSink;
#[cfg(not(windows))]
impl ExclusiveSink {
    pub fn desc(&self) -> String {
        String::new()
    }
    pub fn open(
        _device_name: &Option<String>,
        _src: Box<dyn ExSource>,
        _start_pos: Duration,
        _vol: std::sync::Arc<std::sync::atomic::AtomicU32>,
        _paused: bool,
    ) -> Option<ExclusiveSink> {
        None
    }
    pub fn replace(&self, _src: Box<dyn ExSource>, _start_pos: Duration) {}
    pub fn pause(&self) {}
    pub fn resume(&self) {}
    pub fn seek(&self, _pos: Duration) {}
    pub fn empty(&self) -> bool {
        true
    }
    pub fn is_paused(&self) -> bool {
        false
    }
    pub fn failed(&self) -> bool {
        false
    }
    pub fn starting(&self) -> bool {
        false
    }
    pub fn unheard(&self) -> bool {
        false
    }
}

#[cfg(any(windows, test))]
struct Pending<T> {
    seek: Option<Duration>,
    replace: Option<T>,
}

#[cfg(any(windows, test))]
impl<T> Pending<T> {
    fn new() -> Self {
        Pending { seek: None, replace: None }
    }
    fn seek(&mut self, pos: Duration) {
        self.seek = Some(pos);
    }
    fn replace(&mut self, src: T, start: Duration) {
        self.replace = Some(src);
        self.seek = (start > Duration::ZERO).then_some(start);
    }
    fn replacing(&self) -> bool {
        self.replace.is_some()
    }
    fn dirty(&self) -> bool {
        self.seek.is_some() || self.replacing()
    }
    fn take_seek(&mut self) -> Option<Duration> {
        if self.replacing() {
            None
        } else {
            self.seek.take()
        }
    }
    fn take_replace(&mut self) -> Option<T> {
        self.replace.take()
    }
    fn take_reopen_pos(&mut self) -> Duration {
        self.seek.take().unwrap_or_default()
    }
}

#[cfg(windows)]
pub use imp::ExclusiveSink;

#[cfg(windows)]
mod imp {
use super::{fill_ramped, ExSource, Fmt, Pending};
use crate::ramp::Ramp;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use windows::core::{GUID, PCWSTR};
use windows::Win32::Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0};
use windows::Win32::Media::Audio::{
    eConsole, eRender, IAudioClient, IAudioRenderClient, IMMDevice, IMMDeviceEnumerator,
    MMDeviceEnumerator, AUDCLNT_SHAREMODE_EXCLUSIVE, AUDCLNT_STREAMFLAGS_EVENTCALLBACK,
    DEVICE_STATE_ACTIVE, WAVEFORMATEX, WAVEFORMATEXTENSIBLE,
};
use windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc;
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED, STGM_READ,
};
use windows::Win32::System::Threading::{CreateEventW, WaitForSingleObject};
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;

const WAVE_FORMAT_EXTENSIBLE: u16 = 0xFFFE;
const AUDCLNT_E_BUFFER_SIZE_NOT_ALIGNED: i32 = -2004287463;
const AUDCLNT_E_UNSUPPORTED_FORMAT: i32 = -2004287480;

struct Ev(HANDLE);
impl Drop for Ev {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.0).ok();
        }
    }
}

fn subtype_pcm() -> GUID {
    GUID::from_values(1, 0, 0x10, [0x80, 0, 0, 0xAA, 0, 0x38, 0x9B, 0x71])
}
fn subtype_float() -> GUID {
    GUID::from_values(3, 0, 0x10, [0x80, 0, 0, 0xAA, 0, 0x38, 0x9B, 0x71])
}

enum ExCmd {
    Pause,
    Resume,
    Seek(Duration),
    Replace(Box<dyn ExSource>, Duration),
    Stop,
}

pub struct ExclusiveSink {
    tx: Sender<ExCmd>,
    empty: Arc<AtomicBool>,
    paused: Arc<AtomicBool>,
    failed: Arc<AtomicBool>,
    swap: Arc<AtomicBool>,
    starting: Arc<AtomicBool>,
    join: Option<std::thread::JoinHandle<()>>,
    desc: Arc<Mutex<String>>,
}

impl ExclusiveSink {
    pub fn open(
        device_name: &Option<String>,
        src: Box<dyn ExSource>,
        start_pos: Duration,
        vol: Arc<AtomicU32>,
        start_paused: bool,
    ) -> Option<ExclusiveSink> {
        let (tx, rx) = channel::<ExCmd>();
        let (init_tx, init_rx) = channel::<Option<String>>();
        let empty = Arc::new(AtomicBool::new(false));
        let paused = Arc::new(AtomicBool::new(start_paused));
        let failed = Arc::new(AtomicBool::new(false));
        let swap = Arc::new(AtomicBool::new(false));
        let starting = Arc::new(AtomicBool::new(false));
        let name = device_name.clone();
        let empty_t = empty.clone();
        let failed_t = failed.clone();
        let swap_t = swap.clone();
        let starting_t = starting.clone();
        let vol_t = vol.clone();
        let desc = Arc::new(Mutex::new(String::new()));
        let desc_t = desc.clone();

        let join = std::thread::spawn(move || {
            render_thread(
                name, src, start_pos, vol_t, rx, init_tx, empty_t, start_paused, failed_t, swap_t,
                desc_t, starting_t,
            );
        });

        match init_rx.recv_timeout(Duration::from_secs(5)) {
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                let _ = tx.send(ExCmd::Stop);
                None
            }
            Ok(Some(_)) => Some(ExclusiveSink {
                tx,
                empty,
                paused,
                failed,
                swap,
                starting,
                join: Some(join),
                desc,
            }),
            _ => {
                let _ = join.join();
                None
            }
        }
    }

    pub fn desc(&self) -> String {
        self.desc.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }
    pub fn pause(&self) {
        self.paused.store(true, Ordering::SeqCst);
        let _ = self.tx.send(ExCmd::Pause);
    }
    pub fn resume(&self) {
        self.paused.store(false, Ordering::SeqCst);
        let _ = self.tx.send(ExCmd::Resume);
    }
    pub fn seek(&self, pos: Duration) {
        let _ = self.tx.send(ExCmd::Seek(pos));
    }
    pub fn replace(&self, src: Box<dyn ExSource>, start_pos: Duration) {
        self.swap.store(true, Ordering::SeqCst);
        self.paused.store(false, Ordering::SeqCst);
        let _ = self.tx.send(ExCmd::Replace(src, start_pos));
    }
    pub fn empty(&self) -> bool {
        self.empty.load(Ordering::Relaxed) && !self.swap.load(Ordering::SeqCst)
    }
    pub fn is_paused(&self) -> bool {
        self.paused.load(Ordering::Relaxed)
    }
    pub fn starting(&self) -> bool {
        self.starting.load(Ordering::SeqCst)
    }
    pub fn unheard(&self) -> bool {
        self.starting() || self.swap.load(Ordering::SeqCst)
    }
    pub fn failed(&self) -> bool {
        self.failed.load(Ordering::Relaxed)
    }
}

impl Drop for ExclusiveSink {
    fn drop(&mut self) {
        let _ = self.tx.send(ExCmd::Stop);
        if let Some(j) = self.join.take() {
            let _ = j.join();
        }
    }
}

fn friendly_name(dev: &IMMDevice) -> Option<String> {
    unsafe {
        let store = dev.OpenPropertyStore(STGM_READ).ok()?;
        let pv = store.GetValue(&PKEY_Device_FriendlyName).ok()?;
        let s = PropVariantToStringAlloc(&pv).ok()?;
        let out = s.to_string().ok();
        windows::Win32::System::Com::CoTaskMemFree(Some(s.0 as *const _));
        out
    }
}

fn pick_device(enumerator: &IMMDeviceEnumerator, name: &Option<String>) -> Option<IMMDevice> {
    unsafe {
        if let Some(want) = name {
            if let Ok(coll) = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) {
                if let Ok(count) = coll.GetCount() {
                    for i in 0..count {
                        if let Ok(dev) = coll.Item(i) {
                            if let Some(n) = friendly_name(&dev) {
                                if n == *want || want.starts_with(&n) || n.starts_with(want) {
                                    return Some(dev);
                                }
                            }
                        }
                    }
                }
            }
        }
        enumerator.GetDefaultAudioEndpoint(eRender, eConsole).ok()
    }
}

fn make_wfx(fmt: Fmt, channels: u16, rate: u32) -> WAVEFORMATEXTENSIBLE {
    let bits = fmt.bits();
    let block = channels * (bits / 8);
    let mut wfx: WAVEFORMATEXTENSIBLE = unsafe { std::mem::zeroed() };
    wfx.Format = WAVEFORMATEX {
        wFormatTag: WAVE_FORMAT_EXTENSIBLE,
        nChannels: channels,
        nSamplesPerSec: rate,
        nAvgBytesPerSec: rate * block as u32,
        nBlockAlign: block,
        wBitsPerSample: bits,
        cbSize: 22,
    };
    wfx.Samples.wValidBitsPerSample = fmt.valid_bits();
    wfx.dwChannelMask = if channels >= 2 { (1u32 << channels) - 1 } else { 4 };
    wfx.SubFormat = match fmt {
        Fmt::F32 => subtype_float(),
        _ => subtype_pcm(),
    };
    wfx
}

fn negotiate(client: &IAudioClient, channels: u16, rate: u32) -> Option<(Fmt, WAVEFORMATEXTENSIBLE)> {
    for fmt in [Fmt::F32, Fmt::S32, Fmt::S24In32, Fmt::S24, Fmt::S16] {
        let wfx = make_wfx(fmt, channels, rate);
        let hr = unsafe {
            client.IsFormatSupported(
                AUDCLNT_SHAREMODE_EXCLUSIVE,
                &wfx.Format as *const WAVEFORMATEX,
                None,
            )
        };
        if hr.is_ok() {
            return Some((fmt, wfx));
        }
    }
    None
}

enum StreamEnd {
    Done,
    Reopen(Box<dyn ExSource>, bool, Duration, bool),
}

#[allow(clippy::too_many_arguments)]
fn render_thread(
    name: Option<String>,
    src: Box<dyn ExSource>,
    start_pos: Duration,
    vol: Arc<AtomicU32>,
    rx: Receiver<ExCmd>,
    init_tx: Sender<Option<String>>,
    empty: Arc<AtomicBool>,
    start_paused: bool,
    failed: Arc<AtomicBool>,
    swap: Arc<AtomicBool>,
    desc: Arc<Mutex<String>>,
    starting: Arc<AtomicBool>,
) {
    unsafe {
        use windows::Win32::System::Threading::{
            GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_TIME_CRITICAL,
        };
        let _ = SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL);
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let mut init_tx = Some(init_tx);
        let mut src = src;
        let mut start_pos = start_pos;
        let mut paused0 = start_paused;
        let mut fade_in = true;
        let mut gap_since: Option<std::time::Instant> = None;
        loop {
            match run_stream(
                &name, src, start_pos, &vol, &rx, &mut init_tx, &empty, &failed, &swap, &desc,
                gap_since, paused0, fade_in, &starting,
            ) {
                Ok(StreamEnd::Reopen(next, fi, at, play)) => {
                    src = next;
                    start_pos = at;
                    gap_since = Some(std::time::Instant::now());
                    paused0 = !play;
                    fade_in = fi;
                }
                Ok(StreamEnd::Done) => break,
                Err(_) => {
                    match init_tx.take() {
                        Some(tx) => {
                            let _ = tx.send(None);
                        }
                        None => failed.store(true, Ordering::Relaxed),
                    }
                    break;
                }
            }
        }
    }
}

#[allow(clippy::too_many_arguments)]
unsafe fn run_stream(
    name: &Option<String>,
    mut src: Box<dyn ExSource>,
    start_pos: Duration,
    vol: &Arc<AtomicU32>,
    rx: &Receiver<ExCmd>,
    init_tx: &mut Option<Sender<Option<String>>>,
    empty: &Arc<AtomicBool>,
    failed: &Arc<AtomicBool>,
    swap: &Arc<AtomicBool>,
    desc_out: &Arc<Mutex<String>>,
    gap_since: Option<std::time::Instant>,
    paused0: bool,
    fade_in: bool,
    starting: &AtomicBool,
) -> windows::core::Result<StreamEnd> {
    let _ = &gap_since;
    let mut start_pos = start_pos;
    let mut want_play = !paused0;
    let mut stopping = false;
    let mut pending: Pending<Box<dyn ExSource>> = Pending::new();
    if init_tx.is_none() {
        while let Ok(cmd) = rx.try_recv() {
            match cmd {
                ExCmd::Stop => return Ok(StreamEnd::Done),
                ExCmd::Pause => want_play = false,
                ExCmd::Resume => want_play = true,
                ExCmd::Seek(p) => start_pos = p,
                ExCmd::Replace(n, at) => {
                    src = n;
                    start_pos = at;
                    want_play = true;
                }
            }
        }
    }

    let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
    let device = pick_device(&enumerator, name)
        .ok_or_else(|| windows::core::Error::from_hresult(windows::core::HRESULT(-1)))?;

    let channels = src.channels().max(1);
    let rate = src.sample_rate().max(1);

    let mut client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
    let (fmt, wfx) = negotiate(&client, channels, rate).ok_or_else(|| {
        windows::core::Error::from_hresult(windows::core::HRESULT(AUDCLNT_E_UNSUPPORTED_FORMAT))
    })?;

    let mut def_period: i64 = 0;
    let mut min_period: i64 = 0;
    client.GetDevicePeriod(Some(&mut def_period), Some(&mut min_period))?;

    let mut period = if def_period > 0 { def_period } else { min_period };
    let initialize = |c: &IAudioClient, p: i64| {
        c.Initialize(
            AUDCLNT_SHAREMODE_EXCLUSIVE,
            AUDCLNT_STREAMFLAGS_EVENTCALLBACK,
            p,
            p,
            &wfx.Format as *const WAVEFORMATEX,
            None,
        )
    };
    let mut init = initialize(&client, period);
    if let Err(e) = &init {
        if e.code().0 == AUDCLNT_E_BUFFER_SIZE_NOT_ALIGNED {
            let frames = client.GetBufferSize().unwrap_or(0);
            if frames > 0 {
                period = ((10_000.0 * 1000.0 / rate as f64 * frames as f64) + 0.5) as i64;
                client = device.Activate(CLSCTX_ALL, None)?;
                init = initialize(&client, period);
            }
        }
    }
    if init.is_err() && period != min_period && min_period > 0 {
        client = device.Activate(CLSCTX_ALL, None)?;
        period = min_period;
        init = initialize(&client, period);
    }
    init?;

    let event = Ev(CreateEventW(None, false, false, PCWSTR::null())?);
    client.SetEventHandle(event.0)?;
    let buf_frames = client.GetBufferSize()?;
    let render: IAudioRenderClient = client.GetService()?;

    if start_pos > Duration::ZERO {
        src.seek(start_pos);
    }

    let desc = format!("{} · {:.1}kHz", fmt.label(), rate as f64 / 1000.0);
    *desc_out.lock().unwrap_or_else(|e| e.into_inner()) = desc.clone();
    empty.store(false, Ordering::Relaxed);
    swap.store(false, Ordering::SeqCst);
    if let Some(tx) = init_tx.take() {
        let _ = tx.send(Some(desc));
    }

    let ch = channels as usize;
    let block = wfx.Format.nBlockAlign as usize;
    let total_bytes = buf_frames as usize * block;
    let period_ms = (buf_frames as u64 * 1000 / rate as u64).max(1);

    let mut ramp = Ramp::new(rate, 0.0);
    let mut next_level = if fade_in { 0.0f32 } else { 1.0f32 };
    let mut running = false;
    let mut zero_fills = 0u32;
    let mut idle_since: Option<std::time::Instant> = None;
    let mut stall_ticks = 0u32;
    loop {
        while let Ok(cmd) = rx.try_recv() {
            match cmd {
                ExCmd::Stop => stopping = true,
                ExCmd::Pause => want_play = false,
                ExCmd::Resume => want_play = true,
                ExCmd::Seek(p) => pending.seek(p),
                ExCmd::Replace(n, at) => {
                    pending.replace(n, at);
                    want_play = true;
                }
            }
        }
        if stopping && !running {
            return Ok(StreamEnd::Done);
        }
        if !running {
            if !want_play {
                next_level = 0.0;
                if let Some(p) = pending.take_seek() {
                    src.seek(p);
                    empty.store(false, Ordering::Relaxed);
                }
                std::thread::sleep(Duration::from_millis(6));
                continue;
            }
            starting.store(true, Ordering::SeqCst);
            let _ = client.Reset();
            ramp.reset(next_level);
            next_level = 0.0;
            if let Some(n) = pending.take_replace() {
                if n.channels().max(1) == channels && n.sample_rate().max(1) == rate {
                    src = n;
                    empty.store(false, Ordering::Relaxed);
                    swap.store(false, Ordering::SeqCst);
                } else {
                    return Ok(StreamEnd::Reopen(n, true, pending.take_reopen_pos(), want_play));
                }
            }
            if let Some(p) = pending.take_seek() {
                src.seek(p);
                empty.store(false, Ordering::Relaxed);
            }
            match fill_buffer(&render, buf_frames, ch, total_bytes, fmt, &mut src, vol, &mut ramp, 1.0) {
                None => {
                    failed.store(true, Ordering::Relaxed);
                    return Ok(StreamEnd::Done);
                }
                Some(f) if f.ended => {
                    if let Some(next) = src.take_deferred() {
                        return Ok(StreamEnd::Reopen(next, false, Duration::ZERO, want_play));
                    }
                    empty.store(true, Ordering::Relaxed);
                }
                Some(_) => {}
            }
            if client.Start().is_err() {
                failed.store(true, Ordering::Relaxed);
                return Ok(StreamEnd::Done);
            }
            #[cfg(feature = "gapless-probe")]
            if let Some(t) = gap_since {
                crate::gapless::probe::note_reopen_gap(t.elapsed().as_micros() as u64);
            }
            starting.store(false, Ordering::SeqCst);
            running = true;
            zero_fills = 0;
            idle_since = None;
            continue;
        }
        let dip = pending.dirty();
        let target = if dip || stopping || !want_play { 0.0f32 } else { 1.0f32 };
        let w = WaitForSingleObject(event.0, 200);
        if w != WAIT_OBJECT_0 {
            if stopping {
                let _ = client.Stop();
                return Ok(StreamEnd::Done);
            }
            stall_ticks += 1;
            if stall_ticks >= 15 {
                let _ = client.Stop();
                failed.store(true, Ordering::Relaxed);
                return Ok(StreamEnd::Done);
            }
            continue;
        }
        stall_ticks = 0;
        match fill_buffer(&render, buf_frames, ch, total_bytes, fmt, &mut src, vol, &mut ramp, target) {
            None => {
                let _ = client.Stop();
                failed.store(true, Ordering::Relaxed);
                return Ok(StreamEnd::Done);
            }
            Some(f) if f.ended && !pending.replacing() => {
                if let Some(next) = src.take_deferred() {
                    starting.store(true, Ordering::SeqCst);
                    #[cfg(feature = "gapless-probe")]
                    crate::gapless::probe::note_reopen_pad(
                        ((total_bytes / block) as u64).saturating_sub((f.samples / ch) as u64),
                    );
                    let tail_ms = (f.samples / ch) as u64 * 1000 / rate as u64;
                    std::thread::sleep(Duration::from_millis(tail_ms + period_ms + 2));
                    let _ = client.Stop();
                    return Ok(StreamEnd::Reopen(next, false, Duration::ZERO, want_play));
                }
                empty.store(true, Ordering::Relaxed);
            }
            Some(_) => {}
        }
        if ramp.silent(target) {
            zero_fills += 1;
            if dip {
                let reopen = pending
                    .replace
                    .as_ref()
                    .map(|n| n.channels().max(1) != channels || n.sample_rate().max(1) != rate)
                    .unwrap_or(false);
                if reopen && zero_fills < 2 {
                    continue;
                }
                if let Some(n) = pending.take_replace() {
                    if reopen {
                        starting.store(true, Ordering::SeqCst);
                        let _ = client.Stop();
                        return Ok(StreamEnd::Reopen(n, true, pending.take_reopen_pos(), want_play));
                    }
                    src = n;
                    empty.store(false, Ordering::Relaxed);
                    swap.store(false, Ordering::SeqCst);
                }
                if let Some(p) = pending.take_seek() {
                    src.seek(p);
                    empty.store(false, Ordering::Relaxed);
                }
                zero_fills = 0;
            } else if stopping {
                if zero_fills >= 2 {
                    let _ = client.Stop();
                    return Ok(StreamEnd::Done);
                }
            } else if !want_play {
                let since = *idle_since.get_or_insert_with(std::time::Instant::now);
                if zero_fills >= 2
                    && since.elapsed() >= Duration::from_millis(crate::ramp::IDLE_STOP_MS)
                {
                    let _ = client.Stop();
                    running = false;
                }
            }
        } else {
            zero_fills = 0;
            idle_since = None;
        }
    }
}

#[allow(clippy::too_many_arguments)]
unsafe fn fill_buffer(
    render: &IAudioRenderClient,
    buf_frames: u32,
    ch: usize,
    total_bytes: usize,
    fmt: Fmt,
    src: &mut Box<dyn ExSource>,
    vol: &Arc<AtomicU32>,
    ramp: &mut Ramp,
    target: f32,
) -> Option<super::Fill> {
    let ptr = render.GetBuffer(buf_frames).ok()?;
    let out = std::slice::from_raw_parts_mut(ptr, total_bytes);
    let gain = f32::from_bits(vol.load(Ordering::Relaxed));
    let f = fill_ramped(out, buf_frames as usize, ch, fmt, src.as_mut(), gain, ramp, target);
    render.ReleaseBuffer(buf_frames, 0).ok()?;
    Some(f)
}

}

#[cfg(test)]
mod ramp_fill_tests {
    use super::*;

    struct Half {
        n: usize,
    }
    impl ExSource for Half {
        fn next_sample(&mut self) -> Option<f32> {
            self.n += 1;
            Some(0.5)
        }
        fn seek(&mut self, _pos: Duration) {}
        fn channels(&self) -> u16 {
            2
        }
        fn sample_rate(&self) -> u32 {
            48_000
        }
    }

    #[test]
    fn silent_ramp_leaves_source_untouched() {
        let mut src = Half { n: 0 };
        let mut ramp = Ramp::new(48_000, 0.0);
        let mut buf = vec![0xAAu8; 480 * 2 * 4];
        let f = fill_ramped(&mut buf, 480, 2, Fmt::F32, &mut src, 1.0, &mut ramp, 0.0);
        assert_eq!(src.n, 0);
        assert!(!f.ended);
        assert!(buf.iter().all(|b| *b == 0));
    }

    #[test]
    fn fade_out_reaches_zero_and_stops_consuming() {
        let mut src = Half { n: 0 };
        let mut ramp = Ramp::new(48_000, 1.0);
        let mut buf = vec![0u8; 2400 * 2 * 4];
        fill_ramped(&mut buf, 2400, 2, Fmt::F32, &mut src, 1.0, &mut ramp, 0.0);
        assert!(src.n < 2400 * 2);
        let last = f32::from_le_bytes([buf[buf.len() - 4], buf[buf.len() - 3], buf[buf.len() - 2], buf[buf.len() - 1]]);
        assert_eq!(last, 0.0);
    }

    #[test]
    fn fade_in_settles_at_exact_unity() {
        let mut src = Half { n: 0 };
        let mut ramp = Ramp::new(48_000, 0.0);
        let mut buf = vec![0u8; 2400 * 2 * 4];
        fill_ramped(&mut buf, 2400, 2, Fmt::F32, &mut src, 1.0, &mut ramp, 1.0);
        assert_eq!(&buf[buf.len() - 4..], &0.5f32.to_le_bytes());
    }

    #[test]
    fn unity_ramp_is_bit_exact() {
        let mut src = Half { n: 0 };
        let mut ramp = Ramp::new(48_000, 1.0);
        let mut buf = vec![0u8; 64 * 2 * 4];
        fill_ramped(&mut buf, 64, 2, Fmt::F32, &mut src, 1.0, &mut ramp, 1.0);
        for c in buf.chunks(4) {
            assert_eq!(f32::from_le_bytes([c[0], c[1], c[2], c[3]]), 0.5);
        }
    }
}

#[cfg(test)]
mod bit_exact_tests {
    use super::Fmt;
    use symphonia::core::conv::FromSample;
    use symphonia::core::sample::i24;

    fn enc(fmt: Fmt, v: f32) -> i32 {
        let mut b = [0u8; 4];
        fmt.write(v, &mut b, 0);
        match fmt {
            Fmt::S16 => i16::from_le_bytes([b[0], b[1]]) as i32,
            Fmt::S24 => i32::from_le_bytes([0, b[0], b[1], b[2]]) >> 8,
            _ => i32::from_le_bytes(b),
        }
    }

    #[test]
    fn every_i16_value_round_trips() {
        for s in i16::MIN..=i16::MAX {
            let v = f32::from_sample(s);
            assert_eq!(enc(Fmt::S16, v), s as i32);
            assert_eq!(enc(Fmt::S24, v), (s as i32) << 8);
            assert_eq!(enc(Fmt::S24In32, v), (s as i32) << 16);
            assert_eq!(enc(Fmt::S32, v), (s as i32) << 16);
        }
    }

    #[test]
    fn i24_values_round_trip() {
        let edges = [-8_388_608, -8_388_607, -4_194_304, -257, -256, -1, 0, 1, 255, 256, 4_194_303, 8_388_606, 8_388_607];
        for s in edges.into_iter().chain((-8_388_608..8_388_607).step_by(997)) {
            let v = f32::from_sample(i24(s));
            assert_eq!(enc(Fmt::S24, v), s);
            assert_eq!(enc(Fmt::S24In32, v), s << 8);
            assert_eq!(enc(Fmt::S32, v), s << 8);
        }
    }

    #[test]
    fn full_scale_saturates_without_wrapping() {
        for v in [1.0f32, 1.5, 100.0] {
            assert_eq!(enc(Fmt::S16, v), 32_767);
            assert_eq!(enc(Fmt::S24, v), 8_388_607);
            assert_eq!(enc(Fmt::S24In32, v), 8_388_607 << 8);
            assert_eq!(enc(Fmt::S32, v), i32::MAX);
            assert_eq!(enc(Fmt::S16, -v), -32_768);
            assert_eq!(enc(Fmt::S24, -v), -8_388_608);
            assert_eq!(enc(Fmt::S24In32, -v), i32::MIN);
            assert_eq!(enc(Fmt::S32, -v), i32::MIN);
        }
    }

    #[test]
    fn s16_dither_is_small_and_unbiased() {
        for target in [0.25f64, -0.5, 1000.3, -12345.75] {
            let v = (target / 32768.0) as f32;
            let exact = v as f64 * 32768.0;
            let n = 100_000;
            let mut sum = 0.0;
            for _ in 0..n {
                let e = enc(Fmt::S16, v) as f64 - exact;
                assert!(e.abs() <= 2.0);
                sum += e;
            }
            assert!((sum / n as f64).abs() < 0.02, "{target}: {}", sum / n as f64);
        }
    }
}

#[cfg(test)]
mod pending_tests {
    use super::Pending;
    use std::time::Duration;

    const S: fn(u64) -> Duration = Duration::from_secs;

    #[test]
    fn replace_drops_older_seek() {
        let mut p = Pending::new();
        p.seek(S(30));
        p.replace("new", S(0));
        assert_eq!(p.take_replace(), Some("new"));
        assert_eq!(p.take_seek(), None);
    }

    #[test]
    fn seek_after_replace_is_kept() {
        let mut p = Pending::new();
        p.replace("new", S(0));
        p.seek(S(10));
        assert_eq!(p.take_seek(), None);
        assert_eq!(p.take_replace(), Some("new"));
        assert_eq!(p.take_seek(), Some(S(10)));
    }

    #[test]
    fn track_end_with_pending_replace() {
        let mut p = Pending::new();
        assert!(!p.replacing());
        p.replace("picked", S(0));
        assert!(p.replacing() && p.dirty());
        assert_eq!(p.take_replace(), Some("picked"));
        assert!(!p.dirty());
    }

    #[test]
    fn reopen_carries_position() {
        let mut p = Pending::new();
        p.replace("a", S(42));
        p.take_replace();
        assert_eq!(p.take_reopen_pos(), S(42));
        p.replace("b", S(42));
        p.seek(S(0));
        p.take_replace();
        assert_eq!(p.take_reopen_pos(), S(0));
    }
}
