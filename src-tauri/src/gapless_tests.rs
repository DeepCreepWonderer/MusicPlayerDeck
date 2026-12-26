use super::*;
use crate::wasapi_out::{fill_bytes, ExSource, Fmt};
use rodio::dynamic_mixer::mixer;
use std::collections::HashMap;
use std::path::Path;
use std::sync::OnceLock;

fn songs_dir() -> PathBuf {
    std::env::var("GAPLESS_TEST_SONGS")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../TestSongs"))
}

fn song(prefix: &str) -> Option<PathBuf> {
    let dir = songs_dir();
    for e in std::fs::read_dir(&dir).ok()?.flatten() {
        if e.file_name().to_string_lossy().starts_with(prefix) {
            return Some(e.path());
        }
    }
    eprintln!("SKIP: TestSongs missing {}", prefix);
    None
}

struct Reference {
    samples: Vec<f32>,
    ch: u16,
    rate: u32,
}

fn reference(p: &Path) -> Arc<Reference> {
    static CACHE: OnceLock<Mutex<HashMap<PathBuf, Arc<Reference>>>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    let mut g = cache.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(r) = g.get(p) {
        return r.clone();
    }
    let src = AudioSource::open(p).expect("open reference").blocking();
    let ch = Source::channels(&src);
    let rate = Source::sample_rate(&src);
    let samples: Vec<f32> = src.collect();
    let r = Arc::new(Reference { samples, ch, rate });
    g.insert(p.to_path_buf(), r.clone());
    r
}

struct Ctx {
    gl: GaplessCtx,
    fade: Arc<AtomicU64>,
    eq: Arc<Mutex<EqParams>>,
    bypass: Arc<AtomicBool>,
}

impl Ctx {
    fn new(fade_ms: u64) -> Self {
        Ctx {
            gl: GaplessCtx {
                slot: Arc::new(NextSlot::default()),
                sw: Arc::new(Switches::default()),
                tap: Arc::new(crate::spectrum::SpectrumTap::default()),
                cross: Arc::default(),
            },
            fade: Arc::new(AtomicU64::new(fade_ms)),
            eq: Arc::new(Mutex::new(EqParams::default())),
            bypass: Arc::new(AtomicBool::new(false)),
        }
    }
    fn track(&self, p: &Path, skip_in: bool) -> TrackChain {
        let src = AudioSource::open(p).expect("open track").blocking();
        let eqs = EqSource::new(src, self.eq.clone(), 1.0, self.bypass.clone());
        FadeSource::new(eqs, self.fade.clone(), skip_in, self.gl.slot.ready_flag())
    }
    fn chain(&self, p: &Path, split: bool) -> GaplessChain<TrackChain> {
        GaplessChain::new(
            self.track(p, false),
            self.gl.slot.clone(),
            self.gl.sw.clone(),
            split,
        )
    }
    fn queue(&self, p: &Path, id: u64) {
        let mut src = AudioSource::open(p).expect("open next").blocking();
        src.prime();
        let eqs = EqSource::new(src, self.eq.clone(), 1.0, self.bypass.clone());
        let fs = FadeSource::new(eqs, self.fade.clone(), true, self.gl.slot.ready_flag());
        self.gl.slot.set(Prepared { src: fs, id });
    }
}

fn shared_out(ctx: &Ctx, first: &Path, out_ch: u16, out_rate: u32) -> Vec<f32> {
    let (controller, mut mix) = mixer::<f32>(out_ch, out_rate);
    let (sink, queue_out) = Sink::new_idle();
    controller.add(queue_out);
    for _ in 0..3000 {
        mix.next();
    }
    sink.append(ctx.chain(first, false));
    let mut out = Vec::new();
    loop {
        let v = mix.next().expect("mixer ended");
        if sink.empty() {
            break;
        }
        out.push(v);
    }
    out
}

struct ExclOut {
    bytes: Vec<u8>,
    samples: usize,
    pads: Vec<usize>,
    reopens: usize,
}

fn encode(fmt: Fmt, samples: &[f32]) -> Vec<u8> {
    let bps = fmt.bits() as usize / 8;
    let mut out = vec![0u8; samples.len() * bps];
    for (i, s) in samples.iter().enumerate() {
        fmt.write(*s, &mut out, i * bps);
    }
    out
}

