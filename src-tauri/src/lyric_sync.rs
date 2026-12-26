use crate::decode::AudioSource;
use crate::lyrics;
use std::path::Path;

pub const SCAN_MAX_S: f64 = 15.0;
pub const SILENCE_DB: f64 = -50.0;
const WINDOW_S: f64 = 0.01;
pub const MIN_DELTA_S: f64 = 0.2;
pub const MAX_DELTA_S: f64 = 5.0;
const REF_LEAD_MAX_S: f64 = 0.3;
const TOL_EXACT_S: f64 = 0.15;
const TOL_WHOLE_SECOND_S: f64 = 0.5;
const FIRST_LINE_SLACK_S: f64 = 0.3;

#[derive(Debug, PartialEq, Clone, Copy)]
pub struct Lead {
    pub seconds: f64,
    pub found: bool,
}

pub fn lead_silence<I: Iterator<Item = f32>>(
    samples: I,
    channels: usize,
    rate: u32,
    max_s: f64,
    threshold_db: f64,
) -> Lead {
    let channels = channels.max(1);
    let win_frames = ((rate as f64 * WINDOW_S) as usize).max(1);
    let win_samples = win_frames * channels;
    let max_frames = (rate as f64 * max_s) as usize;
    let thr = 10f64.powf(threshold_db / 20.0);
    let thr_sq = thr * thr;
    let mut acc = 0f64;
    let mut n = 0usize;
    let mut frames_done = 0usize;
    for s in samples {
        acc += (s as f64) * (s as f64);
        n += 1;
        if n == win_samples {
            if acc / n as f64 >= thr_sq {
                return Lead { seconds: frames_done as f64 / rate as f64, found: true };
            }
            frames_done += win_frames;
            acc = 0.0;
            n = 0;
            if frames_done >= max_frames {
                return Lead { seconds: frames_done as f64 / rate as f64, found: false };
            }
        }
    }
    Lead { seconds: frames_done as f64 / rate as f64, found: false }
}

#[derive(Debug, PartialEq, Clone, Copy)]
pub struct Measured {
    pub lead: Lead,
    pub dur_s: Option<f64>,
}

pub fn measure(path: &Path) -> Option<Measured> {
    use rodio::Source;
    let mut src = AudioSource::open(path)?.blocking();
    let channels = src.channels() as usize;
    let rate = src.sample_rate();
    if rate == 0 {
        return None;
    }
    let dur_s = src.total_duration().map(|d| d.as_secs_f64()).filter(|d| *d > 0.0);
    let lead = lead_silence(src.by_ref(), channels, rate, SCAN_MAX_S, SILENCE_DB);
    Some(Measured { lead, dur_s })
}

#[derive(Debug, PartialEq, Clone, Copy)]
pub struct OffsetInput {
    pub local_s: f64,
    pub ref_s: Option<f64>,
    pub lead: Option<Lead>,
    pub first_line_s: Option<f64>,
}

#[derive(Debug, PartialEq, Clone, Copy)]
pub enum Reason {
    Applied,
    Invalid,
    NoReference,
    Aligned,
    TooFar,
    LocalShorter,
    NoMeasure,
    NotExplained,
    Inconsistent,
}

#[derive(Debug, PartialEq, Clone, Copy)]
pub struct Estimate {
    pub offset_ms: i64,
    pub reason: Reason,
}

fn none(reason: Reason) -> Estimate {
    Estimate { offset_ms: 0, reason }
}

fn round_100ms(s: f64) -> i64 {
    (s * 10.0).round() as i64 * 100
}

pub fn estimate_offset(inp: OffsetInput) -> Estimate {
    let ok = |x: f64| x.is_finite() && x > 0.0;
    if !ok(inp.local_s) {
        return none(Reason::Invalid);
    }
    let Some(ref_s) = inp.ref_s else {
        return none(Reason::NoReference);
    };
    if !ok(ref_s) {
        return none(Reason::Invalid);
    }
    let delta = inp.local_s - ref_s;
    if delta.abs() < MIN_DELTA_S {
        return none(Reason::Aligned);
    }
    if delta.abs() > MAX_DELTA_S {
        return none(Reason::TooFar);
    }
    if delta < 0.0 {
        return none(Reason::LocalShorter);
    }
    let Some(lead) = inp.lead else {
        return none(Reason::NoMeasure);
    };
    if !lead.found || !lead.seconds.is_finite() || lead.seconds < 0.0 {
        return none(Reason::NoMeasure);
    }
    let whole = (ref_s - ref_s.round()).abs() < 1e-3;
    let tol = if whole { TOL_WHOLE_SECOND_S } else { TOL_EXACT_S };
    let ref_lead = lead.seconds - delta;
    if ref_lead < -tol || ref_lead > REF_LEAD_MAX_S + tol {
        return none(Reason::NotExplained);
    }
    let shift = if whole { lead.seconds } else { delta };
    let offset_ms = round_100ms(shift);
    if (offset_ms as f64 / 1000.0).abs() < MIN_DELTA_S - 1e-9 {
        return none(Reason::Aligned);
    }
    if let Some(f) = inp.first_line_s {
        if !f.is_finite() || f < 0.0 || f + offset_ms as f64 / 1000.0 < lead.seconds - FIRST_LINE_SLACK_S {
            return none(Reason::Inconsistent);
        }
    }
    Estimate { offset_ms, reason: Reason::Applied }
}

