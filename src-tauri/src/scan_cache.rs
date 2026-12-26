use crate::scan::Track;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs::Metadata;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::UNIX_EPOCH;

const VERSION: u32 = 1;

#[derive(Serialize, Deserialize)]
struct Entry {
    mtime: u64,
    size: u64,
    track: Track,
}

type Map = HashMap<String, Entry>;

#[derive(Deserialize)]
struct FileData {
    version: u32,
    entries: Map,
}

pub type Stamp = (u64, u64);

static FILE: OnceLock<PathBuf> = OnceLock::new();
static DIRTY: AtomicBool = AtomicBool::new(false);

pub fn init(file: PathBuf) {
    let _ = FILE.set(file);
}

fn map() -> MutexGuard<'static, Map> {
    static MAP: OnceLock<Mutex<Map>> = OnceLock::new();
    MAP.get_or_init(|| Mutex::new(FILE.get().map_or_else(Map::new, |f| load(f))))
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

fn load(file: &Path) -> Map {
    std::fs::read(file)
        .ok()
        .and_then(|b| serde_json::from_slice::<FileData>(&b).ok())
        .filter(|d| d.version == VERSION)
        .map(|d| d.entries)
        .unwrap_or_default()
}

fn save(file: &Path) {
    let data = serde_json::json!({ "version": VERSION, "entries": &*map() });
    crate::write_json_atomic(file, &data);
}

pub fn flush() {
    static SAVING: Mutex<()> = Mutex::new(());
    let Some(file) = FILE.get() else { return };
    let _guard = SAVING.lock().unwrap_or_else(|e| e.into_inner());
    if DIRTY.swap(false, Ordering::SeqCst) {
        save(file);
    }
}

fn key(p: &Path) -> String {
    p.to_string_lossy().replace('/', "\\").to_lowercase()
}

fn under(k: &str, root: &str) -> bool {
    k.strip_prefix(root.trim_end_matches('\\'))
        .is_some_and(|rest| rest.is_empty() || rest.starts_with('\\'))
}

pub fn stamp(meta: &Metadata) -> Option<Stamp> {
    let t = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some((t.as_nanos() as u64, meta.len()))
}

pub fn get(p: &Path, stamp: Stamp) -> Option<Track> {
    map()
        .get(&key(p))
        .filter(|e| (e.mtime, e.size) == stamp && e.track.path == p.to_string_lossy())
        .map(|e| e.track.clone())
}

pub fn put(p: &Path, fresh: Option<(Stamp, &Track)>) {
    let changed = match fresh {
        Some(((mtime, size), track)) => {
            map().insert(key(p), Entry { mtime, size, track: track.clone() });
            true
        }
        None => map().remove(&key(p)).is_some(),
    };
    if changed {
        DIRTY.store(true, Ordering::SeqCst);
    }
}

pub fn forget(p: &Path) {
    if let Some(e) = map().get_mut(&key(p)) {
        e.size = u64::MAX;
    }
}

pub fn forget_tree(dir: &Path) {
    let root = key(dir);
    for (k, e) in map().iter_mut() {
        if under(k, &root) {
            e.size = u64::MAX;
        }
    }
}

pub fn remove(p: &Path) {
    let root = key(p);
    let mut map = map();
    let before = map.len();
    if map.remove(&root).is_none() {
        map.retain(|k, _| !under(k, &root));
    }
    if map.len() != before {
        DIRTY.store(true, Ordering::SeqCst);
    }
}