fn excl_out(chain: GaplessChain<TrackChain>, fmt: Fmt, buf_frames: usize) -> ExclOut {
    let bps = fmt.bits() as usize / 8;
    let mut src: Box<dyn ExSource> = Box::new(chain);
    let mut res = ExclOut {
        bytes: Vec::new(),
        samples: 0,
        pads: Vec::new(),
        reopens: 0,
    };
    loop {
        let ch = src.channels() as usize;
        let mut buf = vec![0u8; buf_frames * ch * bps];
        let f = fill_bytes(&mut buf, buf_frames, ch, fmt, src.as_mut(), 1.0);
        res.bytes.extend_from_slice(&buf[..f.samples * bps]);
        res.samples += f.samples;
        if f.ended {
            res.pads.push(buf_frames - f.samples / ch);
            match src.take_deferred() {
                Some(n) => {
                    src = n;
                    res.reopens += 1;
                }
                None => break,
            }
        }
    }
    res
}

struct Diff {
    mismatches: usize,
    first: Option<usize>,
}

fn diff(out: &[f32], expected: &[f32]) -> Diff {
    let n = out.len().min(expected.len());
    let mut mismatches = 0;
    let mut first = None;
    for i in 0..n {
        if out[i].to_bits() != expected[i].to_bits() {
            mismatches += 1;
            if first.is_none() {
                first = Some(i);
            }
        }
    }
    Diff {
        mismatches,
        first,
    }
}

fn natural_zero_frames(a: &[f32], b: &[f32], ch: usize) -> (usize, usize) {
    let mut before = 0;
    for fr in a.chunks_exact(ch).rev() {
        if fr.iter().all(|v| *v == 0.0) {
            before += 1;
        } else {
            break;
        }
    }
    let mut after = 0;
    for fr in b.chunks_exact(ch) {
        if fr.iter().all(|v| *v == 0.0) {
            after += 1;
        } else {
            break;
        }
    }
    (before, after)
}

fn pair(a: &str, b: &str) -> Option<(PathBuf, PathBuf)> {
    Some((song(a)?, song(b)?))
}

fn same_rate_shared(a: &str, b: &str, rate: u32, tag: &str) {
    let Some((pa, pb)) = pair(a, b) else { return };
    let (ra, rb) = (reference(&pa), reference(&pb));
    assert_eq!((ra.ch, ra.rate, rb.ch, rb.rate), (2, rate, 2, rate));
    let ctx = Ctx::new(0);
    ctx.queue(&pb, 1);
    let raw = shared_out(&ctx, &pa, 2, rate);
    let mut expected = ra.samples.clone();
    expected.extend_from_slice(&rb.samples);
    const WARM: usize = 4096;
    let anchor = 30000usize;
    let k = (0..8192usize)
        .find(|k| raw.get(k + anchor..k + anchor + 64) == Some(&expected[anchor..anchor + 64]))
        .expect("track start not found in mixer output");
    let out = &raw[k..];
    let d = diff(&out[WARM..], &expected[WARM..]);
    let warm_mismatch = diff(&out[..WARM], &expected[..WARM]).mismatches;
    let (nb, na) = natural_zero_frames(&ra.samples, &rb.samples, 2);
    println!(
        "[E6] {} A={} frames B={} frames startup_silence={}f out={} frames expected={} mismatched_samples(after {} warm-up samples)={} warmup_mismatched_samples={} inserted_frames={} natural_zero_frames_at_boundary(before/after)={}/{}",
        tag,
        ra.samples.len() / 2,
        rb.samples.len() / 2,
        k / 2,
        out.len() / 2,
        expected.len() / 2,
        WARM,
        d.mismatches,
        warm_mismatch,
        (out.len() as i64 - expected.len() as i64) / 2,
        nb,
        na
    );
    assert_eq!(out.len(), expected.len(), "total sample count");
    assert_eq!(d.mismatches, 0, "first mismatch at {:?}", d.first);
    assert_eq!(ctx.gl.sw.count(), 1);
}

#[test]
fn shared_same_rate_44k1_is_bit_exact() {
    same_rate_shared("Ailee - HEAVEN", "Apink - NoNoNo", 44100, "shared 44.1k->44.1k");
}

