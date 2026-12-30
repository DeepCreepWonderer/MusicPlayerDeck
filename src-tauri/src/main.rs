#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod audio;
mod decode;
mod crossfeed;
mod gapless;
mod loudness;
mod lrclib;
mod lyric_sync;
mod lyrics;
mod openwith;
mod outstream;
mod ramp;
mod resample;
mod scan;
mod scan_cache;
mod share;
mod spectrum;
mod wasapi_out;
mod watch;

use audio::{Audio, PFilter, Status};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Arc;
use std::sync::Mutex;
use tauri::Manager;
use watch::WatchManager;

struct AuthorizedRoots(Mutex<Vec<PathBuf>>);

struct AuthorizedFiles(Mutex<Vec<PathBuf>>);

struct PendingRoots(Mutex<Vec<String>>);

fn revive_pending(pending: &PendingRoots, roots: &AuthorizedRoots, watcher: &WatchManager) {
    let waiting = pending.0.lock().unwrap().clone();
    for raw in waiting {
        let Ok(canon) = std::fs::canonicalize(&raw) else { continue };
        if !canon.is_dir() {
            continue;
        }
        let mut waiting = pending.0.lock().unwrap();
        let Some(i) = waiting.iter().position(|p| *p == raw) else { continue };
        waiting.remove(i);
        let mut list = roots.0.lock().unwrap();
        if !list.contains(&canon) {
            list.push(canon.clone());
        }
        drop(list);
        watcher.watch(canon);
    }
}

#[derive(serde::Serialize)]
struct ScanResult {
    tracks: Vec<scan::Track>,
    unavailable: Vec<String>,
}

#[derive(Debug, PartialEq, Clone, Copy)]
enum Access {
    Denied,
    Folder,
    FileOnly,
}

impl AuthorizedRoots {
    fn is_authorized(&self, target: &Path) -> bool {
        let Ok(canon) = std::fs::canonicalize(target) else {
            return false;
        };
        let roots = self.0.lock().unwrap();
        path_authorized(&canon, &roots)
    }
}

fn path_authorized(target_canon: &Path, roots: &[PathBuf]) -> bool {
    roots.iter().any(|r| target_canon.starts_with(r))
}

fn file_authorized(target_canon: &Path, files: &[PathBuf]) -> bool {
    files.iter().any(|f| target_canon == f)
}

fn classify_access(target_canon: &Path, roots: &[PathBuf], files: &[PathBuf]) -> Access {
    if path_authorized(target_canon, roots) {
        Access::Folder
    } else if file_authorized(target_canon, files) {
        Access::FileOnly
    } else {
        Access::Denied
    }
}

fn access_of(target: &Path, roots: &AuthorizedRoots, files: &AuthorizedFiles) -> Access {
    let Ok(canon) = std::fs::canonicalize(target) else {
        return Access::Denied;
    };
    let r = roots.0.lock().unwrap();
    let f = files.0.lock().unwrap();
    classify_access(&canon, &r, &f)
}

fn restore_files(raw: &[String]) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::new();
    for r in raw {
        if let Ok(canon) = std::fs::canonicalize(r) {
            if canon.is_file() && scan::is_supported(&canon) && !out.contains(&canon) {
                out.push(canon);
            }
        }
    }
    out
}

fn normalize_loose(s: &str) -> String {
    let trimmed = s.trim_end_matches(['\\', '/']);
    let stripped = trimmed.strip_prefix(r"\\?\").unwrap_or(trimmed);
    stripped.to_ascii_lowercase()
}

#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct ProfileData {
    name: String,
    preamp_db: f32,
    filters: Vec<PFilter>,
}

fn num_after(tokens: &[&str], key: &str) -> Option<f32> {
    let i = tokens.iter().position(|t| t.eq_ignore_ascii_case(key))?;
    tokens.get(i + 1)?.parse::<f32>().ok()
}

fn parse_parametric(text: &str) -> (Vec<PFilter>, f32) {
    let mut preamp = 0.0f32;
    let mut filters = Vec::new();
    for raw in text.lines() {
        let line = raw.trim().trim_matches(|c: char| c == '\u{feff}' || c == '\u{200b}');
        let t: Vec<&str> = line.split_whitespace().collect();
        if t.is_empty() {
            continue;
        }
        if t[0].eq_ignore_ascii_case("Preamp:") {
            preamp = t.iter().skip(1).find_map(|x| x.parse::<f32>().ok()).unwrap_or(0.0);
            continue;
        }
        if !t[0].eq_ignore_ascii_case("Filter") || !t.iter().any(|x| x.eq_ignore_ascii_case("ON")) {
            continue;
        }
        let kind = t.iter().find_map(|x| match x.to_ascii_uppercase().as_str() {
            "PK" | "PEQ" => Some("peak"),
            "LSC" | "LS" => Some("low_shelf"),
            "HSC" | "HS" => Some("high_shelf"),
            _ => None,
        });
        let kind = match kind {
            Some(k) => k,
            None => continue,
        };
        let (freq, gain) = match (num_after(&t, "Fc"), num_after(&t, "Gain")) {
            (Some(f), Some(g)) => (f, g),
            _ => continue,
        };
        let q = num_after(&t, "Q").unwrap_or(0.707);
        filters.push(PFilter { kind: kind.to_string(), freq, gain, q });
    }
    (filters, preamp)
}

#[tauri::command(async)]
fn path_exists(path: String) -> bool {
    Path::new(&path).is_dir()
}

#[tauri::command(async)]
fn scan_folder(
    app: tauri::AppHandle,
    path: String,
    scan_id: Option<u32>,
    full: Option<bool>,
    roots: tauri::State<AuthorizedRoots>,
    pending: tauri::State<PendingRoots>,
    watcher: tauri::State<WatchManager>,
) -> Vec<scan::Track> {
    revive_pending(&pending, &roots, &watcher);
    if !roots.is_authorized(Path::new(&path)) {
        return Vec::new();
    }
    if full == Some(true) {
        scan_cache::forget_tree(Path::new(&path));
    }
    let progress = scan::Progress::new();
    let (tracks, _) = scan::scan_until(&path, &AtomicBool::new(false), &|| {
        if let Some(found) = progress.tick() {
            use tauri::Emitter;
            let _ = app.emit("scan_progress", serde_json::json!({ "scanId": scan_id, "found": found }));
        }
    });
    scan_cache::flush();
    tracks
}

static SCAN_CANCEL: AtomicBool = AtomicBool::new(false);

#[tauri::command]
fn cancel_scan() {
    SCAN_CANCEL.store(true, Ordering::SeqCst);
}

#[tauri::command(async)]
fn scan_folders(
    app: tauri::AppHandle,
    paths: Vec<String>,
    scan_id: u32,
    full: Option<bool>,
    roots: tauri::State<AuthorizedRoots>,
    pending: tauri::State<PendingRoots>,
    watcher: tauri::State<WatchManager>,
) -> Option<ScanResult> {
    SCAN_CANCEL.store(false, Ordering::SeqCst);
    revive_pending(&pending, &roots, &watcher);
    let (authorized, mut unavailable): (Vec<String>, Vec<String>) = paths
        .into_iter()
        .partition(|p| roots.is_authorized(Path::new(p)));
    for p in &authorized {
        let Ok(canon) = std::fs::canonicalize(p) else { continue };
        if roots.0.lock().unwrap().contains(&canon) {
            watcher.unwatch(&canon);
            watcher.watch(canon);
        }
    }
    if full == Some(true) {
        authorized.iter().for_each(|p| scan_cache::forget_tree(Path::new(p)));
    }
    let total = authorized.len();
    let done = Arc::new(AtomicUsize::new(0));
    let progress = Arc::new(scan::Progress::new());
    let handles: Vec<_> = authorized
        .into_iter()
        .map(|p| {
            let folder = p.clone();
            let app = app.clone();
            let done = done.clone();
            let progress = progress.clone();
            let handle = std::thread::spawn(move || {
                use tauri::Emitter;
                let tracks = scan::scan_until(&p, &SCAN_CANCEL, &|| {
                    if let Some(found) = progress.tick() {
                        let _ = app.emit("scan_progress", serde_json::json!({ "scanId": scan_id, "found": found }));
                    }
                });
                let d = done.fetch_add(1, Ordering::SeqCst) + 1;
                let _ = app.emit(
                    "scan_progress",
                    serde_json::json!({ "scanId": scan_id, "found": progress.count(), "done": d, "total": total, "folder": p }),
                );
                tracks
            });
            (folder, handle)
        })
        .collect();
    let mut merged = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for (folder, h) in handles {
        let Ok((tracks, bad)) = h.join() else {
            unavailable.push(folder);
            continue;
        };
        unavailable.extend(bad);
        for t in tracks {
            if seen.insert(t.path.clone()) {
                merged.push(t);
            }
        }
    }
    scan_cache::flush();
    if SCAN_CANCEL.load(Ordering::SeqCst) {
        return None;
    }
    merged.sort_by(|a, b| {
        a.album
            .to_lowercase()
            .cmp(&b.album.to_lowercase())
            .then(a.title.to_lowercase().cmp(&b.title.to_lowercase()))
    });
    Some(ScanResult { tracks: merged, unavailable })
}