pub fn prune(dir: &str, seen: &[Track], unreadable: &[String]) {
    let root = key(Path::new(dir));
    let seen: HashSet<String> = seen.iter().map(|t| key(Path::new(&t.path))).collect();
    let unreadable: Vec<String> = unreadable.iter().map(|p| key(Path::new(p))).collect();
    let mut map = map();
    let before = map.len();
    map.retain(|k, _| !under(k, &root) || seen.contains(k) || unreadable.iter().any(|u| under(k, u)));
    if map.len() != before {
        DIRTY.store(true, Ordering::SeqCst);
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::scan::{read_one, scan_until};
    use crate::test_util::TempDir;
    use std::time::{Duration, SystemTime};

    pub(crate) fn wav(rate: u32, samples: usize) -> Vec<u8> {
        let mut v = b"RIFF".to_vec();
        v.extend((36 + samples as u32).to_le_bytes());
        v.extend(b"WAVEfmt ");
        v.extend(16u32.to_le_bytes());
        v.extend([1, 0, 1, 0]);
        v.extend(rate.to_le_bytes());
        v.extend(rate.to_le_bytes());
        v.extend([1, 0, 8, 0]);
        v.extend(b"data");
        v.extend((samples as u32).to_le_bytes());
        v.resize(v.len() + samples, 128);
        v
    }

    fn write_at(p: &Path, data: &[u8], mtime: SystemTime) {
        std::fs::write(p, data).unwrap();
        std::fs::File::options().write(true).open(p).unwrap().set_modified(mtime).unwrap();
    }

    fn cached(p: &Path) -> bool {
        map().contains_key(&key(p))
    }

    fn rate(p: &Path) -> u32 {
        read_one(p).unwrap().sample_rate
    }

    fn scan_all(dir: &Path) -> usize {
        scan_until(&dir.to_string_lossy(), &AtomicBool::new(false), &|| {}).0.len()
    }

    #[test]
    fn hit_skips_reading_until_stamp_changes_or_forgotten() {
        let root = TempDir::new("cachehit");
        let f = root.path().join("a.wav");
        let t0 = UNIX_EPOCH + Duration::from_secs(1_700_000_000);
        let good = wav(8000, 800);
        let junk = vec![0u8; good.len()];
        write_at(&f, &good, t0);
        assert_eq!(rate(&f), 8000);
        write_at(&f, &junk, t0);
        assert_eq!(rate(&f), 8000);
        assert_eq!(scan_until(&root.path().to_string_lossy(), &AtomicBool::new(false), &|| {}).0[0].sample_rate, 8000);
        write_at(&f, &junk, t0 + Duration::from_secs(1));
        assert_eq!(rate(&f), 0);
        assert!(!cached(&f));
        write_at(&f, &good, t0);
        assert_eq!(rate(&f), 8000);
        write_at(&f, &wav(11025, 900), t0);
        assert_eq!(rate(&f), 11025);
        for forget_one in [true, false] {
            write_at(&f, &wav(22050, 900), t0);
            assert_eq!(rate(&f), 11025);
            if forget_one { forget(&f) } else { forget_tree(root.path()) }
            assert!(cached(&f));
            assert_eq!(rate(&f), 22050);
            write_at(&f, &wav(11025, 900), t0);
            forget(&f);
            assert_eq!(rate(&f), 11025);
        }
    }

    #[test]
    fn case_only_rename_is_reread() {
        let root = TempDir::new("cachecase");
        std::fs::write(root.path().join("a.wav"), wav(8000, 800)).unwrap();
        let title = || scan_until(&root.path().to_string_lossy(), &AtomicBool::new(false), &|| {}).0[0].title.clone();
        assert_eq!(title(), "a");
        std::fs::rename(root.path().join("a.wav"), root.path().join("A.wav")).unwrap();
        assert_eq!(title(), "A");
    }

    #[test]
    fn failed_read_is_not_cached() {
        let root = TempDir::new("cachefail");
        let f = root.path().join("a.wav");
        let t0 = UNIX_EPOCH + Duration::from_secs(1_700_000_000);
        let good = wav(8000, 800);
        write_at(&f, &vec![0u8; good.len()], t0);
        assert_eq!(rate(&f), 0);
        assert!(!cached(&f));
        write_at(&f, &good, t0);
        assert_eq!(rate(&f), 8000);
    }

    #[test]
    fn version_mismatch_and_corrupt_file_are_empty() {
        let root = TempDir::new("cachefile");
        let f = root.path().join("a.wav");
        std::fs::write(&f, wav(8000, 800)).unwrap();
        read_one(&f).unwrap();
        let file = root.path().join("cache.json");
        save(&file);
        assert_eq!(load(&file)[&key(&f)].track.sample_rate, 8000);
        let mut v: serde_json::Value = serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();
        v["version"] = (VERSION + 1).into();
        std::fs::write(&file, v.to_string()).unwrap();
        assert!(load(&file).is_empty());
        std::fs::write(&file, b"{\"version\":1,\"entr").unwrap();
        assert!(load(&file).is_empty());
        assert!(load(&root.path().join("none.json")).is_empty());
    }

    #[test]
    fn prune_only_after_complete_scan_of_online_folder() {
        let root = TempDir::new("cacheprune");
        let lib = root.path().join("Music");
        let other = root.path().join("Music2");
        std::fs::create_dir_all(lib.join("sub")).unwrap();
        std::fs::create_dir_all(&other).unwrap();
        let (a, b, c) = (lib.join("a.wav"), lib.join("sub").join("b.wav"), other.join("c.wav"));
        for f in [&a, &b, &c] {
            std::fs::write(f, wav(8000, 800)).unwrap();
        }
        assert_eq!((scan_all(&lib), scan_all(&other)), (2, 1));
        std::fs::remove_file(&a).unwrap();
        std::fs::remove_file(&c).unwrap();
        scan_until(&lib.to_string_lossy(), &AtomicBool::new(true), &|| {});
        assert!(cached(&a));
        assert_eq!(scan_all(&lib), 1);
        assert!(!cached(&a) && cached(&b) && cached(&c));
        std::fs::rename(&lib, root.path().join("unplugged")).unwrap();
        assert_eq!(scan_all(&lib), 0);
        assert!(cached(&b));
        remove(&lib.join("sub"));
        assert!(!cached(&b) && cached(&c));
    }

    #[test]
    #[ignore]
    fn bench_scan() {
        let dir = std::env::var("MPDECK_BENCH_DIR").expect("MPDECK_BENCH_DIR");
        let run = |tag: &str| {
            let t = std::time::Instant::now();
            let n = scan_until(&dir, &AtomicBool::new(false), &|| {}).0.len();
            println!("{tag}: {n} tracks, {:?}", t.elapsed());
        };
        run("first");
        run("second");
        let file = Path::new(&dir).with_extension("cache.json");
        let t = std::time::Instant::now();
        save(&file);
        println!("save: {:?}, {} bytes", t.elapsed(), std::fs::metadata(&file).unwrap().len());
        let t = std::time::Instant::now();
        let n = load(&file).len();
        println!("load: {n} entries, {:?}", t.elapsed());
    }
}