#[test]
fn shared_same_rate_48k_is_bit_exact() {
    same_rate_shared("CHANYEOL", "Eminem&Big Sean&BabyTron", 48000, "shared 48k->48k");
}

fn native_two_append(ctx: &Ctx, first: &Path, second: &Path, out_rate: u32) -> Vec<f32> {
    let (controller, mut mix) = mixer::<f32>(2, out_rate);
    let (sink, queue_out) = Sink::new_idle();
    controller.add(queue_out);
    for _ in 0..3000 {
        mix.next();
    }
    let empty_slot = Arc::new(NextSlot::default());
    let sw = Arc::new(Switches::default());
    let mk = |p: &Path| {
        GaplessChain::new(
            {
                let src = AudioSource::open(p).expect("open").blocking();
                let eqs = EqSource::new(src, ctx.eq.clone(), 1.0, ctx.bypass.clone());
                FadeSource::new(eqs, ctx.fade.clone(), false, empty_slot.ready_flag())
            },
            empty_slot.clone(),
            sw.clone(),
            false,
        )
    };
    sink.append(mk(first));
    sink.append(mk(second));
    let mut out = Vec::new();
    loop {
        let v = mix.next().expect("mixer ended");
        if sink.empty() {
            break;
        }
        out.push(v);
    }
    out
}

#[test]
fn shared_cross_rate_matches_native_queue_boundary() {
    let Some((pa, pb)) = pair("Ailee - HEAVEN", "CHANYEOL") else { return };
    let (ra, rb) = (reference(&pa), reference(&pb));
    for out_rate in [48000u32, 44100] {
        let solo_a = shared_out(&Ctx::new(0), &pa, 2, out_rate);
        let ctx = Ctx::new(0);
        ctx.queue(&pb, 1);
        let out = shared_out(&ctx, &pa, 2, out_rate);
        let native = native_two_append(&Ctx::new(0), &pa, &pb, out_rate);
        let b = solo_a.len();
        let (mut zb, mut za) = (0usize, 0usize);
        for fr in out[..b].chunks_exact(2).rev() {
            if fr.iter().all(|v| *v == 0.0) {
                zb += 1;
            } else {
                break;
            }
        }
        for fr in out[b..].chunks_exact(2) {
            if fr.iter().all(|v| *v == 0.0) {
                za += 1;
            } else {
                break;
            }
        }
        let analytic_b = rb.samples.len() as f64 / 2.0 * out_rate as f64 / rb.rate as f64;
        let b_frames = (out.len() - b) / 2;
        println!(
            "[E6] shared 44.1k->48k device={}Hz A={}f@{}Hz B={}f@{}Hz out={}f A_part_identical_to_solo_A={} gapless_equals_native_rodio_queue={} B_part={}f analytic_B={:.0}f delta={:.0}f zero_frames_at_boundary(before/after)={}/{}",
            out_rate,
            ra.samples.len() / 2,
            ra.rate,
            rb.samples.len() / 2,
            rb.rate,
            out.len() / 2,
            out[..b] == solo_a[..],
            out == native,
            b_frames,
            analytic_b,
            b_frames as f64 - analytic_b,
            zb,
            za
        );
        assert_eq!(ctx.gl.sw.count(), 1);
        assert!(out[..b] == solo_a[..], "A part must be untouched");
        assert!(out == native, "must match rodio native queue behaviour");
        if out_rate == rb.rate {
            assert!((b_frames as f64 - analytic_b).abs() <= 1200.0);
        }
        assert!(zb <= 64 && za <= 64, "silence at boundary {}/{}", zb, za);
    }
}

