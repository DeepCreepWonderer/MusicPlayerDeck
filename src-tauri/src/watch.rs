use crate::{scan, scan_cache};
use notify::RecursiveMode;
use notify_debouncer_mini::{new_debouncer, DebounceEventResult, Debouncer};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const BATCH_RESCAN_THRESHOLD: usize = 200;

#[derive(Serialize, Clone)]
pub struct ScanDelta {
    pub folder: String,
    pub added: Vec<scan::Track>,
    pub removed: Vec<String>,
    pub full: bool,
}

pub struct WatchManager {
    watchers: Mutex<HashMap<PathBuf, Debouncer<notify::RecommendedWatcher>>>,
    tx: Sender<(PathBuf, DebounceEventResult)>,
}

impl WatchManager {
    pub fn new(app: AppHandle) -> Self {
        let (tx, rx) = channel::<(PathBuf, DebounceEventResult)>();
        std::thread::spawn(move || {
            for (root, result) in rx {
                let Ok(events) = result else { continue };
                let paths: HashSet<PathBuf> = events.into_iter().map(|e| e.path).collect();
                process_batch(&app, &root, paths);
            }
        });
        WatchManager {
            watchers: Mutex::new(HashMap::new()),
            tx,
        }
    }

    pub fn watch(&self, root: PathBuf) {
        let mut map = self.watchers.lock().unwrap();
        if map.contains_key(&root) {
            return;
        }
        let tx = self.tx.clone();
        let root_for_cb = root.clone();
        let debouncer = new_debouncer(Duration::from_millis(400), move |res: DebounceEventResult| {
            let _ = tx.send((root_for_cb.clone(), res));
        });
        let mut debouncer = match debouncer {
            Ok(d) => d,
            Err(_) => return,
        };
        if debouncer.watcher().watch(&root, RecursiveMode::Recursive).is_ok() {
            map.insert(root, debouncer);
        }
    }

    pub fn unwatch(&self, root: &Path) {
        let mut map = self.watchers.lock().unwrap();
        map.remove(root);
    }
}

fn display_path(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{}", rest)
    } else if let Some(rest) = s.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        s
    }
}

