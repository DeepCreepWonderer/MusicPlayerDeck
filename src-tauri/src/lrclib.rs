use crate::lyrics::{normalize_lrc, Parsed};
use serde::{Deserialize, Serialize};
use std::io::Read;
use std::time::Duration;

const HOST_PREFIX: &str = "https://lrclib.net/api/";
const PATH_SEARCH: &str = "/api/search";
const PATH_GET: &str = "/api/get";
const MAX_RESPONSE_BYTES: u64 = 3 * 1024 * 1024;
const MAX_ITEM_LYRIC_BYTES: usize = 128 * 1024;
const MAX_ITEMS_SCANNED: usize = 40;
const MAX_CANDIDATES: usize = 10;
const MAX_DURATION_DIFF_S: f64 = 30.0;
const USER_AGENT: &str = concat!("MPDeck/", env!("CARGO_PKG_VERSION"), " (desktop music player)");

#[derive(Debug, PartialEq)]
pub enum NetErr {
    Forbidden,
    Offline,
    Timeout,
    NotFound,
    TooLarge,
    Status(u16),
    BadBody,
}

impl NetErr {
    pub fn code(&self) -> &'static str {
        match self {
            NetErr::Offline => "offline",
            NetErr::Timeout => "timeout",
            _ => "error",
        }
    }
}

pub fn allowed_url(url: &str) -> bool {
    let Some(rest) = url.strip_prefix(HOST_PREFIX) else {
        return false;
    };
    if url.chars().any(|c| c.is_control() || c.is_whitespace() || c == '\\' || c == '@' || c == '#') {
        return false;
    }
    let path_end = rest.find('?').unwrap_or(rest.len());
    let path = format!("/api/{}", &rest[..path_end]);
    path == PATH_SEARCH || path == PATH_GET
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(5))
        .timeout(Duration::from_secs(12))
        .redirects(0)
        .user_agent(USER_AGENT)
        .build()
}

fn classify(e: ureq::Error) -> NetErr {
    match e {
        ureq::Error::Status(404, _) => NetErr::NotFound,
        ureq::Error::Status(c, _) => NetErr::Status(c),
        ureq::Error::Transport(t) => {
            let timed_out = std::error::Error::source(&t)
                .and_then(|s| s.downcast_ref::<std::io::Error>())
                .is_some_and(|io| {
                    matches!(io.kind(), std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock)
                });
            if timed_out {
                NetErr::Timeout
            } else {
                NetErr::Offline
            }
        }
    }
}