fn same_format_excl(a: &str, b: &str, rate: u32, fmt: Fmt, tag: &str) {
    let Some((pa, pb)) = pair(a, b) else { return };
    let (ra, rb) = (reference(&pa), reference(&pb));
    assert_eq!((ra.rate, rb.rate), (rate, rate));
    let ctx = Ctx::new(0);
    ctx.queue(&pb, 1);
    let o = excl_out(ctx.chain(&pa, true), fmt, 480);
    let mut expected = ra.samples.clone();
    expected.extend_from_slice(&rb.samples);
    let want = encode(fmt, &expected);
    let identical = o.bytes == want;
    let (nb, na) = natural_zero_frames(&ra.samples, &rb.samples, 2);
    println!(
        "[E6] {} A={}f B={}f valid_out={}f expected={}f byte_identical={} reopens={} end_pad_frames={:?} natural_zero_frames_at_boundary(before/after)={}/{}",
        tag,
        ra.samples.len() / 2,
        rb.samples.len() / 2,
        o.samples / 2,
        expected.len() / 2,
        identical,
        o.reopens,
        o.pads,
        nb,
        na
    );
    assert_eq!(o.samples, expected.len(), "total sample count");
    assert!(identical, "stream differs from reference");
    assert_eq!(o.reopens, 0);
    assert_eq!(o.pads.len(), 1);
    assert_eq!(ctx.gl.sw.count(), 1);
}

#[test]
fn excl_same_format_44k1_f32_is_bit_exact() {
    same_format_excl("Ailee - HEAVEN", "Apink - NoNoNo", 44100, Fmt::F32, "excl 44.1k->44.1k F32");
}

#[test]
fn excl_same_format_44k1_s16_is_bit_exact() {
    same_format_excl("Apink - LUV", "Beyond", 44100, Fmt::S16, "excl 44.1k->44.1k S16");
}

#[test]
fn excl_same_format_48k_s24_is_bit_exact() {
    same_format_excl("CHANYEOL", "Eminem&Big Sean&BabyTron", 48000, Fmt::S24, "excl 48k->48k S24");
}

fn cross_format_excl(a: &str, b: &str, fmt: Fmt, tag: &str) {
    let Some((pa, pb)) = pair(a, b) else { return };
    let (ra, rb) = (reference(&pa), reference(&pb));
    assert_ne!(ra.rate, rb.rate);
    let ctx = Ctx::new(0);
    ctx.queue(&pb, 1);
    let o = excl_out(ctx.chain(&pa, true), fmt, 480);
    let mut expected = ra.samples.clone();
    expected.extend_from_slice(&rb.samples);
    let identical = o.bytes == encode(fmt, &expected);
    println!(
        "[E6] {} A={}f@{}Hz B={}f@{}Hz valid_out={}f expected={}f byte_identical={} reopens={} end_pad_frames(per stream)={:?}",
        tag,
        ra.samples.len() / 2,
        ra.rate,
        rb.samples.len() / 2,
        rb.rate,
        o.samples / 2,
        expected.len() / 2,
        identical,
        o.reopens,
        o.pads
    );
    assert_eq!(o.samples, expected.len(), "total sample count");
    assert!(identical, "stream differs from reference");
    assert_eq!(o.reopens, 1);
    assert_eq!(o.pads.len(), 2);
    assert_eq!(ctx.gl.sw.count(), 1);
}

#[test]
fn excl_cross_rate_44k1_to_48k_reopens_without_loss() {
    cross_format_excl("Ailee - HEAVEN", "CHANYEOL", Fmt::F32, "excl 44.1k->48k F32");
}

#[test]
fn excl_cross_rate_48k_to_44k1_reopens_without_loss() {
    cross_format_excl("Eminem&Big Sean&BabyTron", "Apink - NoNoNo", Fmt::S24, "excl 48k->44.1k S24");
}

#[test]
fn excl_cross_rate_44k1_to_192k_reopens_without_loss() {
    cross_format_excl("Ailee - HEAVEN", "Alan Walker", Fmt::S24, "excl 44.1k->192k S24");
}

#[test]
fn queue_can_be_cancelled_before_handover() {
    let Some(pa) = song("Ailee - HEAVEN") else { return };
    let Some(pb) = song("Apink - NoNoNo") else { return };
    let ra = reference(&pa);
    let ctx = Ctx::new(0);
    ctx.queue(&pb, 1);
    ctx.gl.slot.clear();
    let o = excl_out(ctx.chain(&pa, true), Fmt::F32, 480);
    println!("[E6] cancelled: out={}f expected={}f handovers={}", o.samples / 2, ra.samples.len() / 2, ctx.gl.sw.count());
    assert_eq!(o.samples, ra.samples.len());
    assert_eq!(ctx.gl.sw.count(), 0);
    assert!(!ctx.gl.slot.ready_flag().load(Ordering::SeqCst));
}