fn diff_batch(root: &Path, paths: HashSet<PathBuf>) -> Option<ScanDelta> {
    if paths.is_empty() {
        return None;
    }
    let folder = display_path(root);
    for p in &paths {
        scan_cache::forget(Path::new(&display_path(p)));
    }
    let rescan = (paths.len() > BATCH_RESCAN_THRESHOLD)
        .then(|| scan::scan_until(&folder, &std::sync::atomic::AtomicBool::new(false), &|| {}));
    if let Some((added, _)) = rescan.filter(|(_, bad)| bad.is_empty()) {
        return Some(ScanDelta {
            folder: folder.clone(),
            added,
            removed: vec![folder],
            full: true,
        });
    }
    let mut added = Vec::new();
    let mut removed = Vec::new();
    for p in paths {
        match std::fs::metadata(&p) {
            Ok(meta) if meta.is_dir() => {
                added.extend(scan::scan(&display_path(&p)));
            }
            Ok(meta) if meta.is_file() => {
                if let Some(t) = scan::read_one(Path::new(&display_path(&p))) {
                    added.push(t);
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                removed.push(display_path(&p));
            }
            _ => {}
        }
    }
    if std::fs::read_dir(root).is_err() {
        return None;
    }
    for p in &removed {
        scan_cache::remove(Path::new(p));
    }
    if added.is_empty() && removed.is_empty() {
        return None;
    }
    Some(ScanDelta {
        folder,
        added,
        removed,
        full: false,
    })
}

fn process_batch(app: &AppHandle, root: &Path, paths: HashSet<PathBuf>) {
    if let Some(delta) = diff_batch(root, paths) {
        let _ = app.emit("scan_delta", delta);
    }
    scan_cache::flush();
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::*;

    #[test]
    fn empty_batch_yields_nothing() {
        let root = TempDir::new("empty");
        assert!(diff_batch(root.path(), HashSet::new()).is_none());
    }

    #[test]
    fn single_new_file_is_added() {
        let root = TempDir::new("addone");
        let f = root.path().join("track.flac");
        std::fs::write(&f, b"x").unwrap();
        let mut set = HashSet::new();
        set.insert(f.clone());
        let delta = diff_batch(root.path(), set).expect("some delta");
        assert!(!delta.full);
        assert_eq!(delta.removed.len(), 0);
        assert_eq!(delta.added.len(), 1);
    }

    #[test]
    fn missing_path_is_reported_as_removed_not_panicking() {
        let root = TempDir::new("removeone");
        let ghost = root.path().join("gone.flac");
        let mut set = HashSet::new();
        set.insert(ghost.clone());
        let delta = diff_batch(root.path(), set).expect("some delta");
        assert!(!delta.full);
        assert_eq!(delta.added.len(), 0);
        assert_eq!(delta.removed, vec![ghost.to_string_lossy().to_string()]);
    }

    #[test]
    fn offline_root_removes_nothing() {
        let root = TempDir::new("offline");
        let gone_root = root.path().join("usb");
        let set = HashSet::from([gone_root.join("a.flac")]);
        assert!(diff_batch(&gone_root, set).is_none());
    }

    #[test]
    fn unsupported_extension_is_silently_ignored() {
        let root = TempDir::new("unsupported");
        let f = root.path().join("readme.txt");
        std::fs::write(&f, b"not audio").unwrap();
        let mut set = HashSet::new();
        set.insert(f);
        assert!(diff_batch(root.path(), set).is_none());
    }

    #[test]
    fn over_threshold_falls_back_to_full_root_rescan() {
        let root = TempDir::new("threshold");
        std::fs::write(root.path().join("a.flac"), b"x").unwrap();
        std::fs::write(root.path().join("b.flac"), b"x").unwrap();
        let mut set = HashSet::new();
        for i in 0..(BATCH_RESCAN_THRESHOLD + 1) {
            set.insert(root.path().join(format!("phantom_{}.flac", i)));
        }
        let delta = diff_batch(root.path(), set).expect("some delta");
        assert!(delta.full);
        assert_eq!(delta.removed, vec![display_path(root.path())]);
        assert_eq!(delta.added.len(), 2);
    }

    #[test]
    fn at_or_under_threshold_does_not_trigger_full_rescan() {
        let root = TempDir::new("underthreshold");
        let mut set = HashSet::new();
        for i in 0..BATCH_RESCAN_THRESHOLD {
            let f = root.path().join(format!("f_{}.flac", i));
            std::fs::write(&f, b"x").unwrap();
            set.insert(f);
        }
        let delta = diff_batch(root.path(), set).expect("some delta");
        assert!(!delta.full);
        assert_eq!(delta.added.len(), BATCH_RESCAN_THRESHOLD);
    }

    #[test]
    fn new_subdirectory_is_scanned_as_a_subtree() {
        let root = TempDir::new("subdir");
        let sub = root.path().join("Album");
        std::fs::create_dir_all(&sub).unwrap();
        std::fs::write(sub.join("t1.flac"), b"x").unwrap();
        std::fs::write(sub.join("t2.flac"), b"x").unwrap();
        let mut set = HashSet::new();
        set.insert(sub);
        let delta = diff_batch(root.path(), set).expect("some delta");
        assert!(!delta.full);
        assert_eq!(delta.added.len(), 2);
    }

    #[test]
    fn changed_file_is_reread_even_with_same_stamp() {
        let root = TempDir::new("watchforce");
        let f = root.path().join("a.wav");
        let good = crate::scan_cache::tests::wav(8000, 800);
        std::fs::write(&f, &good).unwrap();
        let mtime = std::fs::metadata(&f).unwrap().modified().unwrap();
        assert_eq!(scan::read_one(&f).unwrap().sample_rate, 8000);
        std::fs::write(&f, vec![0u8; good.len()]).unwrap();
        std::fs::File::options().write(true).open(&f).unwrap().set_modified(mtime).unwrap();
        assert_eq!(scan::read_one(&f).unwrap().sample_rate, 8000);
        let delta = diff_batch(root.path(), HashSet::from([f.clone()])).expect("some delta");
        assert_eq!(delta.added[0].sample_rate, 0);
    }

    #[test]
    fn display_path_strips_extended_length_prefix() {
        assert_eq!(display_path(Path::new(r"\\?\C:\Music\a.flac")), r"C:\Music\a.flac");
        assert_eq!(display_path(Path::new(r"C:\Music\a.flac")), r"C:\Music\a.flac");
    }
}
