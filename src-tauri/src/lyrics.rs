use serde::{Deserialize, Serialize};
use std::io::Read;
use std::path::{Path, PathBuf};

pub const LRC_MAX_BYTES: usize = 512 * 1024;
pub const LRC_FILE_MAX_BYTES: u64 = 1_000_000;
pub const LRC_MAX_LINES: usize = 5000;
pub const OFFSET_MAX_MS: i64 = 60_000;

#[derive(Debug, PartialEq)]
pub enum LrcError {
    Empty,
    TooLarge,
    TooManyLines,
    Encoding,
}

impl LrcError {
    pub fn code(&self) -> &'static str {
        match self {
            LrcError::Empty => "empty",
            LrcError::TooLarge => "too_large",
            LrcError::TooManyLines => "too_many_lines",
            LrcError::Encoding => "encoding",
        }
    }
}

#[derive(Debug, PartialEq)]
pub struct Parsed {
    pub text: String,
    pub synced: bool,
    pub lines: usize,
}

pub fn decode_text(bytes: &[u8]) -> Result<String, LrcError> {
    if let Some((enc, bom)) = encoding_rs::Encoding::for_bom(bytes) {
        let (s, _) = enc.decode_without_bom_handling(&bytes[bom..]);
        return Ok(s.into_owned());
    }
    if let Ok(s) = std::str::from_utf8(bytes) {
        return Ok(s.to_string());
    }
    encoding_rs::GB18030
        .decode_without_bom_handling_and_without_replacement(bytes)
        .map(|s| s.into_owned())
        .ok_or(LrcError::Encoding)
}

fn time_tag(s: &str) -> Option<(f64, usize)> {
    let b = s.as_bytes();
    if b.first() != Some(&b'[') {
        return None;
    }
    let mut i = 1;
    let m0 = i;
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    if i == m0 || i - m0 > 3 || b.get(i) != Some(&b':') {
        return None;
    }
    let minutes: f64 = s[m0..i].parse().ok()?;
    i += 1;
    let s0 = i;
    while i < b.len() && b[i].is_ascii_digit() {
        i += 1;
    }
    if i - s0 != 2 {
        return None;
    }
    let secs: f64 = s[s0..i].parse().ok()?;
    if secs >= 60.0 {
        return None;
    }
    let mut frac = 0.0;
    if i < b.len() && (b[i] == b'.' || b[i] == b':') {
        i += 1;
        let f0 = i;
        while i < b.len() && b[i].is_ascii_digit() {
            i += 1;
        }
        let n = i - f0;
        if n == 0 || n > 3 {
            return None;
        }
        let v: f64 = s[f0..i].parse().ok()?;
        frac = v / 10f64.powi(n as i32);
    }
    if b.get(i) != Some(&b']') {
        return None;
    }
    Some((minutes * 60.0 + secs + frac, i + 1))
}

fn is_meta_tag(line: &str) -> bool {
    let t = line.trim();
    if !(t.starts_with('[') && t.ends_with(']')) {
        return false;
    }
    match t[1..t.len() - 1].split_once(':') {
        Some((k, _)) => !k.is_empty() && k.chars().all(|c| c.is_ascii_alphabetic()),
        None => false,
    }
}

pub fn normalize_lrc(raw: &str) -> Result<Parsed, LrcError> {
    let raw = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    if raw.len() > LRC_MAX_BYTES {
        return Err(LrcError::TooLarge);
    }
    let mut out = String::with_capacity(raw.len());
    let mut synced = false;
    let mut lines = 0usize;
    for line in raw.split('\n') {
        let line: String = line
            .trim_end_matches('\r')
            .chars()
            .filter(|c| !c.is_control() || *c == '\t')
            .collect();
        let line = line.trim_end();
        let mut rest = line.trim_start();
        let mut has_time = false;
        while let Some((_, n)) = time_tag(rest) {
            has_time = true;
            rest = rest[n..].trim_start();
        }
        if has_time {
            if !rest.trim().is_empty() {
                synced = true;
                lines += 1;
            }
        } else if !line.trim().is_empty() && !is_meta_tag(line) {
            lines += 1;
        }
        out.push_str(line);
        out.push('\n');
    }
    if lines == 0 {
        return Err(LrcError::Empty);
    }
    if lines > LRC_MAX_LINES {
        return Err(LrcError::TooManyLines);
    }
    let text = out.trim_matches('\n').to_string();
    Ok(Parsed { text, synced, lines })
}