#[tauri::command(async)]
fn authorize_folder(
    path: String,
    roots: tauri::State<AuthorizedRoots>,
    watcher: tauri::State<WatchManager>,
) -> bool {
    let Ok(canon) = std::fs::canonicalize(&path) else {
        return false;
    };
    if !canon.is_dir() {
        return false;
    }
    {
        let mut list = roots.0.lock().unwrap();
        if !list.contains(&canon) {
            list.push(canon.clone());
        }
    }
    watcher.watch(canon);
    true
}

#[tauri::command(async)]
fn revoke_folder(
    path: String,
    roots: tauri::State<AuthorizedRoots>,
    pending: tauri::State<PendingRoots>,
    watcher: tauri::State<WatchManager>,
) {
    let norm = normalize_loose(&path);
    pending.0.lock().unwrap().retain(|p| normalize_loose(p) != norm);
    let resolved = std::fs::canonicalize(&path);
    let mut list = roots.0.lock().unwrap();
    match resolved {
        Ok(canon) => {
            list.retain(|r| *r != canon);
            watcher.unwatch(&canon);
        }
        Err(_) => {
            let mut removed = Vec::new();
            list.retain(|r| {
                let keep = normalize_loose(&r.to_string_lossy()) != norm;
                if !keep {
                    removed.push(r.clone());
                }
                keep
            });
            for r in removed {
                watcher.unwatch(&r);
            }
        }
    }
}

#[tauri::command(async)]
fn authorize_files(paths: Vec<String>, files: tauri::State<AuthorizedFiles>) -> Vec<String> {
    let found: Vec<(String, PathBuf)> = paths
        .into_iter()
        .filter_map(|p| {
            let canon = restore_files(std::slice::from_ref(&p)).pop()?;
            Some((p, canon))
        })
        .collect();
    let mut list = files.0.lock().unwrap();
    found
        .into_iter()
        .map(|(p, canon)| {
            if !list.contains(&canon) {
                list.push(canon);
            }
            p
        })
        .collect()
}

#[tauri::command(async)]
fn revoke_file(path: String, files: tauri::State<AuthorizedFiles>) {
    let resolved = std::fs::canonicalize(&path);
    let mut list = files.0.lock().unwrap();
    match resolved {
        Ok(canon) => list.retain(|f| *f != canon),
        Err(_) => {
            let norm = normalize_loose(&path);
            list.retain(|f| normalize_loose(&f.to_string_lossy()) != norm);
        }
    }
}

#[tauri::command(async)]
fn scan_files(
    app: tauri::AppHandle,
    paths: Vec<String>,
    scan_id: Option<u32>,
    scan_base: Option<usize>,
    roots: tauri::State<AuthorizedRoots>,
    files: tauri::State<AuthorizedFiles>,
    cancellable: Option<bool>,
    full: Option<bool>,
) -> Option<ScanResult> {
    let cancellable = cancellable.unwrap_or(false);
    if cancellable {
        SCAN_CANCEL.store(false, Ordering::SeqCst);
    }
    let mut out = Vec::new();
    let mut unavailable = Vec::new();
    let mut seen: Vec<PathBuf> = Vec::new();
    let progress = scan::Progress::new();
    for p in paths {
        if cancellable && SCAN_CANCEL.load(Ordering::SeqCst) {
            scan_cache::flush();
            return None;
        }
        let path = Path::new(&p);
        let canon = std::fs::canonicalize(path).ok().filter(|c| c.is_file());
        let Some(canon) = canon.filter(|_| access_of(path, &roots, &files) != Access::Denied) else {
            if !scan::file_deleted(path) {
                unavailable.push(p);
            }
            continue;
        };
        if seen.contains(&canon) {
            continue;
        }
        if full == Some(true) {
            scan_cache::forget(path);
        }
        if let Some(t) = scan::read_one(path) {
            seen.push(canon);
            out.push(t);
            if let (Some(n), Some(id)) = (progress.tick(), scan_id) {
                use tauri::Emitter;
                let found = scan_base.unwrap_or(0) + n;
                let _ = app.emit("scan_progress", serde_json::json!({ "scanId": id, "found": found }));
            }
        }
    }
    scan_cache::flush();
    Some(ScanResult { tracks: out, unavailable })
}

fn data_file(app: &tauri::AppHandle, name: &str) -> Option<PathBuf> {
    let dir = app.path().app_data_dir().ok()?;
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir.join(name))
}

static LIBRARY_IO: Mutex<()> = Mutex::new(());

fn json_len(v: &serde_json::Value, key: &str) -> usize {
    v.get(key).and_then(|x| x.as_array()).map(|a| a.len()).unwrap_or(0)
}

fn library_write_blocked(p: &Path, data: &serde_json::Value) -> bool {
    if json_len(data, "tracks") > 0 {
        return false;
    }
    if !p.exists() && has_bad_copy(p) {
        return true;
    }
    if json_len(data, "folders") == 0 && json_len(data, "files") == 0 {
        return false;
    }
    let Ok(s) = std::fs::read_to_string(p) else { return false };
    let Ok(old) = serde_json::from_str::<serde_json::Value>(&s) else { return false };
    if json_len(&old, "tracks") == 0 {
        return false;
    }
    let (nf, of) = (str_set(data, "folders"), str_set(&old, "folders"));
    let (nl, ol) = (str_set(data, "files"), str_set(&old, "files"));
    let subset = nf.is_subset(&of) && nl.is_subset(&ol);
    let smaller = nf.len() < of.len() || nl.len() < ol.len();
    !(subset && smaller)
}

fn str_set(v: &serde_json::Value, key: &str) -> std::collections::HashSet<String> {
    v.get(key)
        .and_then(|x| x.as_array())
        .map(|a| a.iter().map(|e| e.as_str().map(String::from).unwrap_or_else(|| e.to_string())).collect())
        .unwrap_or_default()
}

const LOG_MAX_BYTES: u64 = 64 * 1024;

fn append_log(dir: &Path, name: &str, line: &str) {
    use std::io::Write;
    let path = dir.join(name);
    if std::fs::metadata(&path).map(|m| m.len() > LOG_MAX_BYTES).unwrap_or(false) {
        if let Ok(bytes) = std::fs::read(&path) {
            let keep = &bytes[bytes.len() - (LOG_MAX_BYTES as usize / 2)..];
            let start = keep.iter().position(|&b| b == b'\n').map(|i| i + 1).unwrap_or(0);
            let _ = std::fs::write(&path, &keep[start..]);
        }
    }
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(f, "{}", line);
    }
}

fn save_library_to(p: &Path, data: &serde_json::Value) -> bool {
    if library_write_blocked(p, data) {
        eprintln!("[library] refused to overwrite {} with empty tracks", p.display());
        if let Some(dir) = p.parent() {
            append_log(dir, "library-guard.log", &format!("{} refused empty-tracks overwrite of library.json", unix_ts()));
        }
        return false;
    }
    refresh_recent_bak(p);
    write_json_atomic(p, data);
    true
}

#[tauri::command(async)]
fn save_library(app: tauri::AppHandle, data: serde_json::Value) {
    let _guard = LIBRARY_IO.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(p) = data_file(&app, "library.json") {
        save_library_to(&p, &data);
    }
}

#[tauri::command(async)]
fn load_library(app: tauri::AppHandle) -> Option<serde_json::Value> {
    let _guard = LIBRARY_IO.lock().unwrap_or_else(|e| e.into_inner());
    let p = data_file(&app, "library.json")?;
    read_json_guarded(&p)
}