#[test]
fn queue_can_be_replaced_before_handover() {
    let Some(pa) = song("Ailee - HEAVEN") else { return };
    let Some(pb) = song("Apink - NoNoNo") else { return };
    let Some(pc) = song("Apink - LUV") else { return };
    let (ra, rc) = (reference(&pa), reference(&pc));
    let ctx = Ctx::new(0);
    ctx.queue(&pb, 1);
    ctx.queue(&pc, 2);
    let o = excl_out(ctx.chain(&pa, true), Fmt::F32, 480);
    let mut expected = ra.samples.clone();
    expected.extend_from_slice(&rc.samples);
    assert_eq!(o.bytes, encode(Fmt::F32, &expected));
    assert_eq!(ctx.gl.sw.last_id(), 2);
}

#[test]
fn seek_near_end_then_handover_keeps_stream_intact() {
    let Some((pa, pb)) = pair("Ailee - HEAVEN", "Apink - NoNoNo") else { return };
    let (ra, rb) = (reference(&pa), reference(&pb));
    let ctx = Ctx::new(0);
    ctx.queue(&pb, 1);
    let mut chain = ctx.chain(&pa, true);
    let dur_ms = (ra.samples.len() / 2) as u64 * 1000 / ra.rate as u64;
    ExSource::seek(&mut chain, Duration::from_millis(dur_ms - 2000));
    ctx.gl.slot.clear();
    ctx.queue(&pb, 2);
    let o = excl_out(chain, Fmt::F32, 480);
    let total_frames = o.samples / 2;
    let tail_a = total_frames - rb.samples.len() / 2;
    let bytes_b = encode(Fmt::F32, &rb.samples);
    let head = &o.bytes[..tail_a * 2 * 4];
    let a_bytes = encode(Fmt::F32, &ra.samples);
    println!(
        "[E6] seek to end-2s then handover: tail_of_A={}f ({:.3}s) B_intact={} A_tail_is_suffix_of_A={}",
        tail_a,
        tail_a as f64 / ra.rate as f64,
        o.bytes.ends_with(&bytes_b),
        a_bytes.ends_with(head)
    );
    assert!(o.bytes.ends_with(&bytes_b));
    assert!(a_bytes.ends_with(head));
    assert!(tail_a as f64 / ra.rate as f64 > 1.5 && (tail_a as f64 / ra.rate as f64) < 2.5);
    assert_eq!(ctx.gl.sw.last_id(), 2);
}

#[test]
fn fade_skips_envelope_at_handover_but_keeps_it_at_playback_edges() {
    let Some((pa, pb)) = pair("Ailee - HEAVEN", "Apink - NoNoNo") else { return };
    let (ra, rb) = (reference(&pa), reference(&pb));
    let fade_ms = 2000u64;
    let ctx = Ctx::new(fade_ms);
    ctx.queue(&pb, 1);
    let o = excl_out(ctx.chain(&pa, true), Fmt::F32, 480);
    let out: Vec<f32> = o
        .bytes
        .chunks_exact(4)
        .map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]))
        .collect();
    let fs = (fade_ms * 44100 / 1000 * 2) as usize;
    let la = ra.samples.len();
    assert_eq!(out.len(), la + rb.samples.len());
    let boundary_span = 3 * 44100 * 2;
    let boundary_exact = out[la - boundary_span..la + boundary_span] == {
        let mut v = ra.samples[la - boundary_span..].to_vec();
        v.extend_from_slice(&rb.samples[..boundary_span]);
        v
    };
    let start_ramped = out[0] == 0.0 && out[fs / 2] != ra.samples[fs / 2] && out[fs..fs + 1000] == ra.samples[fs..fs + 1000];
    let end_ramped = out[out.len() - 1].abs() < 1e-3
        && out[out.len() - fs - 1000..out.len() - fs] == rb.samples[rb.samples.len() - fs - 1000..rb.samples.len() - fs];
    println!(
        "[E5] fade={}ms: boundary window (+-3s) bit-exact w/o envelope={} first-track fade-in kept={} last-track fade-out kept={}",
        fade_ms, boundary_exact, start_ramped, end_ramped
    );
    assert!(boundary_exact);
    assert!(start_ramped);
    assert!(end_ramped);

    let ctx2 = Ctx::new(fade_ms);
    let o2 = excl_out(ctx2.chain(&pa, true), Fmt::F32, 480);
    let out2: Vec<f32> = o2
        .bytes
        .chunks_exact(4)
        .map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]))
        .collect();
    let tail_ramped = out2[out2.len() - 1].abs() < 1e-3
        && out2[out2.len() - fs / 2] != ra.samples[ra.samples.len() - fs / 2];
    println!("[E5] control without queued next: track end fade-out applied={}", tail_ramped);
    assert!(tail_ramped);
}