fn fetch(url: &str, params: &[(&str, &str)]) -> Result<Vec<u8>, NetErr> {
    if !allowed_url(url) {
        return Err(NetErr::Forbidden);
    }
    let mut req = agent().get(url);
    for (k, v) in params {
        req = req.query(k, v);
    }
    let resp = req.call().map_err(classify)?;
    if resp.status() != 200 {
        return Err(NetErr::Status(resp.status()));
    }
    if resp
        .header("Content-Length")
        .and_then(|v| v.parse::<u64>().ok())
        .is_some_and(|n| n > MAX_RESPONSE_BYTES)
    {
        return Err(NetErr::TooLarge);
    }
    let mut buf = Vec::new();
    resp.into_reader()
        .take(MAX_RESPONSE_BYTES + 1)
        .read_to_end(&mut buf)
        .map_err(|e| {
            if matches!(e.kind(), std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock) {
                NetErr::Timeout
            } else {
                NetErr::Offline
            }
        })?;
    if buf.len() as u64 > MAX_RESPONSE_BYTES {
        return Err(NetErr::TooLarge);
    }
    Ok(buf)
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RawItem {
    id: u64,
    #[serde(default)]
    track_name: Option<String>,
    #[serde(default)]
    artist_name: Option<String>,
    #[serde(default)]
    album_name: Option<String>,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    instrumental: Option<bool>,
    #[serde(default)]
    plain_lyrics: Option<String>,
    #[serde(default)]
    synced_lyrics: Option<String>,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Candidate {
    pub id: u64,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_s: f64,
    pub diff_s: Option<f64>,
    pub synced: bool,
    pub lines: usize,
    pub lrc: String,
}

pub fn parse_items(body: &[u8]) -> Result<Vec<RawItem>, NetErr> {
    serde_json::from_slice::<Vec<RawItem>>(body).map_err(|_| NetErr::BadBody)
}

pub fn parse_item(body: &[u8]) -> Result<RawItem, NetErr> {
    serde_json::from_slice::<RawItem>(body).map_err(|_| NetErr::BadBody)
}

fn pick_lyrics(it: &RawItem) -> Option<Parsed> {
    let ok = |s: &Option<String>| -> Option<Parsed> {
        let s = s.as_deref()?;
        if s.trim().is_empty() || s.len() > MAX_ITEM_LYRIC_BYTES {
            return None;
        }
        normalize_lrc(s).ok()
    };
    if let Some(p) = ok(&it.synced_lyrics) {
        if p.synced {
            return Some(p);
        }
    }
    ok(&it.plain_lyrics)
}

pub fn to_candidate(it: &RawItem, want_duration_s: f64) -> Option<Candidate> {
    if it.instrumental == Some(true) {
        return None;
    }
    let p = pick_lyrics(it)?;
    let dur = it.duration.filter(|d| d.is_finite() && *d >= 0.0).unwrap_or(0.0);
    let diff = if want_duration_s > 0.0 && dur > 0.0 {
        Some((dur - want_duration_s).abs())
    } else {
        None
    };
    if diff.is_some_and(|d| d > MAX_DURATION_DIFF_S) {
        return None;
    }
    Some(Candidate {
        id: it.id,
        title: it.track_name.clone().unwrap_or_default(),
        artist: it.artist_name.clone().unwrap_or_default(),
        album: it.album_name.clone().unwrap_or_default(),
        duration_s: dur,
        diff_s: diff,
        synced: p.synced,
        lines: p.lines,
        lrc: p.text,
    })
}

pub fn rank(mut list: Vec<Candidate>, album: &str) -> Vec<Candidate> {
    let al = album.trim().to_lowercase();
    list.sort_by(|a, b| {
        let key = |c: &Candidate| {
            (
                !c.synced,
                (c.diff_s.unwrap_or(15.0) * 1000.0) as i64,
                al.is_empty() || c.album.trim().to_lowercase() != al,
                c.id,
            )
        };
        key(a).cmp(&key(b))
    });
    let mut seen = std::collections::HashSet::new();
    list.retain(|c| seen.insert(c.id));
    list.truncate(MAX_CANDIDATES);
    list
}

#[derive(Serialize)]
pub struct SearchOut {
    pub status: &'static str,
    pub items: Vec<Candidate>,
}

pub fn search_gated(enabled: bool, title: &str, artist: &str, album: &str, duration_ms: u64) -> SearchOut {
    if !enabled {
        return SearchOut { status: "disabled", items: Vec::new() };
    }
    search(title, artist, album, duration_ms)
}

pub fn search(title: &str, artist: &str, album: &str, duration_ms: u64) -> SearchOut {
    let fail = |e: NetErr| SearchOut { status: e.code(), items: Vec::new() };
    let title = title.trim();
    let artist = artist.trim();
    let album = album.trim();
    if title.is_empty() || title.len() > 300 || artist.len() > 300 || album.len() > 300 {
        return SearchOut { status: "error", items: Vec::new() };
    }
    let want = duration_ms as f64 / 1000.0;
    let mut cands: Vec<Candidate> = Vec::new();

    if !artist.is_empty() && !album.is_empty() && duration_ms > 0 {
        let dur = ((want).round() as u64).to_string();
        let url = format!("{}get", HOST_PREFIX);
        match fetch(
            &url,
            &[("track_name", title), ("artist_name", artist), ("album_name", album), ("duration", &dur)],
        ) {
            Ok(body) => {
                if let Ok(it) = parse_item(&body) {
                    cands.extend(to_candidate(&it, want));
                }
            }
            Err(NetErr::NotFound) => {}
            Err(e @ (NetErr::Offline | NetErr::Timeout)) => return fail(e),
            Err(_) => {}
        }
    }

    let url = format!("{}search", HOST_PREFIX);
    let mut params: Vec<(&str, &str)> = vec![("track_name", title)];
    if !artist.is_empty() {
        params.push(("artist_name", artist));
    }
    match fetch(&url, &params) {
        Ok(body) => match parse_items(&body) {
            Ok(items) => {
                for it in items.iter().take(MAX_ITEMS_SCANNED) {
                    cands.extend(to_candidate(it, want));
                }
            }
            Err(e) => return fail(e),
        },
        Err(NetErr::NotFound) => {}
        Err(e) => return fail(e),
    }
    SearchOut { status: "ok", items: rank(cands, album) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_lrclib_search_and_get_are_allowed() {
        assert!(allowed_url("https://lrclib.net/api/search"));
        assert!(allowed_url("https://lrclib.net/api/search?track_name=a&artist_name=b"));
        assert!(allowed_url("https://lrclib.net/api/get?track_name=a"));
    }

    #[test]
    fn foreign_or_tricky_hosts_are_rejected() {
        for u in [
            "https://evil.example/api/search",
            "http://lrclib.net/api/search",
            "https://lrclib.net.evil.example/api/search",
            "https://lrclib.net@evil.example/api/search",
            "https://lrclib.net:8443/api/search",
            "https://evil.example/https://lrclib.net/api/search",
            "https://evil.example/?https://lrclib.net/api/search",
            "https://lrclib.net\\@evil.example/api/search",
            "https://lrclib.net/api/search#@evil.example",
            "https://LRCLIB.NET/api/search",
            "ftp://lrclib.net/api/search",
            "//lrclib.net/api/search",
            "lrclib.net/api/search",
            "https://lrclib.net/",
            "https://lrclib.net/api/",
            "https://lrclib.net/api/publish",
            "https://lrclib.net/api/search/../publish",
            "https://lrclib.net/api/searchx",
            "https://lrclib.net/api/get/123",
            "https://lrclib.net/api/search\n",
            "https://lrclib.net/api/search evil",
            "",
        ] {
            assert!(!allowed_url(u), "must reject {u:?}");
        }
    }

    #[test]
    fn fetch_refuses_foreign_host_before_any_network_use() {
        assert_eq!(fetch("https://evil.example/api/search", &[]).unwrap_err(), NetErr::Forbidden);
        assert_eq!(fetch("http://127.0.0.1:9/api/search", &[]).unwrap_err(), NetErr::Forbidden);
        assert_eq!(fetch("https://lrclib.net.evil.example/api/get", &[("a", "b")]).unwrap_err(), NetErr::Forbidden);
    }

    #[test]
    fn disabled_gate_returns_before_any_network_use() {
        let out = search_gated(false, "title", "artist", "album", 200_000);
        assert_eq!(out.status, "disabled");
        assert!(out.items.is_empty());
    }

    #[test]
    fn user_agent_has_app_name_and_version() {
        assert!(USER_AGENT.starts_with("MPDeck/"));
        assert!(USER_AGENT.contains(env!("CARGO_PKG_VERSION")));
    }

    fn raw(json: &str) -> RawItem {
        parse_item(json.as_bytes()).unwrap()
    }

    #[test]
    fn strict_json_rejects_wrong_shapes() {
        assert_eq!(parse_items(b"<html>").unwrap_err(), NetErr::BadBody);
        assert_eq!(parse_items(b"{\"id\":1}").unwrap_err(), NetErr::BadBody);
        assert_eq!(parse_items(b"[{\"id\":\"x\"}]").unwrap_err(), NetErr::BadBody);
        assert_eq!(parse_items(b"[{\"trackName\":\"a\"}]").unwrap_err(), NetErr::BadBody);
        assert_eq!(parse_item(b"{\"id\":1,\"duration\":\"long\"}").unwrap_err(), NetErr::BadBody);
        assert_eq!(parse_items(b"[]").unwrap().len(), 0);
    }

    #[test]
    fn candidate_prefers_synced_and_computes_diff() {
        let it = raw(r#"{"id":7,"trackName":"T","artistName":"A","albumName":"B","duration":200.4,"instrumental":false,"plainLyrics":"x\ny","syncedLyrics":"[00:01.00]x\n[00:02.00]y"}"#);
        let c = to_candidate(&it, 198.0).unwrap();
        assert!(c.synced);
        assert_eq!(c.lines, 2);
        assert!((c.diff_s.unwrap() - 2.4).abs() < 1e-9);
        assert!(c.lrc.starts_with("[00:01.00]"));
    }

    #[test]
    fn candidate_falls_back_to_plain_and_drops_bad_ones() {
        let plain = raw(r#"{"id":1,"duration":100,"plainLyrics":"a\nb","syncedLyrics":null}"#);
        let c = to_candidate(&plain, 100.0).unwrap();
        assert!(!c.synced);
        let none = raw(r#"{"id":2,"duration":100,"plainLyrics":null,"syncedLyrics":null}"#);
        assert!(to_candidate(&none, 100.0).is_none());
        let inst = raw(r#"{"id":3,"duration":100,"instrumental":true,"plainLyrics":"a"}"#);
        assert!(to_candidate(&inst, 100.0).is_none());
        let far = raw(r#"{"id":4,"duration":300,"plainLyrics":"a"}"#);
        assert!(to_candidate(&far, 100.0).is_none());
        assert!(to_candidate(&far, 0.0).is_some());
        let huge = format!(r#"{{"id":5,"plainLyrics":"{}"}}"#, "a".repeat(MAX_ITEM_LYRIC_BYTES + 1));
        assert!(to_candidate(&raw(&huge), 0.0).is_none());
        let fake_sync = raw(r#"{"id":6,"plainLyrics":"p","syncedLyrics":"no stamps here"}"#);
        assert!(!to_candidate(&fake_sync, 0.0).unwrap().synced);
    }

    fn cand(id: u64, synced: bool, diff: Option<f64>, album: &str) -> Candidate {
        Candidate {
            id,
            title: String::new(),
            artist: String::new(),
            album: album.into(),
            duration_s: 0.0,
            diff_s: diff,
            synced,
            lines: 1,
            lrc: String::new(),
        }
    }

    #[test]
    fn ranking_synced_first_then_duration_then_album_and_dedupes() {
        let list = vec![
            cand(1, false, Some(0.0), "x"),
            cand(2, true, Some(5.0), "x"),
            cand(3, true, Some(1.0), "other"),
            cand(4, true, Some(1.0), "Album"),
            cand(3, true, Some(1.0), "other"),
        ];
        let ids: Vec<u64> = rank(list, "album").iter().map(|c| c.id).collect();
        assert_eq!(ids, vec![4, 3, 2, 1]);
    }

    #[test]
    fn ranking_caps_candidates() {
        let list: Vec<Candidate> = (0..30).map(|i| cand(i, true, Some(i as f64 * 0.1), "")).collect();
        assert_eq!(rank(list, "").len(), MAX_CANDIDATES);
    }

    #[test]
    fn search_rejects_empty_or_oversized_query_without_network() {
        assert_eq!(search("", "a", "b", 1000).status, "error");
        assert_eq!(search(&"x".repeat(301), "", "", 0).status, "error");
    }
}