static READ_LOCK: Mutex<()> = Mutex::new(());
static UNREADABLE: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());
static RECOVERY_NOTES: Mutex<Vec<(PathBuf, &'static str)>> = Mutex::new(Vec::new());

fn sibling(p: &Path, suffix: &str) -> PathBuf {
    let mut name = p.file_name().unwrap_or_default().to_os_string();
    name.push(suffix);
    p.with_file_name(name)
}

fn has_bad_copy(p: &Path) -> bool {
    let prefix = format!("{}.bad-", p.file_name().unwrap_or_default().to_string_lossy());
    let Some(Ok(entries)) = p.parent().map(std::fs::read_dir) else { return false };
    entries.flatten().any(|e| e.file_name().to_string_lossy().starts_with(&prefix))
}

fn note_recovery(p: &Path, kind: &'static str) {
    let mut notes = RECOVERY_NOTES.lock().unwrap_or_else(|e| e.into_inner());
    if !notes.iter().any(|(q, k)| q == p && *k == kind) {
        notes.push((p.to_path_buf(), kind));
    }
}

fn set_unreadable(p: &Path, on: bool) {
    let mut list = UNREADABLE.lock().unwrap_or_else(|e| e.into_inner());
    list.retain(|q| q != p);
    if on {
        list.push(p.to_path_buf());
        note_recovery(p, "unreadable");
    } else {
        RECOVERY_NOTES.lock().unwrap_or_else(|e| e.into_inner()).retain(|(q, k)| q != p || *k != "unreadable");
    }
}

fn parse_object(bytes: &[u8]) -> Option<serde_json::Value> {
    serde_json::from_slice::<serde_json::Value>(bytes).ok().filter(|v| v.is_object())
}

const RECENT_BAK_SECS: u64 = 600;

fn refresh_recent_bak(p: &Path) {
    let bak = sibling(p, ".bak2");
    let age = std::fs::metadata(&bak).and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok());
    if age.is_some_and(|d| d.as_secs() < RECENT_BAK_SECS) {
        return;
    }
    if let Some(v) = std::fs::read(p).ok().and_then(|b| parse_object(&b)) {
        write_json_atomic(&bak, &v);
    }
}

fn read_json_guarded(p: &Path) -> Option<serde_json::Value> {
    let _guard = READ_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let bytes = match std::fs::read(p) {
        Ok(b) => b,
        Err(e) => {
            if e.kind() != std::io::ErrorKind::NotFound {
                set_unreadable(p, true);
            }
            return None;
        }
    };
    set_unreadable(p, false);
    let bak = sibling(p, ".bak");
    if let Some(v) = parse_object(&bytes) {
        if std::fs::read(&bak).ok() != serde_json::to_vec(&v).ok() {
            write_json_atomic(&bak, &v);
        }
        return Some(v);
    }
    let bad = sibling(p, &format!(".bad-{}", unix_ts()));
    let mut baks = [sibling(p, ".bak2"), bak];
    baks.sort_by_key(|b| std::cmp::Reverse(std::fs::metadata(b).and_then(|m| m.modified()).ok()));
    let restored = baks.iter().find_map(|b| std::fs::read(b).ok().and_then(|b| parse_object(&b)));
    let kept = if restored.is_some() { std::fs::copy(p, &bad).map(|_| ()) } else { std::fs::rename(p, &bad) };
    if kept.is_err() {
        set_unreadable(p, true);
    } else if let Some(v) = &restored {
        write_json_atomic(p, v);
        note_recovery(p, "restored");
    } else {
        note_recovery(p, "lost");
    }
    restored
}

#[tauri::command]
fn take_recovery_notes() -> Vec<(String, &'static str)> {
    std::mem::take(&mut *RECOVERY_NOTES.lock().unwrap_or_else(|e| e.into_inner()))
        .into_iter()
        .map(|(p, kind)| (p.file_name().unwrap_or_default().to_string_lossy().into_owned(), kind))
        .collect()
}

fn unix_ts() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

static PREFS_WRITE_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn write_json_atomic(p: &std::path::Path, data: &serde_json::Value) {
    use std::io::Write;
    if UNREADABLE.lock().unwrap_or_else(|e| e.into_inner()).iter().any(|q| q == p) {
        return;
    }
    let Ok(s) = serde_json::to_string(data) else { return };
    let _guard = PREFS_WRITE_LOCK.lock();
    let mut tmp_name = p.file_name().unwrap_or_default().to_os_string();
    tmp_name.push(".tmp");
    let tmp = p.with_file_name(tmp_name);
    let written = std::fs::File::create(&tmp).and_then(|mut f| {
        f.write_all(s.as_bytes())?;
        f.sync_all()
    });
    if written.is_ok() {
        let mut res = std::fs::rename(&tmp, p);
        if res.is_err() {
            std::thread::sleep(std::time::Duration::from_millis(80));
            res = std::fs::rename(&tmp, p);
        }
        if let Err(e) = res {
            eprintln!("[save] rename failed for {}: {}", p.display(), e);
            if let Some(dir) = p.parent() {
                append_log(dir, "save-error.log", &format!("{} rename failed for {}: {}", unix_ts(), p.display(), e));
            }
        }
    }
}

#[tauri::command(async)]
fn save_prefs(app: tauri::AppHandle, data: serde_json::Value) {
    let Some(p) = data_file(&app, "prefs.json") else { return };
    refresh_recent_bak(&p);
    write_json_atomic(&p, &data);
}

#[tauri::command(async)]
fn save_session(app: tauri::AppHandle, data: serde_json::Value) {
    let Some(p) = data_file(&app, "session.json") else { return };
    write_json_atomic(&p, &data);
}

#[tauri::command(async)]
fn load_session(app: tauri::AppHandle) -> Option<serde_json::Value> {
    let p = data_file(&app, "session.json")?;
    let s = std::fs::read_to_string(&p).ok()?;
    serde_json::from_str(&s).ok()
}

#[tauri::command(async)]
fn load_prefs(app: tauri::AppHandle) -> Option<serde_json::Value> {
    let p = data_file(&app, "prefs.json")?;
    read_json_guarded(&p)
}

#[tauri::command(async)]
fn backup_prefs_migration(app: tauri::AppHandle, raw: String) -> bool {
    let Ok(base) = app.path().app_data_dir() else { return false };
    let dir = base.join("backup");
    if std::fs::create_dir_all(&dir).is_err() {
        return false;
    }
    let file = dir.join(format!("localStorage-migrated-{}.json", unix_ts()));
    std::fs::write(file, raw).is_ok()
}

#[tauri::command(async)]
fn get_cover(
    path: String,
    roots: tauri::State<AuthorizedRoots>,
    files: tauri::State<AuthorizedFiles>,
) -> Option<String> {
    match access_of(Path::new(&path), &roots, &files) {
        Access::Folder => scan::cover(&path),
        Access::FileOnly => scan::embedded_cover(&path),
        Access::Denied => None,
    }
}

#[tauri::command(async)]
fn get_lyrics(
    path: String,
    roots: tauri::State<AuthorizedRoots>,
    files: tauri::State<AuthorizedFiles>,
) -> Option<String> {
    if access_of(Path::new(&path), &roots, &files) == Access::Denied {
        return None;
    }
    scan::lyrics(&path)
}

fn lyrics_dir(app: &tauri::AppHandle) -> Option<PathBuf> {
    Some(app.path().app_data_dir().ok()?.join("lyrics"))
}

static LYRICS_IO: Mutex<()> = Mutex::new(());

struct OnlineLyrics(AtomicBool);

impl OnlineLyrics {
    fn on(&self) -> bool {
        self.0.load(Ordering::SeqCst)
    }
}

#[tauri::command]
fn set_online_lyrics(on: bool, flag: tauri::State<OnlineLyrics>) {
    flag.0.store(on, Ordering::SeqCst);
}

#[derive(serde::Serialize)]
struct LyricsInfo {
    text: Option<String>,
    user: bool,
    source: Option<String>,
    has_fallback: bool,
    offset_ms: i64,
}

#[tauri::command(async)]
fn get_lyrics_ex(
    app: tauri::AppHandle,
    path: String,
    allow_user: Option<bool>,
    roots: tauri::State<AuthorizedRoots>,
    files: tauri::State<AuthorizedFiles>,
) -> LyricsInfo {
    if access_of(Path::new(&path), &roots, &files) == Access::Denied {
        return LyricsInfo { text: None, user: false, source: None, has_fallback: false, offset_ms: 0 };
    }
    let sidecar = lyrics::sidecar_lrc(Path::new(&path));
    let source = sidecar.is_some().then(|| "lrc".to_string());
    let fallback = sidecar.or_else(|| scan::lyrics(&path));
    let has_fallback = fallback.is_some();
    let user = if allow_user.unwrap_or(false) {
        let _g = LYRICS_IO.lock().unwrap_or_else(|e| e.into_inner());
        lyrics_dir(&app).and_then(|d| lyrics::store_read(&d, &path))
    } else {
        None
    };
    match user {
        Some(u) => LyricsInfo {
            text: Some(u.lrc),
            user: true,
            source: Some(u.source),
            has_fallback,
            offset_ms: lyrics::clamp_offset(u.offset_ms),
        },
        None => LyricsInfo { text: fallback, user: false, source, has_fallback, offset_ms: 0 },
    }
}

#[derive(serde::Serialize)]
struct LyricsSaved {
    synced: bool,
    lines: usize,
}