pub fn auto_offset(path: &Path, lrc: &str, ref_duration_s: Option<f64>, local_fallback_ms: u64) -> Estimate {
    let Ok(parsed) = lyrics::normalize_lrc(lrc) else {
        return none(Reason::Invalid);
    };
    if !parsed.synced {
        return none(Reason::Invalid);
    }
    let ref_s = ref_duration_s
        .filter(|d| d.is_finite() && *d > 0.0)
        .or_else(|| lyrics::length_tag_s(&parsed.text));
    if ref_s.is_none() {
        return none(Reason::NoReference);
    }
    let Some(m) = measure(path) else {
        return none(Reason::NoMeasure);
    };
    let local_s = m.dur_s.unwrap_or(local_fallback_ms as f64 / 1000.0);
    estimate_offset(OffsetInput {
        local_s,
        ref_s,
        lead: Some(m.lead),
        first_line_s: lyrics::first_time_s(&parsed.text),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 8000;

    fn tone(secs: f64, amp: f32) -> Vec<f32> {
        let n = (RATE as f64 * secs) as usize;
        (0..n).map(|i| amp * (i as f32 * 0.3).sin()).collect()
    }

    fn lead_of(v: Vec<f32>, channels: usize) -> Lead {
        lead_silence(v.into_iter(), channels, RATE, SCAN_MAX_S, SILENCE_DB)
    }

    #[test]
    fn lead_silence_finds_onset_after_digital_silence() {
        let mut v = vec![0.0f32; (RATE as f64 * 1.0) as usize];
        v.extend(tone(2.0, 0.5));
        let l = lead_of(v, 1);
        assert!(l.found);
        assert!((l.seconds - 1.0).abs() <= 0.011, "{}", l.seconds);
    }

    #[test]
    fn lead_silence_zero_when_music_starts_immediately() {
        let l = lead_of(tone(2.0, 0.5), 1);
        assert!(l.found);
        assert!(l.seconds <= 0.011);
    }

    #[test]
    fn lead_silence_ignores_noise_floor_below_threshold() {
        let mut v = tone(0.5, 0.001);
        v.extend(tone(1.0, 0.4));
        let l = lead_of(v, 1);
        assert!(l.found);
        assert!((l.seconds - 0.5).abs() <= 0.011, "{}", l.seconds);
    }

    #[test]
    fn lead_silence_not_found_when_all_silent_or_beyond_scan_limit() {
        let all = lead_of(vec![0.0; (RATE * 3) as usize], 1);
        assert!(!all.found);
        let mut v = vec![0.0f32; (RATE as f64 * 16.0) as usize];
        v.extend(tone(1.0, 0.5));
        let far = lead_of(v, 1);
        assert!(!far.found);
        assert!(far.seconds >= SCAN_MAX_S - 0.011);
    }

    #[test]
    fn lead_silence_counts_frames_not_samples_for_stereo() {
        let mut v = vec![0.0f32; (RATE as f64 * 1.0) as usize * 2];
        for s in tone(1.0, 0.5) {
            v.push(s);
            v.push(s);
        }
        let l = lead_of(v, 2);
        assert!(l.found);
        assert!((l.seconds - 1.0).abs() <= 0.011, "{}", l.seconds);
    }

    fn lead(seconds: f64) -> Option<Lead> {
        Some(Lead { seconds, found: true })
    }

    fn inp(local: f64, ref_s: Option<f64>, lead: Option<Lead>, first: Option<f64>) -> OffsetInput {
        OffsetInput { local_s: local, ref_s, lead, first_line_s: first }
    }

    #[test]
    fn applies_when_extra_leading_silence_explains_the_duration_gap() {
        let e = estimate_offset(inp(200.65, Some(200.25), lead(0.4), Some(12.0)));
        assert_eq!(e.reason, Reason::Applied);
        assert_eq!(e.offset_ms, 400);
        let e = estimate_offset(inp(243.52, Some(243.1), lead(0.5), Some(8.0)));
        assert_eq!(e.reason, Reason::Applied);
        assert_eq!(e.offset_ms, 400);
    }

    #[test]
    fn whole_second_reference_uses_the_measured_silence() {
        let e = estimate_offset(inp(201.2, Some(200.0), lead(0.9), Some(10.0)));
        assert_eq!(e.reason, Reason::Applied);
        assert_eq!(e.offset_ms, 900);
    }

    #[test]
    fn whole_second_rounding_noise_alone_is_not_a_correction() {
        let e = estimate_offset(inp(200.4, Some(200.0), lead(0.02), Some(10.0)));
        assert_eq!(e.reason, Reason::Aligned);
        assert_eq!(e.offset_ms, 0);
    }

    #[test]
    fn no_reference_duration_means_zero() {
        let e = estimate_offset(inp(200.0, None, lead(1.0), Some(5.0)));
        assert_eq!(e, Estimate { offset_ms: 0, reason: Reason::NoReference });
    }

    #[test]
    fn tiny_gap_is_aligned() {
        for local in [200.0, 200.1, 199.9] {
            let e = estimate_offset(inp(local, Some(200.05), lead(0.05), Some(5.0)));
            assert_eq!(e.reason, Reason::Aligned, "{local}");
            assert_eq!(e.offset_ms, 0);
        }
    }

    #[test]
    fn huge_gap_is_not_applied() {
        let e = estimate_offset(inp(215.0, Some(200.0), lead(15.0), Some(5.0)));
        assert_eq!(e, Estimate { offset_ms: 0, reason: Reason::TooFar });
        let e = estimate_offset(inp(205.35, Some(200.2), lead(5.0), Some(5.0)));
        assert_eq!(e.reason, Reason::TooFar);
    }

    #[test]
    fn gap_at_the_limits() {
        let e = estimate_offset(inp(200.55, Some(200.25), lead(0.3), Some(5.0)));
        assert_eq!(e.reason, Reason::Applied);
        assert_eq!(e.offset_ms, 300);
        let e = estimate_offset(inp(205.25, Some(200.25), lead(5.0), Some(9.0)));
        assert_eq!(e.reason, Reason::Applied);
        assert_eq!(e.offset_ms, 5000);
    }

    #[test]
    fn local_shorter_is_not_applied() {
        let e = estimate_offset(inp(199.6, Some(200.0), lead(0.0), Some(5.0)));
        assert_eq!(e, Estimate { offset_ms: 0, reason: Reason::LocalShorter });
    }

    #[test]
    fn silence_that_does_not_explain_the_gap_is_not_applied() {
        let e = estimate_offset(inp(203.0, Some(200.3), lead(0.1), Some(5.0)));
        assert_eq!(e.reason, Reason::NotExplained);
        assert_eq!(e.offset_ms, 0);
        let e = estimate_offset(inp(200.9, Some(200.3), lead(3.0), Some(5.0)));
        assert_eq!(e.reason, Reason::NotExplained);
    }

    #[test]
    fn unmeasurable_silence_is_not_applied() {
        let e = estimate_offset(inp(200.65, Some(200.25), None, Some(5.0)));
        assert_eq!(e.reason, Reason::NoMeasure);
        let e = estimate_offset(inp(200.65, Some(200.25), Some(Lead { seconds: 15.0, found: false }), Some(5.0)));
        assert_eq!(e.reason, Reason::NoMeasure);
        assert_eq!(e.offset_ms, 0);
    }

    #[test]
    fn first_line_must_stay_clear_of_the_silence() {
        let e = estimate_offset(inp(200.65, Some(200.25), lead(0.8), Some(0.0)));
        assert_eq!(e, Estimate { offset_ms: 0, reason: Reason::Inconsistent });
        let e = estimate_offset(inp(200.65, Some(200.25), lead(0.8), Some(0.2)));
        assert_eq!(e.reason, Reason::Applied);
        let e = estimate_offset(inp(200.65, Some(200.25), lead(0.4), Some(f64::NAN)));
        assert_eq!(e.reason, Reason::Inconsistent);
        let e = estimate_offset(inp(200.65, Some(200.25), lead(0.4), None));
        assert_eq!(e.reason, Reason::Applied);
    }

    #[test]
    fn invalid_numbers_give_zero() {
        for (l, r) in [(0.0, Some(200.0)), (-1.0, Some(200.0)), (f64::NAN, Some(200.0)), (200.0, Some(0.0)), (200.0, Some(f64::INFINITY))] {
            let e = estimate_offset(inp(l, r, lead(0.5), Some(5.0)));
            assert_eq!(e, Estimate { offset_ms: 0, reason: Reason::Invalid });
        }
    }

    #[test]
    fn offset_is_rounded_to_a_tenth_of_a_second() {
        let e = estimate_offset(inp(200.62, Some(200.25), lead(0.37), Some(5.0)));
        assert_eq!(e.reason, Reason::Applied);
        assert_eq!(e.offset_ms, 400);
    }

    #[test]
    fn auto_offset_requires_synced_lyrics_and_a_reference() {
        let p = Path::new("Z:\\no-such-file.flac");
        assert_eq!(auto_offset(p, "plain text only", Some(200.0), 200_000).reason, Reason::Invalid);
        assert_eq!(auto_offset(p, "[00:01.00]a", None, 200_000).reason, Reason::NoReference);
        assert_eq!(auto_offset(p, "[00:01.00]a", Some(200.0), 200_000).reason, Reason::NoMeasure);
        assert_eq!(auto_offset(p, "[length:03:20]\n[00:01.00]a", None, 200_000).reason, Reason::NoMeasure);
    }
}