#[cfg(feature = "gapless-probe")]
#[test]
fn probe_reports_no_inserted_silence_for_same_format() {
    let Some((pa, pb)) = pair("Ailee - HEAVEN", "Apink - NoNoNo") else { return };
    let ra = reference(&pa);
    let rb = reference(&pb);
    let (nb, na) = natural_zero_frames(&ra.samples, &rb.samples, 2);
    crate::gapless::probe::reset();
    let ctx = Ctx::new(0);
    ctx.queue(&pb, 1);
    let _ = excl_out(ctx.chain(&pa, true), Fmt::F32, 480);
    let r = crate::gapless::probe::report();
    println!(
        "[E6-probe] boundary_detected={} silence_samples_at_boundary={} (natural before/after={}/{}) frames_before_boundary={}",
        r.boundary_detected, r.silence_samples_at_boundary, nb, na, r.frames_before_boundary
    );
    assert!(r.boundary_detected);
    assert_eq!(r.frames_before_boundary as usize, ra.samples.len() / 2);
    assert_eq!(r.silence_samples_at_boundary as usize, nb + na);
}

fn tapped_run(
    pa: &Path,
    pb: &Path,
    seek_to_ms: u64,
    tap: Option<&Arc<SpectrumTap>>,
    toggle: bool,
    shared: bool,
    frames: usize,
) -> Vec<u8> {
    let ctx = Ctx::new(0);
    ctx.queue(pb, 1);
    let mut chain = ctx.chain(pa, true);
    if let Some(t) = tap {
        chain = chain.with_tap(t.clone());
    }
    ExSource::seek(&mut chain, Duration::from_millis(seek_to_ms));
    ctx.gl.slot.clear();
    ctx.queue(pb, 2);
    let mut out = Vec::new();
    if shared {
        let mut n = 0usize;
        while n < frames * 2 {
            if toggle && n % 4096 == 0 {
                if let Some(t) = tap {
                    t.set_enabled((n / 4096) % 2 == 1);
                }
            }
            match Iterator::next(&mut chain) {
                Some(v) => out.extend_from_slice(&v.to_bits().to_le_bytes()),
                None => break,
            }
            n += 1;
        }
    } else {
        let mut src: Box<dyn ExSource> = Box::new(chain);
        let mut buf = vec![0u8; 480 * 2 * 3];
        let mut done = 0usize;
        let mut round = 0usize;
        while done < frames {
            if toggle {
                if let Some(t) = tap {
                    t.set_enabled(round % 2 == 1);
                }
            }
            let f = fill_bytes(&mut buf, 480, 2, Fmt::S24, src.as_mut(), 0.9);
            out.extend_from_slice(&buf[..f.samples * 3]);
            done += 480;
            round += 1;
            if f.ended {
                break;
            }
        }
    }
    out
}