#[derive(serde::Deserialize)]
struct LyricsDraft {
    lrc: String,
    source: String,
    offset_ms: Option<i64>,
}

#[tauri::command(async)]
fn save_user_lyrics(
    app: tauri::AppHandle,
    path: String,
    draft: LyricsDraft,
    roots: tauri::State<AuthorizedRoots>,
    files: tauri::State<AuthorizedFiles>,
    flag: tauri::State<OnlineLyrics>,
) -> Result<LyricsSaved, String> {
    if !flag.on() || access_of(Path::new(&path), &roots, &files) == Access::Denied {
        return Err("denied".into());
    }
    let LyricsDraft { lrc, source, offset_ms } = draft;
    if !matches!(source.as_str(), "lrclib" | "file" | "manual") {
        return Err("error".into());
    }
    let parsed = lyrics::normalize_lrc(&lrc).map_err(|e| e.code().to_string())?;
    let dir = lyrics_dir(&app).ok_or_else(|| "io".to_string())?;
    let rec = lyrics::UserLyric {
        path,
        lrc: parsed.text,
        source,
        saved_at: unix_ts(),
        offset_ms: if parsed.synced { lyrics::clamp_offset(offset_ms.unwrap_or(0)) } else { 0 },
    };
    let _g = LYRICS_IO.lock().unwrap_or_else(|e| e.into_inner());
    lyrics::store_write(&dir, &rec).map_err(|_| "io".to_string())?;
    Ok(LyricsSaved { synced: parsed.synced, lines: parsed.lines })
}

#[tauri::command(async)]
fn set_lyrics_offset(
    app: tauri::AppHandle,
    path: String,
    offset_ms: i64,
    roots: tauri::State<AuthorizedRoots>,
    files: tauri::State<AuthorizedFiles>,
    flag: tauri::State<OnlineLyrics>,
) -> bool {
    if !flag.on() || access_of(Path::new(&path), &roots, &files) == Access::Denied {
        return false;
    }
    let Some(dir) = lyrics_dir(&app) else { return false };
    let _g = LYRICS_IO.lock().unwrap_or_else(|e| e.into_inner());
    lyrics::store_set_offset(&dir, &path, offset_ms)
}

#[derive(serde::Serialize)]
struct AutoOffset {
    offset_ms: i64,
    applied: bool,
}

#[tauri::command(async)]
fn lyrics_auto_offset(
    path: String,
    lrc: String,
    ref_duration_s: Option<f64>,
    local_ms: Option<u64>,
    roots: tauri::State<AuthorizedRoots>,
    files: tauri::State<AuthorizedFiles>,
    flag: tauri::State<OnlineLyrics>,
) -> AutoOffset {
    let zero = AutoOffset { offset_ms: 0, applied: false };
    if !flag.on() || access_of(Path::new(&path), &roots, &files) == Access::Denied {
        return zero;
    }
    let est = lyric_sync::auto_offset(Path::new(&path), &lrc, ref_duration_s, local_ms.unwrap_or(0));
    AutoOffset { offset_ms: est.offset_ms, applied: est.reason == lyric_sync::Reason::Applied }
}

#[tauri::command(async)]
fn delete_user_lyrics(
    app: tauri::AppHandle,
    path: String,
    roots: tauri::State<AuthorizedRoots>,
    files: tauri::State<AuthorizedFiles>,
    flag: tauri::State<OnlineLyrics>,
) -> bool {
    if !flag.on() || access_of(Path::new(&path), &roots, &files) == Access::Denied {
        return false;
    }
    let Some(dir) = lyrics_dir(&app) else { return false };
    let _g = LYRICS_IO.lock().unwrap_or_else(|e| e.into_inner());
    lyrics::store_delete(&dir, &path)
}

#[tauri::command(async)]
fn rename_user_lyrics(
    app: tauri::AppHandle,
    from: String,
    to: String,
    roots: tauri::State<AuthorizedRoots>,
    files: tauri::State<AuthorizedFiles>,
) -> bool {
    if access_of(Path::new(&to), &roots, &files) == Access::Denied {
        return false;
    }
    let Some(dir) = lyrics_dir(&app) else { return false };
    let _g = LYRICS_IO.lock().unwrap_or_else(|e| e.into_inner());
    lyrics::store_migrate(&dir, &from, &to)
}

#[derive(serde::Serialize)]
struct LrcFile {
    text: String,
    synced: bool,
    lines: usize,
}

#[tauri::command(async)]
fn read_lrc_file(path: String, flag: tauri::State<OnlineLyrics>) -> Result<LrcFile, String> {
    if !flag.on() {
        return Err("disabled".into());
    }
    let p = lyrics::read_lrc_bytes(Path::new(&path))?;
    Ok(LrcFile { text: p.text, synced: p.synced, lines: p.lines })
}

#[tauri::command(async)]
fn lyrics_search(
    title: String,
    artist: String,
    album: String,
    duration_ms: u64,
    flag: tauri::State<OnlineLyrics>,
) -> lrclib::SearchOut {
    lrclib::search_gated(flag.on(), &title, &artist, &album, duration_ms)
}

#[tauri::command]
fn play(
    path: String,
    dur: u64,
    seq: u64,
    vol: Option<f32>,
    start: Option<u64>,
    paused: Option<bool>,
    audio: tauri::State<Audio>,
) {
    audio.play(
        path.into(),
        dur,
        seq,
        vol.map(|v| v.clamp(0.0, 1.0)),
        start.unwrap_or(0),
        paused.unwrap_or(false),
    );
}

#[tauri::command]
fn queue_next(seq: u64, path: Option<String>, dur: Option<u64>, audio: tauri::State<Audio>) {
    audio.queue_next(seq, path.map(PathBuf::from), dur.unwrap_or(0));
}

#[tauri::command]
fn gapless_test_report() -> Option<serde_json::Value> {
    #[cfg(feature = "gapless-probe")]
    {
        serde_json::to_value(gapless::probe::report()).ok()
    }
    #[cfg(not(feature = "gapless-probe"))]
    {
        None
    }
}

#[tauri::command]
fn set_spectrum(on: bool, audio: tauri::State<Audio>) {
    audio.spectrum().set_enabled(on);
}

#[tauri::command]
fn pause(audio: tauri::State<Audio>) {
    audio.pause();
}

#[tauri::command]
fn resume(audio: tauri::State<Audio>) {
    audio.resume();
}

#[tauri::command]
fn seek(ms: u64, audio: tauri::State<Audio>) {
    audio.seek(ms);
}

#[tauri::command]
fn set_volume(v: f32, audio: tauri::State<Audio>) {
    audio.set_volume(v);
}

#[tauri::command]
fn set_eq(gains: Vec<f32>, audio: tauri::State<Audio>) {
    audio.set_eq(gains);
}

#[tauri::command]
fn set_balance(b: f32, audio: tauri::State<Audio>) {
    audio.set_balance(b);
}

#[tauri::command]
fn status(audio: tauri::State<Audio>) -> Status {
    audio.status()
}

#[tauri::command(async)]
fn list_outputs(audio: tauri::State<Audio>) -> Vec<String> {
    audio.list_outputs()
}

#[tauri::command]
fn set_output(name: Option<String>, audio: tauri::State<Audio>) {
    audio.set_output(name);
}

#[tauri::command]
fn set_fade(ms: u64, audio: tauri::State<Audio>) {
    audio.set_fade(ms);
}

#[tauri::command]
fn set_exclusive(on: bool, audio: tauri::State<Audio>) {
    audio.set_exclusive(on);
}

#[tauri::command]
fn set_eq_bypass(on: bool, audio: tauri::State<Audio>) {
    audio.set_eq_bypass(on);
}

#[tauri::command]
fn set_replaygain(mode: u8, audio: tauri::State<Audio>) {
    audio.set_replaygain(mode);
}

#[tauri::command]
fn set_crossfeed(on: bool, audio: tauri::State<Audio>) {
    audio.set_crossfeed(on);
}

#[cfg(windows)]
#[tauri::command]
fn foreground_fullscreen(window: tauri::Window) -> bool {
    let Ok(own) = window.hwnd() else { return false };
    let own = own.0 as isize;
    use windows::Win32::Foundation::RECT;
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetDesktopWindow, GetForegroundWindow, GetShellWindow, GetWindowRect,
        GetWindowThreadProcessId,
    };
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.0.is_null() || hwnd == GetDesktopWindow() || hwnd == GetShellWindow() {
            return false;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == std::process::id() {
            return false;
        }
        let mut wr = RECT::default();
        if GetWindowRect(hwnd, &mut wr).is_err() {
            return false;
        }
        let hmon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        let own = windows::Win32::Foundation::HWND(own as *mut core::ffi::c_void);
        if MonitorFromWindow(own, MONITOR_DEFAULTTONEAREST) != hmon {
            return false;
        }
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !GetMonitorInfoW(hmon, &mut mi).as_bool() {
            return false;
        }
        let m = mi.rcMonitor;
        wr.left <= m.left && wr.top <= m.top && wr.right >= m.right && wr.bottom >= m.bottom
    }
}