pub fn read_lrc_bytes(path: &Path) -> Result<Parsed, String> {
    let ext_ok = path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("lrc") || e.eq_ignore_ascii_case("txt"));
    if !ext_ok {
        return Err("bad_file".into());
    }
    let meta = std::fs::metadata(path).map_err(|_| "io".to_string())?;
    if !meta.is_file() {
        return Err("bad_file".into());
    }
    if meta.len() > LRC_FILE_MAX_BYTES {
        return Err("too_large".into());
    }
    let mut buf = Vec::new();
    std::fs::File::open(path)
        .map_err(|_| "io".to_string())?
        .take(LRC_FILE_MAX_BYTES + 1)
        .read_to_end(&mut buf)
        .map_err(|_| "io".to_string())?;
    if buf.len() as u64 > LRC_FILE_MAX_BYTES {
        return Err("too_large".into());
    }
    let text = decode_text(&buf).map_err(|e| e.code().to_string())?;
    normalize_lrc(&text).map_err(|e| e.code().to_string())
}

pub fn sidecar_lrc(audio: &Path) -> Option<String> {
    read_lrc_bytes(&audio.with_extension("lrc")).ok().map(|p| p.text)
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct UserLyric {
    pub path: String,
    pub lrc: String,
    pub source: String,
    pub saved_at: u64,
    #[serde(default)]
    pub offset_ms: i64,
}

pub fn clamp_offset(ms: i64) -> i64 {
    ms.clamp(-OFFSET_MAX_MS, OFFSET_MAX_MS)
}

pub fn first_time_s(lrc: &str) -> Option<f64> {
    let mut best: Option<f64> = None;
    for line in lrc.split('\n') {
        let mut rest = line.trim();
        let mut times: Vec<f64> = Vec::new();
        while let Some((t, n)) = time_tag(rest) {
            times.push(t);
            rest = rest[n..].trim_start();
        }
        if times.is_empty() || rest.trim().is_empty() {
            continue;
        }
        for t in times {
            match best {
                Some(b) if b <= t => {}
                _ => best = Some(t),
            }
        }
    }
    best
}

pub fn length_tag_s(lrc: &str) -> Option<f64> {
    for line in lrc.split('\n') {
        let t = line.trim();
        let Some(inner) = t.strip_prefix('[').and_then(|x| x.strip_suffix(']')) else {
            continue;
        };
        let Some((k, v)) = inner.split_once(':') else {
            continue;
        };
        if !k.trim().eq_ignore_ascii_case("length") {
            continue;
        }
        let v = v.trim();
        let (m, s) = v.split_once(':')?;
        let m: u32 = m.trim().parse().ok()?;
        let s: f64 = s.trim().parse().ok()?;
        if !(0.0..60.0).contains(&s) {
            return None;
        }
        let total = m as f64 * 60.0 + s;
        return if total > 0.0 { Some(total) } else { None };
    }
    None
}

fn norm(path: &str) -> String {
    path.strip_prefix(r"\\?\")
        .unwrap_or(path)
        .replace('/', "\\")
        .to_lowercase()
}

pub fn store_key(path: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in norm(path).bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{:016x}", h)
}

fn same_path(a: &str, b: &str) -> bool {
    norm(a) == norm(b)
}

fn file_of(dir: &Path, path: &str) -> PathBuf {
    dir.join(format!("{}.json", store_key(path)))
}

pub fn store_read(dir: &Path, path: &str) -> Option<UserLyric> {
    let s = std::fs::read_to_string(file_of(dir, path)).ok()?;
    let rec: UserLyric = serde_json::from_str(&s).ok()?;
    if !same_path(&rec.path, path) {
        return None;
    }
    Some(rec)
}

pub fn store_write(dir: &Path, rec: &UserLyric) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let target = file_of(dir, &rec.path);
    let tmp = target.with_extension("json.tmp");
    let s = serde_json::to_string(rec).map_err(std::io::Error::other)?;
    std::fs::write(&tmp, s)?;
    if let Err(e) = std::fs::rename(&tmp, &target) {
        let _ = std::fs::remove_file(&tmp);
        return Err(e);
    }
    Ok(())
}

pub fn store_delete(dir: &Path, path: &str) -> bool {
    if store_read(dir, path).is_none() {
        return false;
    }
    std::fs::remove_file(file_of(dir, path)).is_ok()
}

pub fn store_set_offset(dir: &Path, path: &str, offset_ms: i64) -> bool {
    let Some(mut rec) = store_read(dir, path) else {
        return false;
    };
    rec.offset_ms = clamp_offset(offset_ms);
    store_write(dir, &rec).is_ok()
}

pub fn store_migrate(dir: &Path, from: &str, to: &str) -> bool {
    if same_path(from, to) {
        return false;
    }
    let Some(mut rec) = store_read(dir, from) else {
        return false;
    };
    if store_read(dir, to).is_some() {
        return false;
    }
    rec.path = to.to_string();
    if store_write(dir, &rec).is_err() {
        return false;
    }
    let _ = std::fs::remove_file(file_of(dir, from));
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    static N: AtomicU32 = AtomicU32::new(0);

    struct Tmp(PathBuf);
    impl Tmp {
        fn new() -> Self {
            let n = N.fetch_add(1, Ordering::SeqCst);
            let d = std::env::temp_dir().join(format!("simplehifi-lyr-{}-{}", std::process::id(), n));
            std::fs::create_dir_all(&d).unwrap();
            Tmp(d)
        }
    }
    impl Drop for Tmp {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn time_tag_variants() {
        assert_eq!(time_tag("[01:02.50]x"), Some((62.5, 10)));
        assert_eq!(time_tag("[00:05]x"), Some((5.0, 7)));
        assert!((time_tag("[12:34:567]x").unwrap().0 - 754.567).abs() < 1e-9);
        assert_eq!(time_tag("[01:02.5]x").map(|t| t.0), Some(62.5));
        assert!(time_tag("[ar:abc]").is_none());
        assert!(time_tag("[01:75.00]").is_none());
        assert!(time_tag("[1:2.00]").is_none());
        assert!(time_tag("[01:02.]").is_none());
        assert!(time_tag("[01:02.1234]").is_none());
        assert!(time_tag("01:02.00]").is_none());
    }

    #[test]
    fn synced_text_counts_lines_and_ignores_meta() {
        let p = normalize_lrc("[ti:Song]\r\n[ar:Who]\r\n[00:01.00]first\r\n[00:02.50][00:09.00]second\r\n[00:12.00]\r\n").unwrap();
        assert!(p.synced);
        assert_eq!(p.lines, 2);
        assert!(!p.text.contains('\r'));
        assert!(p.text.starts_with("[ti:Song]"));
        assert!(p.text.contains("[00:09.00]second"));
    }

    #[test]
    fn plain_text_is_accepted_unsynced() {
        let p = normalize_lrc("line one\n\nline two\n").unwrap();
        assert!(!p.synced);
        assert_eq!(p.lines, 2);
        assert_eq!(p.text, "line one\n\nline two");
    }

    #[test]
    fn empty_and_meta_only_rejected() {
        assert_eq!(normalize_lrc("").unwrap_err(), LrcError::Empty);
        assert_eq!(normalize_lrc("  \n\n").unwrap_err(), LrcError::Empty);
        assert_eq!(normalize_lrc("[ti:a]\n[ar:b]\n[00:01.00]\n").unwrap_err(), LrcError::Empty);
    }

    #[test]
    fn size_and_line_limits() {
        let big = "a".repeat(LRC_MAX_BYTES + 1);
        assert_eq!(normalize_lrc(&big).unwrap_err(), LrcError::TooLarge);
        let many = "x\n".repeat(LRC_MAX_LINES + 1);
        assert_eq!(normalize_lrc(&many).unwrap_err(), LrcError::TooManyLines);
    }

    #[test]
    fn control_chars_are_stripped() {
        let p = normalize_lrc("[00:01.00]he\u{0}llo\u{7}\n").unwrap();
        assert_eq!(p.text, "[00:01.00]hello");
    }

    #[test]
    fn bom_is_stripped() {
        let p = normalize_lrc("\u{feff}[00:01.00]a").unwrap();
        assert!(p.text.starts_with("[00:01.00]"));
    }

    #[test]
    fn decode_utf8_with_and_without_bom() {
        assert_eq!(decode_text("你好".as_bytes()).unwrap(), "你好");
        let mut b = vec![0xEF, 0xBB, 0xBF];
        b.extend_from_slice("你好".as_bytes());
        assert_eq!(decode_text(&b).unwrap(), "你好");
    }

    #[test]
    fn decode_utf16_with_bom() {
        let mut le = vec![0xFF, 0xFE];
        for u in "你好".encode_utf16() {
            le.extend_from_slice(&u.to_le_bytes());
        }
        assert_eq!(decode_text(&le).unwrap(), "你好");
        let mut be = vec![0xFE, 0xFF];
        for u in "你好".encode_utf16() {
            be.extend_from_slice(&u.to_be_bytes());
        }
        assert_eq!(decode_text(&be).unwrap(), "你好");
    }

    #[test]
    fn decode_gbk_fallback() {
        let gbk: Vec<u8> = vec![0xC4, 0xE3, 0xBA, 0xC3];
        assert!(std::str::from_utf8(&gbk).is_err());
        assert_eq!(decode_text(&gbk).unwrap(), "你好");
        let line = [&b"[00:01.00]"[..], &gbk[..]].concat();
        let p = normalize_lrc(&decode_text(&line).unwrap()).unwrap();
        assert_eq!(p.text, "[00:01.00]你好");
    }

    #[test]
    fn decode_garbage_rejected() {
        assert_eq!(decode_text(&[0xFF, 0xFF, 0xFF]).unwrap_err(), LrcError::Encoding);
    }

    #[test]
    fn read_file_checks_extension_size_and_encoding() {
        let t = Tmp::new();
        let ok = t.0.join("a.lrc");
        std::fs::write(&ok, b"[00:01.00]hi\n").unwrap();
        assert!(read_lrc_bytes(&ok).unwrap().synced);
        let gbk = t.0.join("g.LRC");
        std::fs::write(&gbk, [&b"[00:01.00]"[..], &[0xC4, 0xE3][..]].concat()).unwrap();
        assert_eq!(read_lrc_bytes(&gbk).unwrap().text, "[00:01.00]你");
        let bad_ext = t.0.join("a.mp3");
        std::fs::write(&bad_ext, b"[00:01.00]hi").unwrap();
        assert_eq!(read_lrc_bytes(&bad_ext).unwrap_err(), "bad_file");
        let big = t.0.join("big.lrc");
        std::fs::write(&big, vec![b'a'; (LRC_FILE_MAX_BYTES + 1) as usize]).unwrap();
        assert_eq!(read_lrc_bytes(&big).unwrap_err(), "too_large");
        let junk = t.0.join("junk.lrc");
        std::fs::write(&junk, [0xFFu8, 0xFF, 0xFF]).unwrap();
        assert_eq!(read_lrc_bytes(&junk).unwrap_err(), "encoding");
        assert_eq!(read_lrc_bytes(&t.0.join("none.lrc")).unwrap_err(), "io");
    }

    fn rec(path: &str, lrc: &str) -> UserLyric {
        UserLyric { path: path.into(), lrc: lrc.into(), source: "manual".into(), saved_at: 1, offset_ms: 0 }
    }

    #[test]
    fn store_roundtrip_and_key_is_case_and_slash_insensitive() {
        let t = Tmp::new();
        store_write(&t.0, &rec(r"C:\Music\A.flac", "[00:01.00]x")).unwrap();
        assert_eq!(store_read(&t.0, "c:/music/a.FLAC").unwrap().lrc, "[00:01.00]x");
        assert!(store_read(&t.0, r"C:\Music\B.flac").is_none());
        assert_eq!(store_key(r"C:\Music\A.flac"), store_key(r"\\?\c:/MUSIC/a.flac"));
    }

    #[test]
    fn store_key_bytes_are_stable() {
        assert_eq!(store_key(r"\\?\D:/Music/Artist/歌曲 01.FLAC"), "83d28c886de2659e");
    }

    #[test]
    fn store_overwrite_is_atomic_and_leaves_no_tmp() {
        let t = Tmp::new();
        store_write(&t.0, &rec(r"C:\a.flac", "one")).unwrap();
        store_write(&t.0, &rec(r"C:\a.flac", "two")).unwrap();
        assert_eq!(store_read(&t.0, r"C:\a.flac").unwrap().lrc, "two");
        let names: Vec<String> = std::fs::read_dir(&t.0)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().to_string())
            .collect();
        assert_eq!(names.len(), 1);
        assert!(names[0].ends_with(".json"));
    }

    #[test]
    fn store_delete_and_corrupt_file() {
        let t = Tmp::new();
        store_write(&t.0, &rec(r"C:\a.flac", "one")).unwrap();
        assert!(store_delete(&t.0, r"C:\a.flac"));
        assert!(store_read(&t.0, r"C:\a.flac").is_none());
        assert!(!store_delete(&t.0, r"C:\a.flac"));
        std::fs::write(file_of(&t.0, r"C:\b.flac"), "{not json").unwrap();
        assert!(store_read(&t.0, r"C:\b.flac").is_none());
    }

    #[test]
    fn store_migrate_moves_record() {
        let t = Tmp::new();
        store_write(&t.0, &rec(r"C:\old.flac", "keep")).unwrap();
        assert!(store_migrate(&t.0, r"C:\old.flac", r"C:\new.flac"));
        assert!(store_read(&t.0, r"C:\old.flac").is_none());
        assert_eq!(store_read(&t.0, r"C:\new.flac").unwrap().lrc, "keep");
        assert!(!store_migrate(&t.0, r"C:\missing.flac", r"C:\x.flac"));
        store_write(&t.0, &rec(r"C:\busy.flac", "mine")).unwrap();
        store_write(&t.0, &rec(r"C:\src.flac", "src")).unwrap();
        assert!(!store_migrate(&t.0, r"C:\src.flac", r"C:\busy.flac"));
        assert_eq!(store_read(&t.0, r"C:\busy.flac").unwrap().lrc, "mine");
        assert_eq!(store_read(&t.0, r"C:\src.flac").unwrap().lrc, "src");
    }

    #[test]
    fn sidecar_matches_stem_and_ignores_bad_files() {
        let t = Tmp::new();
        let song = t.0.join("01. a.b.flac");
        assert_eq!(sidecar_lrc(&song), None);
        std::fs::write(t.0.join("01. a.b.LRC"), "").unwrap();
        assert_eq!(sidecar_lrc(&song), None);
        std::fs::write(t.0.join("01. a.b.LRC"), "[00:01.00]x\r\n").unwrap();
        assert_eq!(sidecar_lrc(&song).as_deref(), Some("[00:01.00]x"));
    }

    #[test]
    fn first_time_skips_meta_empty_and_takes_earliest() {
        assert_eq!(first_time_s("[ti:x]\n[00:00.00]\n[00:12.50]b\n[00:03.20]a\n"), Some(3.2));
        assert_eq!(first_time_s("[00:20.00][00:05.00]chorus\n"), Some(5.0));
        assert_eq!(first_time_s("plain\ntext"), None);
        assert_eq!(first_time_s(""), None);
    }

    #[test]
    fn length_tag_variants() {
        assert_eq!(length_tag_s("[ti:x]\n[length:03:45]\n[00:01.00]a"), Some(225.0));
        assert_eq!(length_tag_s("[Length: 4:05.5]"), Some(245.5));
        assert_eq!(length_tag_s("[length:00:00]"), None);
        assert_eq!(length_tag_s("[length:03:75]"), None);
        assert_eq!(length_tag_s("[length:abc]"), None);
        assert_eq!(length_tag_s("[00:01.00]a"), None);
    }

    #[test]
    fn offset_is_stored_clamped_and_migrates() {
        let t = Tmp::new();
        let mut r = rec(r"C:\a.flac", "[00:01.00]x");
        r.offset_ms = 400;
        store_write(&t.0, &r).unwrap();
        assert_eq!(store_read(&t.0, r"C:\a.flac").unwrap().offset_ms, 400);
        assert!(store_set_offset(&t.0, r"C:\a.flac", -300));
        assert_eq!(store_read(&t.0, r"C:\a.flac").unwrap().offset_ms, -300);
        assert!(store_set_offset(&t.0, r"C:\a.flac", 10_000_000));
        assert_eq!(store_read(&t.0, r"C:\a.flac").unwrap().offset_ms, OFFSET_MAX_MS);
        assert!(!store_set_offset(&t.0, r"C:\none.flac", 100));
        assert!(store_migrate(&t.0, r"C:\a.flac", r"C:\b.flac"));
        assert_eq!(store_read(&t.0, r"C:\b.flac").unwrap().offset_ms, OFFSET_MAX_MS);
    }

    #[test]
    fn old_record_without_offset_reads_as_zero() {
        let t = Tmp::new();
        let json = r#"{"path":"C:\\a.flac","lrc":"x","source":"manual","saved_at":1}"#;
        std::fs::write(file_of(&t.0, r"C:\a.flac"), json).unwrap();
        assert_eq!(store_read(&t.0, r"C:\a.flac").unwrap().offset_ms, 0);
    }
}