#[test]
fn spectrum_tap_keeps_real_tracks_bit_identical_on_both_paths() {
    let Some((pa, pb)) = pair("Ailee - HEAVEN", "Apink - NoNoNo") else { return };
    let ra = reference(&pa);
    let dur_ms = (ra.samples.len() / ra.ch as usize) as u64 * 1000 / ra.rate as u64;
    let seek = dur_ms - 2000;
    let frames = ra.rate as usize * 4;
    for shared in [true, false] {
        let base = tapped_run(&pa, &pb, seek, None, false, shared, frames);
        assert!(base.len() > 100_000);
        let off = Arc::new(SpectrumTap::default());
        assert!(base == tapped_run(&pa, &pb, seek, Some(&off), false, shared, frames), "tap off, shared={}", shared);
        assert_eq!(off.written(), 0);
        let on = Arc::new(SpectrumTap::default());
        on.set_enabled(true);
        assert!(base == tapped_run(&pa, &pb, seek, Some(&on), false, shared, frames), "tap on, shared={}", shared);
        assert!(on.written() as usize >= frames - 480);
        let flip = Arc::new(SpectrumTap::default());
        assert!(base == tapped_run(&pa, &pb, seek, Some(&flip), true, shared, frames), "tap toggling, shared={}", shared);
        assert!(flip.written() > 0);
        println!(
            "[SPEC] shared={} bytes={} tap_off/on/toggling output byte-identical, frames_tapped_on={}",
            shared,
            base.len(),
            on.written()
        );
    }
}

#[test]
fn paused_seek_near_end_does_not_start_or_handover() {
    let Some((pa, pb)) = pair("Ailee - HEAVEN", "Apink - NoNoNo") else { return };
    if list_output_names().is_empty() {
        eprintln!("SKIP: no output device");
        return;
    }
    let ra = reference(&pa);
    let dur_ms = (ra.samples.len() / ra.ch as usize) as u64 * 1000 / ra.rate as u64;
    let pa_s = pa.to_string_lossy().to_string();
    let audio = Audio::new();
    let sleep = |ms: u64| std::thread::sleep(Duration::from_millis(ms));
    let want_pos = dur_ms - PAUSED_SEEK_GUARD_MS;
    for (round, gap) in [0u64, 5, 20, 60, 150, 280, 320, 600].iter().enumerate() {
        let seq = round as u64 + 1;
        audio.play(pa.clone(), dur_ms, seq, Some(0.0), 3000, false);
        audio.queue_next(seq, Some(pb.clone()), 0);
        sleep(400);
        audio.pause();
        sleep(*gap);
        audio.seek(dur_ms - 700);
        sleep(1500);
        let s = audio.status();
        println!("[PS] gap={}ms playing={} path_ok={} gseq={} pos={}", gap, s.playing, s.path == pa_s, s.gapless_seq, s.pos_ms);
        assert!(!s.playing, "gap={}ms 暂停后 seek 到结尾附近却在播放", gap);
        assert_eq!(s.path, pa_s, "gap={}ms 暂停后 seek 到结尾附近却切了歌", gap);
        assert_eq!(s.gapless_seq, 0, "gap={}ms 触发了自动衔接", gap);
        assert!(s.pos_ms.abs_diff(want_pos) < 100, "gap={}ms 进度应钳到结尾前 1.5 秒，实际 {}", gap, s.pos_ms);
    }
    audio.resume();
    sleep(2800);
    let s = audio.status();
    println!("[PS] after resume playing={} gseq={} pos={}", s.playing, s.gapless_seq, s.pos_ms);
    assert!(s.playing && s.gapless_seq == 1 && s.path != pa_s, "恢复后应衔接到下一首");
}

#[test]
fn follow_reopens_once_when_landing_on_another_device() {
    let t0 = Instant::now();
    let after = |s: u64| t0 + Duration::from_secs(s);
    let mut tried = None;
    assert!(follow_needed("USB", "Speakers", &mut tried, t0));
    tried = Some(("USB".to_string(), t0));
    assert!(!follow_needed("USB", "Speakers", &mut tried, after(4)));
    assert!(follow_needed("USB", "Speakers", &mut tried, after(5)));
    assert!(follow_needed("HDMI", "Speakers", &mut tried, t0));
    assert!(!follow_needed("", "Speakers", &mut tried, t0));
    assert!(!follow_needed("Speakers", "Speakers", &mut tried, t0));
    assert!(tried.is_none());
}

#[test]
fn no_device_holds_and_recovers() {
    let mut tried = None;
    assert!(!follow_needed("", "", &mut tried, Instant::now()));
    assert!(follow_needed("USB", "", &mut tried, Instant::now()));
    assert_eq!(hold_pos(1_000, 200_000), 1_000);
    assert_eq!(hold_pos(200_000, 200_000), 198_500);
    assert_eq!(hold_pos(5_000, 0), 5_000);
    assert_eq!(hold_pos(800, 1_000), 800);
}