#[cfg(not(windows))]
#[tauri::command]
fn foreground_fullscreen(_window: tauri::Window) -> bool {
    false
}

#[cfg(windows)]
#[tauri::command(async)]
fn window_fade(window: tauri::Window, hide: bool) {
    let raw = match window.hwnd() {
        Ok(h) => h.0 as isize,
        Err(_) => return,
    };
    unsafe {
        use windows::Win32::Foundation::{COLORREF, HWND};
        use windows::Win32::UI::WindowsAndMessaging::{
            GetWindowLongW, SetLayeredWindowAttributes, SetWindowLongW, ShowWindow, GWL_EXSTYLE,
            LWA_ALPHA, SW_HIDE, SW_SHOWNA, WS_EX_LAYERED,
        };
        let hwnd = HWND(raw as *mut core::ffi::c_void);
        let ex = GetWindowLongW(hwnd, GWL_EXSTYLE);
        SetWindowLongW(hwnd, GWL_EXSTYLE, ex | WS_EX_LAYERED.0 as i32);
        let steps = 12i32;
        if hide {
            for i in 0..=steps {
                let a = (255 * (steps - i) / steps) as u8;
                let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), a, LWA_ALPHA);
                std::thread::sleep(std::time::Duration::from_millis(15));
            }
            let _ = ShowWindow(hwnd, SW_HIDE);
        } else {
            let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 0, LWA_ALPHA);
            let _ = ShowWindow(hwnd, SW_SHOWNA);
            for i in 0..=steps {
                let a = (255 * i / steps) as u8;
                let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), a, LWA_ALPHA);
                std::thread::sleep(std::time::Duration::from_millis(15));
            }
            let ex2 = GetWindowLongW(hwnd, GWL_EXSTYLE);
            SetWindowLongW(hwnd, GWL_EXSTYLE, ex2 & !(WS_EX_LAYERED.0 as i32));
        }
    }
}

#[cfg(not(windows))]
#[tauri::command]
fn window_fade(_window: tauri::Window, _hide: bool) {}

const EQ_FILE_MAX_BYTES: u64 = 1_000_000;

#[tauri::command(async)]
fn parse_eq_file(path: String) -> Option<ProfileData> {
    let p = std::path::Path::new(&path);
    let ext_ok = p
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("txt"));
    if !ext_ok {
        return None;
    }
    let meta = std::fs::metadata(p).ok()?;
    if meta.len() > EQ_FILE_MAX_BYTES {
        return None;
    }
    let text = std::fs::read_to_string(&path).ok()?;
    let (filters, preamp_db) = parse_parametric(&text);
    if filters.is_empty() {
        return None;
    }
    let name = std::path::Path::new(&path)
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default()
        .replace(" ParametricEQ", "")
        .trim()
        .to_string();
    Some(ProfileData { name, preamp_db, filters })
}

const DECK_IMAGE_MAX_BYTES: u64 = 20 * 1024 * 1024;

fn image_mime(b: &[u8]) -> Option<&'static str> {
    if b.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if b.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else if b.len() > 12 && b.starts_with(b"RIFF") && &b[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

fn note_slot(slot: &str) -> bool {
    slot.strip_prefix("note-").is_some_and(|id| (1..=32).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()))
}

fn look_slot(slot: &str) -> bool {
    slot.strip_prefix("bg-").or_else(|| slot.strip_prefix("label-")).is_some_and(|id| (1..=16).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_digit()))
}

fn deck_image_name(slot: &str) -> Option<String> {
    (slot == "bg" || slot == "label" || look_slot(slot) || note_slot(slot)).then(|| format!("deck-{slot}.img"))
}

fn deck_image_file(app: &tauri::AppHandle, slot: &str) -> Result<PathBuf, String> {
    let name = deck_image_name(slot).ok_or("未知图片位置")?;
    data_file(app, &name).ok_or_else(|| "读不到应用数据目录".into())
}

#[tauri::command(async)]
fn deck_image_drop(app: tauri::AppHandle, slots: Vec<String>) {
    for slot in slots.iter().filter(|s| note_slot(s) || look_slot(s)) {
        if let Ok(file) = deck_image_file(&app, slot) {
            let _ = std::fs::remove_file(file);
        }
    }
}

#[tauri::command(async)]
fn deck_image(app: tauri::AppHandle, slot: String, path: Option<String>) -> Result<Option<String>, String> {
    use base64::Engine;
    let file = deck_image_file(&app, &slot)?;
    let bytes = match &path {
        Some(p) if p.to_ascii_lowercase().ends_with(".mpdeck") => {
            let b = share::look_image(Path::new(p), &slot)?;
            if b.len() as u64 > DECK_IMAGE_MAX_BYTES {
                return Err("图片超过 20MB".into());
            }
            b
        }
        Some(p) => {
            let p = Path::new(p);
            let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
            if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp") {
                return Err("只支持 PNG、JPG、WebP 图片".into());
            }
            let meta = std::fs::metadata(p).map_err(|_| "读不到这张图片")?;
            if meta.len() > DECK_IMAGE_MAX_BYTES {
                return Err("图片超过 20MB".into());
            }
            std::fs::read(p).map_err(|_| "读不到这张图片")?
        }
        None => match std::fs::read(&file) {
            Ok(b) => b,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(_) => return Err("读不到已保存的图片".into()),
        },
    };
    let mime = image_mime(&bytes).ok_or("这不是有效的图片")?;
    if path.is_some() {
        let tmp = file.with_extension("tmp");
        if std::fs::write(&tmp, &bytes).and_then(|_| std::fs::rename(&tmp, &file)).is_err() {
            let _ = std::fs::remove_file(&tmp);
            return Err("保存图片失败".into());
        }
    }
    Ok(Some(format!("data:{};base64,{}", mime, base64::engine::general_purpose::STANDARD.encode(&bytes))))
}

#[tauri::command]
fn confirm_exit(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn set_eq_profile(profile: Option<ProfileData>, audio: tauri::State<Audio>) {
    match profile {
        Some(p) => audio.set_profile(p.filters, p.preamp_db),
        None => audio.set_profile(Vec::new(), 0.0),
    }
}

fn session_win_size(session: &serde_json::Value, area: (f64, f64)) -> Option<(f64, f64)> {
    let get = |k: &str| session.get("win")?.get(k)?.as_f64().filter(|v| *v > 0.0);
    Some((get("w")?.min(area.0).max(720.0), get("h")?.min(area.1).max(480.0)))
}

fn show_main_window(app: &tauri::AppHandle) {
    let Some(win) = app.get_webview_window("main") else { return };
    let size = data_file(app, "session.json")
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|b| parse_object(&b))
        .and_then(|v| {
            let monitor = win.current_monitor().ok().flatten().or_else(|| win.primary_monitor().ok().flatten())?;
            let area = monitor.work_area().size.to_logical::<f64>(monitor.scale_factor());
            session_win_size(&v, (area.width, area.height))
        });
    if let Some((w, h)) = size {
        let _ = win.set_size(tauri::LogicalSize::new(w, h));
        let _ = win.center();
    }
    let _ = win.show();
    let _ = win.set_focus();
}

#[cfg(windows)]
fn receive_songs(app: tauri::AppHandle, mut rx: openwith::single::Receiver) {
    use tauri::Emitter;
    std::thread::spawn(move || loop {
        let Ok(paths) = rx.next() else {
            std::thread::sleep(std::time::Duration::from_millis(200));
            continue;
        };
        app.state::<openwith::PendingOpen>().0.lock().unwrap_or_else(|e| e.into_inner()).extend(paths);
        let _ = app.emit("open-files", ());
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
    });
}

fn main() {
    let songs = openwith::song_args(std::env::args_os());
    #[cfg(windows)]
    let mut receiver = {
        let name = openwith::single::pipe_name();
        let rx = openwith::single::claim(&name);
        if rx.is_none() {
            use windows::Win32::UI::WindowsAndMessaging::{AllowSetForegroundWindow, ASFW_ANY};
            let _ = unsafe { AllowSetForegroundWindow(ASFW_ANY) };
            if openwith::single::send(&name, &songs) {
                return;
            }
        }
        rx
    };
    let mut context = tauri::generate_context!();
    for w in context.config_mut().app.windows.iter_mut() {
        w.create = false;
        if w.label == "main" {
            w.visible = false;
        }
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    use tauri::Emitter;
                    use tauri_plugin_global_shortcut::{Code, Modifiers, ShortcutState};
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let act = if shortcut.matches(Modifiers::empty(), Code::MediaPlayPause) {
                        "playpause"
                    } else if shortcut.matches(Modifiers::empty(), Code::MediaTrackNext) {
                        "next"
                    } else if shortcut.matches(Modifiers::empty(), Code::MediaTrackPrevious) {
                        "prev"
                    } else if shortcut.matches(Modifiers::empty(), Code::MediaStop) {
                        "stop"
                    } else {
                        return;
                    };
                    let _ = app.emit("media", act);
                })
                .build(),
        )
        .manage(Audio::new())
        .manage(OnlineLyrics(AtomicBool::new(false)))
        .manage(AuthorizedRoots(Mutex::new(Vec::new())))
        .manage(AuthorizedFiles(Mutex::new(Vec::new())))
        .manage(PendingRoots(Mutex::new(Vec::new())))
        .manage(openwith::PendingOpen(Mutex::new(songs)))
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    use tauri::Emitter;
                    let _ = window.emit("app-close-requested", ());
                }
            }
        })
        .setup(move |app| {
            share::clear_share_tmp(app.handle());
            if let Some(p) = data_file(app.handle(), "scan-cache.json") {
                scan_cache::init(p);
            }
            if let Some(p) = data_file(app.handle(), "loudness.json") {
                loudness::init(p);
            }
            let library = data_file(app.handle(), "library.json").and_then(|p| {
                let _guard = LIBRARY_IO.lock().unwrap_or_else(|e| e.into_inner());
                read_json_guarded(&p)
            });
            if let Some(v) = library {
                if let Some(raw) = v.get("files").and_then(|f| f.as_array()) {
                    let raw: Vec<String> =
                        raw.iter().filter_map(|x| x.as_str().map(String::from)).collect();
                    let state = app.state::<AuthorizedFiles>();
                    let mut list = state.0.lock().unwrap();
                    for canon in restore_files(&raw) {
                        if !list.contains(&canon) {
                            list.push(canon);
                        }
                    }
                }
                if let Some(folders) = v.get("folders").and_then(|f| f.as_array()) {
                    let state = app.state::<AuthorizedRoots>();
                    let mut list = state.0.lock().unwrap();
                    for raw in folders.iter().filter_map(|f| f.as_str()) {
                        match std::fs::canonicalize(raw) {
                            Ok(canon) if !list.contains(&canon) => list.push(canon),
                            Ok(_) => {}
                            Err(_) => app.state::<PendingRoots>().0.lock().unwrap().push(raw.to_string()),
                        }
                    }
                }
            }
            app.manage(WatchManager::new(app.handle().clone()));
            {
                let roots_state = app.state::<AuthorizedRoots>();
                let watcher = app.state::<WatchManager>();
                let existing: Vec<PathBuf> = roots_state.0.lock().unwrap().clone();
                for root in existing {
                    watcher.watch(root);
                }
            }
            for cfg in &app.config().app.windows {
                tauri::WebviewWindowBuilder::from_config(app.handle(), cfg)?.build()?;
            }
            show_main_window(app.handle());
            #[cfg(windows)]
            if let Some(rx) = receiver.take() {
                receive_songs(app.handle().clone(), rx);
            }
            #[cfg(windows)]
            let main_hwnd = app
                .get_webview_window("main")
                .and_then(|w| w.hwnd().ok())
                .map(|h| h.0 as isize)
                .unwrap_or(0);
            #[cfg(not(windows))]
            let main_hwnd = 0isize;
            spectrum::spawn(app.handle().clone(), app.state::<Audio>().spectrum(), main_hwnd);
            #[cfg(desktop)]
            {
                use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut};
                let gs = app.global_shortcut();
                for code in [
                    Code::MediaPlayPause,
                    Code::MediaTrackNext,
                    Code::MediaTrackPrevious,
                    Code::MediaStop,
                ] {
                    let _ = gs.register(Shortcut::new(None, code));
                }
            }
            #[cfg(windows)]
            {
                if let Some(win) = app.get_webview_window("main") {
                    let handle = app.handle().clone();
                    let _ = win.with_webview(move |webview| unsafe {
                        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings3;
                        use windows::core::Interface;
                        if let Ok(core) = webview.controller().CoreWebView2() {
                            openwith::watch_drop(handle, &core);
                            if let Ok(settings) = core.Settings() {
                                let _ = settings.SetAreDefaultContextMenusEnabled(false);
                                if let Ok(s3) = settings.cast::<ICoreWebView2Settings3>() {
                                    let _ = s3.SetAreBrowserAcceleratorKeysEnabled(false);
                                }
                            }
                        }
                    });
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            path_exists,
            scan_folder,
            scan_folders,
            cancel_scan,
            authorize_folder,
            revoke_folder,
            authorize_files,
            revoke_file,
            scan_files,
            save_library,
            load_library,
            save_prefs,
            save_session,
            load_session,
            load_prefs,
            take_recovery_notes,
            backup_prefs_migration,
            get_cover,
            get_lyrics,
            get_lyrics_ex,
            save_user_lyrics,
            delete_user_lyrics,
            rename_user_lyrics,
            read_lrc_file,
            lyrics_search,
            set_online_lyrics,
            set_lyrics_offset,
            lyrics_auto_offset,
            play,
            queue_next,
            gapless_test_report,
            set_spectrum,
            pause,
            resume,
            seek,
            set_volume,
            set_eq,
            set_balance,
            status,
            list_outputs,
            set_output,
            set_fade,
            set_exclusive,
            set_eq_bypass,
            set_replaygain,
            set_crossfeed,
            foreground_fullscreen,
            window_fade,
            parse_eq_file,
            deck_image,
            deck_image_drop,
            openwith::take_open_files,
            openwith::open_default_apps,
            share::read_m3u,
            share::save_m3u,
            share::read_look,
            share::save_look,
            share::deck_shot,
            share::deck_cover,
            share::share_image,
            share::share_open,
            set_eq_profile,
            confirm_exit
        ])
        .run(context)
        .expect("error while running tauri application");
}

#[cfg(test)]
mod test_util {
    use std::path::{Path, PathBuf};
    use std::sync::atomic::{AtomicU32, Ordering};

    static COUNTER: AtomicU32 = AtomicU32::new(0);

    pub struct TempDir(PathBuf);
    impl TempDir {
        pub fn new(tag: &str) -> Self {
            let n = COUNTER.fetch_add(1, Ordering::SeqCst);
            let dir = std::env::temp_dir().join(format!(
                "simplehifi-{}-test-{}-{}",
                tag,
                std::process::id(),
                n
            ));
            std::fs::create_dir_all(&dir).expect("create temp dir");
            TempDir(dir)
        }
        pub fn path(&self) -> &Path {
            &self.0
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    pub fn touch(p: &Path) {
        if let Some(parent) = p.parent() {
            std::fs::create_dir_all(parent).unwrap();
        }
        std::fs::write(p, b"x").unwrap();
    }
}

#[cfg(test)]
mod path_authorization_tests {
    use super::*;
    use crate::test_util::*;

    #[test]
    fn subdirectory_of_authorized_root_is_allowed() {
        let root = TempDir::new("root");
        let file = root.path().join("sub").join("track.flac");
        touch(&file);
        let canon_root = std::fs::canonicalize(root.path()).unwrap();
        let canon_file = std::fs::canonicalize(&file).unwrap();
        assert!(path_authorized(&canon_file, &[canon_root]));
    }

    #[test]
    fn the_root_itself_is_allowed() {
        let root = TempDir::new("root2");
        let canon_root = std::fs::canonicalize(root.path()).unwrap();
        assert!(path_authorized(&canon_root, std::slice::from_ref(&canon_root)));
    }

    #[test]
    fn sibling_with_overlapping_name_prefix_is_rejected() {
        let base = TempDir::new("prefixbase");
        let music = base.path().join("Music");
        let music2 = base.path().join("Music2");
        std::fs::create_dir_all(&music).unwrap();
        let victim = music2.join("secret.flac");
        touch(&victim);
        let canon_root = std::fs::canonicalize(&music).unwrap();
        let canon_target = std::fs::canonicalize(&victim).unwrap();
        assert!(!path_authorized(&canon_target, &[canon_root]));
    }

    #[test]
    fn dotdot_traversal_out_of_root_is_rejected() {
        let base = TempDir::new("traversalbase");
        let authorized = base.path().join("authorized");
        let outside = base.path().join("outside");
        std::fs::create_dir_all(&authorized).unwrap();
        let victim = outside.join("secret.flac");
        touch(&victim);
        let canon_root = std::fs::canonicalize(&authorized).unwrap();
        let traversal_path = authorized.join("..").join("outside").join("secret.flac");
        let canon_target = std::fs::canonicalize(&traversal_path).unwrap();
        assert!(!path_authorized(&canon_target, &[canon_root]));
    }

    #[test]
    fn trailing_slash_on_root_does_not_matter() {
        let root = TempDir::new("trailslash");
        let file = root.path().join("track.flac");
        touch(&file);
        let mut root_str = root.path().to_string_lossy().to_string();
        root_str.push('\\');
        let canon_root = std::fs::canonicalize(&root_str).unwrap();
        let canon_target = std::fs::canonicalize(&file).unwrap();
        assert!(path_authorized(&canon_target, &[canon_root]));
    }

    #[test]
    fn case_insensitive_match_on_windows() {
        let root = TempDir::new("CaseRoot");
        let file = root.path().join("Track.flac");
        touch(&file);
        let canon_root = std::fs::canonicalize(root.path()).unwrap();
        let lower_variant = Path::new(&root.path().to_string_lossy().to_ascii_lowercase())
            .join("track.flac");
        let canon_target = std::fs::canonicalize(&lower_variant).unwrap();
        assert!(path_authorized(&canon_target, &[canon_root]));
    }

    #[test]
    fn nonexistent_path_is_denied_not_panicking() {
        let root = TempDir::new("missingroot");
        let canon_root = std::fs::canonicalize(root.path()).unwrap();
        let ghost = AuthorizedRoots(Mutex::new(vec![canon_root]));
        assert!(!ghost.is_authorized(&root.path().join("does-not-exist.flac")));
    }

    #[test]
    fn unrelated_root_never_authorizes() {
        let root_a = TempDir::new("a");
        let root_b = TempDir::new("b");
        let file_b = root_b.path().join("track.flac");
        touch(&file_b);
        let canon_a = std::fs::canonicalize(root_a.path()).unwrap();
        let canon_target = std::fs::canonicalize(&file_b).unwrap();
        assert!(!path_authorized(&canon_target, &[canon_a]));
    }

    #[test]
    fn junction_resolves_to_real_target_and_is_not_authorized_via_link() {
        let root_a = TempDir::new("junc-a");
        let root_b = TempDir::new("junc-b");
        let secret = root_b.path().join("secret.flac");
        touch(&secret);
        let link = root_a.path().join("escape-hatch");
        let status = std::process::Command::new("cmd")
            .args([
                "/C",
                "mklink",
                "/J",
                &link.to_string_lossy(),
                &root_b.path().to_string_lossy(),
            ])
            .status();
        let created = matches!(status, Ok(s) if s.success()) && link.exists();
        if !created {
            eprintln!("skipping junction test: mklink /J not available in this environment");
            return;
        }
        let canon_a = std::fs::canonicalize(root_a.path()).unwrap();
        let via_link = std::fs::canonicalize(link.join("secret.flac")).unwrap();
        assert!(!path_authorized(&via_link, &[canon_a]));
        let _ = std::fs::remove_dir(&link);
    }

    #[test]
    fn revoke_then_deny() {
        let root = TempDir::new("revoke");
        let file = root.path().join("track.flac");
        touch(&file);
        let canon_root = std::fs::canonicalize(root.path()).unwrap();
        let state = AuthorizedRoots(Mutex::new(vec![canon_root]));
        assert!(state.is_authorized(&file));
        {
            let mut list = state.0.lock().unwrap();
            let canon = std::fs::canonicalize(root.path()).unwrap();
            list.retain(|r| *r != canon);
        }
        assert!(!state.is_authorized(&file));
    }

    #[test]
    fn normalize_loose_ignores_trailing_slash_prefix_and_case() {
        assert_eq!(
            normalize_loose(r"C:\Music\Sub\"),
            normalize_loose(r"\\?\C:\MUSIC\SUB")
        );
        assert_ne!(normalize_loose(r"C:\Music"), normalize_loose(r"C:\Music2"));
    }
}

#[cfg(test)]
mod single_file_authorization_tests {
    use super::*;
    use crate::test_util::*;

    fn canon(p: &Path) -> PathBuf {
        std::fs::canonicalize(p).unwrap()
    }

    #[test]
    fn file_authorization_covers_only_that_file() {
        let dir = TempDir::new("exact");
        let a = dir.path().join("a.flac");
        let b = dir.path().join("b.flac");
        touch(&a);
        touch(&b);
        let files = vec![canon(&a)];
        assert_eq!(classify_access(&canon(&a), &[], &files), Access::FileOnly);
        assert_eq!(classify_access(&canon(&b), &[], &files), Access::Denied);
        assert_eq!(classify_access(&canon(dir.path()), &[], &files), Access::Denied);
    }

    #[test]
    fn file_authorization_does_not_cover_a_lookalike_sibling() {
        let dir = TempDir::new("lookalike");
        let a = dir.path().join("song.flac");
        let b = dir.path().join("song.flac.bak");
        touch(&a);
        touch(&b);
        assert_eq!(classify_access(&canon(&b), &[], &[canon(&a)]), Access::Denied);
    }

    #[test]
    fn folder_authorization_wins_over_file_authorization() {
        let dir = TempDir::new("both");
        let a = dir.path().join("a.flac");
        touch(&a);
        let roots = vec![canon(dir.path())];
        let files = vec![canon(&a)];
        assert_eq!(classify_access(&canon(&a), &roots, &files), Access::Folder);
    }

    #[test]
    fn dotdot_path_resolves_before_file_comparison() {
        let dir = TempDir::new("dotdot");
        let sub = dir.path().join("sub");
        std::fs::create_dir_all(&sub).unwrap();
        let a = dir.path().join("a.flac");
        let b = sub.join("b.flac");
        touch(&a);
        touch(&b);
        let files = vec![canon(&a)];
        let sneaky = sub.join("..").join("a.flac");
        assert_eq!(classify_access(&canon(&sneaky), &[], &files), Access::FileOnly);
        assert_eq!(classify_access(&canon(&b), &[], &files), Access::Denied);
    }

    #[test]
    fn restore_files_drops_missing_directories_unsupported_and_duplicates() {
        let dir = TempDir::new("restore");
        let keep = dir.path().join("keep.flac");
        let txt = dir.path().join("notes.txt");
        let sub = dir.path().join("folder.flac");
        touch(&keep);
        touch(&txt);
        std::fs::create_dir_all(&sub).unwrap();
        let raw: Vec<String> = vec![
            keep.to_string_lossy().to_string(),
            keep.to_string_lossy().to_string().to_uppercase(),
            dir.path().join("gone.flac").to_string_lossy().to_string(),
            txt.to_string_lossy().to_string(),
            sub.to_string_lossy().to_string(),
        ];
        let out = restore_files(&raw);
        assert_eq!(out, vec![canon(&keep)]);
    }

    #[test]
    fn file_only_access_never_reads_the_folder_image() {
        let dir = TempDir::new("cover");
        let song = dir.path().join("song.flac");
        touch(&song);
        std::fs::write(dir.path().join("cover.jpg"), b"\xff\xd8\xff\xd9").unwrap();
        let s = song.to_string_lossy().to_string();
        assert!(scan::cover(&s).is_some());
        assert!(scan::embedded_cover(&s).is_none());
    }

    #[test]
    fn read_one_rejects_unsupported_extension() {
        let dir = TempDir::new("ext");
        let txt = dir.path().join("a.txt");
        touch(&txt);
        assert!(scan::read_one(&txt).is_none());
        assert!(!scan::is_supported(&txt));
        assert!(scan::is_supported(&dir.path().join("x.FLAC")));
    }
}

#[cfg(test)]
mod deck_slot_tests {
    use super::*;

    #[test]
    fn only_fixed_and_note_slots_become_file_names() {
        assert_eq!(deck_image_name("bg").as_deref(), Some("deck-bg.img"));
        assert_eq!(deck_image_name("label").as_deref(), Some("deck-label.img"));
        assert_eq!(deck_image_name("note-b1x9").as_deref(), Some("deck-note-b1x9.img"));
        assert_eq!(deck_image_name("bg-1798300000000").as_deref(), Some("deck-bg-1798300000000.img"));
        assert!(look_slot("label-1798300000000"));
        for bad in ["bg", "label", "bg-", "bg-1a", "bg-../x", "note-1", "bg-12345678901234567"] {
            assert!(!look_slot(bad), "{bad}");
        }
        assert!(note_slot(&format!("note-{}", "a".repeat(32))));
        let long = format!("note-{}", "a".repeat(33));
        for bad in ["", "note-", "note-../x", "note-a/b", "note-a\\b", "note-A", "note-a.img", "note-a b", "note-中", "Note-a", "x", "deck-bg", long.as_str()] {
            assert_eq!(deck_image_name(bad), None, "{bad}");
        }
        assert!(!note_slot("bg") && !note_slot("label"));
    }
}

#[cfg(test)]
mod library_guard_tests {
    use super::*;
    use serde_json::json;

    fn tmp(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("simplehifi-libguard-{}-{}", std::process::id(), tag));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("create temp dir");
        dir.join("library.json")
    }

    fn read(p: &Path) -> serde_json::Value {
        serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
    }

    #[test]
    fn empty_tracks_with_folders_does_not_overwrite_existing_tracks() {
        let p = tmp("block");
        let good = json!({"folders":["D:/m"],"files":[],"tracks":[{"path":"D:/m/a.flac"}]});
        assert!(save_library_to(&p, &good));
        let bad = json!({"folders":["D:/m"],"files":[],"tracks":[]});
        assert!(!save_library_to(&p, &bad));
        assert_eq!(read(&p), good);
        assert!(p.parent().unwrap().join("library-guard.log").exists());
        let files_only = json!({"folders":[],"files":["D:/x.flac"],"tracks":[]});
        assert!(!save_library_to(&p, &files_only));
        assert_eq!(read(&p), good);
    }

    #[test]
    fn removing_a_folder_with_empty_tracks_is_allowed() {
        let p = tmp("subset");
        assert!(save_library_to(&p, &json!({"folders":["D:/a","E:/usb"],"files":["D:/x.flac"],"tracks":[{"path":"D:/a/a.flac"}]})));
        let removed = json!({"folders":["D:/a"],"files":["D:/x.flac"],"tracks":[]});
        assert!(save_library_to(&p, &removed));
        assert_eq!(read(&p), removed);
        let guard = p.parent().unwrap().join("library-guard.log");
        assert!(!guard.exists());
        assert!(save_library_to(&p, &json!({"folders":["D:/a"],"files":["D:/x.flac"],"tracks":[{"path":"D:/a/a.flac"}]})));
        let added = json!({"folders":["D:/a","F:/new"],"files":["D:/x.flac"],"tracks":[]});
        assert!(!save_library_to(&p, &added));
    }

    #[test]
    fn log_is_truncated_when_large() {
        let p = tmp("log");
        let dir = p.parent().unwrap();
        for i in 0..4000 {
            append_log(dir, "t.log", &format!("line {} xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", i));
        }
        let len = std::fs::metadata(dir.join("t.log")).unwrap().len();
        assert!(len <= LOG_MAX_BYTES + 100, "len={}", len);
        let txt = std::fs::read_to_string(dir.join("t.log")).unwrap();
        assert!(txt.lines().last().unwrap().starts_with("line 3999"));
    }

    #[test]
    fn removing_all_folders_saves_empty_library() {
        let p = tmp("remove");
        assert!(save_library_to(&p, &json!({"folders":["D:/m"],"files":[],"tracks":[{"path":"D:/m/a.flac"}]})));
        let empty = json!({"folders":[],"files":[],"tracks":[]});
        assert!(save_library_to(&p, &empty));
        assert_eq!(read(&p), empty);
    }

    #[test]
    fn normal_saves_and_first_write_go_through() {
        let p = tmp("normal");
        let empty_first = json!({"folders":["D:/m"],"files":[],"tracks":[]});
        assert!(save_library_to(&p, &empty_first));
        let one = json!({"folders":["D:/m"],"files":[],"tracks":[{"path":"D:/m/a.flac"}]});
        assert!(save_library_to(&p, &one));
        assert_eq!(read(&p), one);
        std::fs::write(&p, "{broken").unwrap();
        assert!(save_library_to(&p, &empty_first));
        assert!(!p.with_file_name("library.json.tmp").exists());
    }

    #[test]
    fn good_file_refreshes_bak() {
        let p = tmp("bak");
        for n in [1, 2] {
            std::fs::write(&p, json!({ "n": n }).to_string()).unwrap();
            assert_eq!(read_json_guarded(&p), Some(json!({ "n": n })));
            assert_eq!(read(&sibling(&p, ".bak")), json!({ "n": n }));
        }
    }

    #[test]
    fn broken_file_is_restored_from_bak_and_kept_as_bad() {
        for (tag, junk) in [("restore", &b"{broken"[..]), ("restore-bin", &[0xff, 0xfe, 0x00][..])] {
            let p = tmp(tag);
            std::fs::write(sibling(&p, ".bak"), r#"{"n":1}"#).unwrap();
            std::fs::write(&p, junk).unwrap();
            assert_eq!(read_json_guarded(&p), Some(json!({"n":1})));
            assert_eq!(read(&p), json!({"n":1}));
            assert!(has_bad_copy(&p));
        }
    }

    fn age(p: &Path, secs: u64) {
        let t = std::time::SystemTime::now() - std::time::Duration::from_secs(secs);
        std::fs::File::options().write(true).open(p).unwrap().set_modified(t).unwrap();
    }

    #[test]
    fn recent_bak_keeps_last_good_file_every_ten_minutes() {
        let p = tmp("bak2");
        let bak2 = sibling(&p, ".bak2");
        let save = |n: i32| assert!(save_library_to(&p, &json!({"n":n,"tracks":[{"path":"a"}]})));
        save(1);
        assert!(!bak2.exists());
        save(2);
        assert_eq!(read(&bak2)["n"], 1);
        save(3);
        assert_eq!(read(&bak2)["n"], 1);
        age(&bak2, RECENT_BAK_SECS + 5);
        save(4);
        assert_eq!(read(&bak2)["n"], 3);
        age(&bak2, RECENT_BAK_SECS + 5);
        std::fs::write(&p, "{broken").unwrap();
        save(5);
        assert_eq!(read(&bak2)["n"], 3);
    }

    #[test]
    fn restore_uses_newest_good_backup() {
        for (tag, bak2, bak2_age, want) in [("newer", r#"{"n":2}"#, 60, 2), ("older", r#"{"n":2}"#, 9000, 1), ("bad", "{broken", 60, 1)] {
            let p = tmp(&format!("restore2-{tag}"));
            let (b1, b2) = (sibling(&p, ".bak"), sibling(&p, ".bak2"));
            std::fs::write(&b1, r#"{"n":1}"#).unwrap();
            std::fs::write(&b2, bak2).unwrap();
            age(&b1, 3600);
            age(&b2, bak2_age);
            std::fs::write(&p, "{broken").unwrap();
            assert_eq!(read_json_guarded(&p), Some(json!({"n":want})), "{tag}");
        }
    }

    #[test]
    fn broken_file_without_bak_blocks_empty_library() {
        let p = tmp("lost");
        std::fs::write(&p, "{broken").unwrap();
        assert_eq!(read_json_guarded(&p), None);
        assert!(!p.exists() && has_bad_copy(&p));
        assert!(!save_library_to(&p, &json!({"folders":["D:/m"],"files":[],"tracks":[]})));
        assert!(!save_library_to(&p, &json!({"folders":[],"files":[],"tracks":[]})));
        assert!(!p.exists());
        assert!(save_library_to(&p, &json!({"folders":["D:/m"],"files":[],"tracks":[{"path":"D:/m/a.flac"}]})));
    }

    #[test]
    fn read_error_keeps_file_and_blocks_writes() {
        let p = tmp("unreadable");
        std::fs::create_dir(&p).unwrap();
        assert_eq!(read_json_guarded(&p), None);
        assert!(p.is_dir() && !has_bad_copy(&p));
        std::fs::remove_dir(&p).unwrap();
        write_json_atomic(&p, &json!({}));
        assert!(!p.exists());
        std::fs::write(&p, "{}").unwrap();
        assert_eq!(read_json_guarded(&p), Some(json!({})));
        assert!(!RECOVERY_NOTES.lock().unwrap().iter().any(|(q, k)| q == &p && *k == "unreadable"));
        write_json_atomic(&p, &json!({"n":1}));
        assert_eq!(read(&p), json!({"n":1}));
    }

    #[test]
    fn window_size_is_clamped_or_ignored() {
        let area = (1920.0, 1040.0);
        let size = |v| session_win_size(&v, area);
        assert_eq!(size(json!({"win":{"w":900,"h":600}})), Some((900.0, 600.0)));
        assert_eq!(size(json!({"win":{"w":100,"h":9000}})), Some((720.0, 1040.0)));
        assert_eq!(size(json!({"win":{"w":"900","h":600}})), None);
        assert_eq!(size(json!({})), None);
        assert_eq!(session_win_size(&json!({"win":{"w":900,"h":600}}), (600.0, 400.0)), Some((720.0, 480.0)));
    }
}
