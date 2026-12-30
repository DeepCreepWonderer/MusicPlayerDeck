use crate::lyrics::decode_text;
use std::path::{Component, Path, PathBuf, Prefix};

const M3U_MAX_BYTES: u64 = 4 * 1024 * 1024;
const LOOK_MAX_BYTES: u64 = 60 * 1024 * 1024;

fn has_ext(p: &Path, exts: &[&str]) -> bool {
    p.extension().and_then(|e| e.to_str()).is_some_and(|e| exts.iter().any(|x| e.eq_ignore_ascii_case(x)))
}

fn read_capped(p: &Path, max: u64) -> Result<Vec<u8>, String> {
    let meta = std::fs::metadata(p).map_err(|_| "读不到这个文件")?;
    if meta.len() > max {
        return Err("文件太大".into());
    }
    std::fs::read(p).map_err(|_| "读不到这个文件".into())
}

fn write_atomic(p: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut tmp = p.as_os_str().to_owned();
    tmp.push(".tmp");
    if std::fs::write(&tmp, bytes).and_then(|_| std::fs::rename(&tmp, p)).is_err() {
        let _ = std::fs::remove_file(&tmp);
        return Err("保存失败".into());
    }
    Ok(())
}

fn unc_server(p: &Path) -> Result<Option<String>, ()> {
    match p.components().next() {
        Some(Component::Prefix(x)) => match x.kind() {
            Prefix::Disk(_) | Prefix::VerbatimDisk(_) => Ok(None),
            Prefix::UNC(s, _) | Prefix::VerbatimUNC(s, _) => Ok(Some(s.to_string_lossy().to_lowercase())),
            _ => Err(()),
        },
        _ => Ok(None),
    }
}

#[derive(serde::Serialize, Debug, PartialEq)]
pub struct M3u {
    name: String,
    paths: Vec<String>,
    missing: usize,
}

fn parse_m3u(file: &Path, text: &str, known: &[PathBuf]) -> M3u {
    let base = file.parent().unwrap_or(Path::new(""));
    let servers: Vec<String> =
        known.iter().map(PathBuf::as_path).chain([base]).filter_map(|p| unc_server(p).ok().flatten()).collect();
    let mut out = M3u {
        name: file.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default(),
        paths: Vec::new(),
        missing: 0,
    };
    for line in text.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with('#')) {
        let path = if line.get(..7).is_some_and(|s| s.eq_ignore_ascii_case("file://")) {
            tauri::Url::parse(line).ok().and_then(|u| u.to_file_path().ok())
        } else if line.contains("://") {
            None
        } else {
            Some(base.join(line.replace('/', "\\")))
        };
        let ok = path.filter(|p| {
            unc_server(p).is_ok_and(|s| s.is_none_or(|s| servers.contains(&s))) && crate::scan::is_supported(p) && p.is_file()
        });
        match ok.and_then(|p| std::path::absolute(p).ok()) {
            Some(p) => out.paths.push(p.to_string_lossy().into_owned()),
            None => out.missing += 1,
        }
    }
    out
}

#[tauri::command(async)]
pub fn read_m3u(
    path: String,
    roots: tauri::State<crate::AuthorizedRoots>,
    files: tauri::State<crate::AuthorizedFiles>,
) -> Result<M3u, String> {
    let p = Path::new(&path);
    if !has_ext(p, &["m3u", "m3u8"]) {
        return Err("只支持 M3U 歌单".into());
    }
    let text = decode_text(&read_capped(p, M3U_MAX_BYTES)?).map_err(|_| "认不出这个文件的文字编码")?;
    let mut known = roots.0.lock().unwrap().clone();
    known.extend(files.0.lock().unwrap().iter().cloned());
    Ok(parse_m3u(p, &text, &known))
}

#[derive(serde::Deserialize)]
pub struct M3uItem {
    path: String,
    title: String,
    artist: String,
    ms: u64,
}

fn m3u_text(items: &[M3uItem]) -> String {
    let one = |s: &str| s.replace(['\r', '\n'], " ");
    let mut out = String::from("#EXTM3U\n");
    for t in items {
        let sep = if t.artist.is_empty() { "" } else { " - " };
        out += &format!("#EXTINF:{},{}{}{}\n{}\n", (t.ms + 500) / 1000, one(&t.artist), sep, one(&t.title), t.path);
    }
    out
}

#[tauri::command(async)]
pub fn save_m3u(path: String, items: Vec<M3uItem>) -> Result<(), String> {
    let p = Path::new(&path);
    if !has_ext(p, &["m3u8"]) {
        return Err("文件名要以 .m3u8 结尾".into());
    }
    write_atomic(p, m3u_text(&items).as_bytes())
}

fn read_look_file(p: &Path) -> Result<serde_json::Value, String> {
    if !has_ext(p, &["mpdeck"]) {
        return Err("只支持 MPDeck 布局文件".into());
    }
    let v: serde_json::Value =
        serde_json::from_slice(&read_capped(p, LOOK_MAX_BYTES)?).map_err(|_| "这不是有效的布局文件")?;
    if v["kind"] != "mpdeck-look" {
        return Err("这不是有效的布局文件".into());
    }
    Ok(v)
}

fn look_key(slot: &str) -> &str {
    slot.split_once('-').map_or(slot, |(kind, _)| kind)
}

pub fn look_image(p: &Path, slot: &str) -> Result<Vec<u8>, String> {
    use base64::Engine;
    let v = read_look_file(p)?;
    let b64 = v["images"][look_key(slot)].as_str().ok_or("这不是有效的图片")?;
    base64::engine::general_purpose::STANDARD.decode(b64).map_err(|_| "这不是有效的图片".into())
}

#[tauri::command(async)]
pub fn read_look(path: String) -> Result<serde_json::Value, String> {
    let mut v = read_look_file(Path::new(&path))?;
    let has: Vec<&str> = ["bg", "label"].into_iter().filter(|s| v["images"][*s].is_string()).collect();
    v["images"] = serde_json::json!(has);
    Ok(v)
}

#[tauri::command(async)]
pub fn save_look(app: tauri::AppHandle, path: String, mut look: serde_json::Value, images: Vec<String>) -> Result<(), String> {
    use base64::Engine;
    let p = Path::new(&path);
    if !has_ext(p, &["mpdeck"]) {
        return Err("文件名要以 .mpdeck 结尾".into());
    }
    if !look.is_object() {
        return Err("保存失败".into());
    }
    look["kind"] = "mpdeck-look".into();
    look["images"] = serde_json::json!({});
    for slot in &images {
        let file = crate::deck_image_file(&app, slot)?;
        let bytes = std::fs::read(file).map_err(|_| "读不到已保存的图片")?;
        look["images"][look_key(slot)] = base64::engine::general_purpose::STANDARD.encode(bytes).into();
    }
    write_atomic(p, &serde_json::to_vec(&look).map_err(|_| "保存失败")?)
}

const PNG_HEAD: &[u8] = b"\x89PNG\r\n\x1a\n";

fn shot_scale(w: u32, h: u32, dpr: f64) -> f64 {
    (3840.0 / (f64::from(w.max(h)) * dpr)).clamp(1.0, 9.0)
}

fn png_bytes(b64: &str) -> Result<Vec<u8>, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(|_| "截图失败")?;
    if !bytes.starts_with(PNG_HEAD) {
        return Err("截图失败".into());
    }
    Ok(bytes)
}

#[cfg(windows)]
unsafe fn cover_window(owner: windows::Win32::Foundation::HWND) -> isize {
    use windows::core::w;
    use windows::Win32::Foundation::{COLORREF, POINT, RECT, SIZE};
    use windows::Win32::Graphics::{Dwm::DwmFlush, Gdi::*};
    use windows::Win32::UI::WindowsAndMessaging::*;
    let (mut rc, mut at) = (RECT::default(), POINT::default());
    if GetForegroundWindow() != owner || IsIconic(owner).as_bool() || GetClientRect(owner, &mut rc).is_err() || !ClientToScreen(owner, &mut at).as_bool() {
        return 0;
    }
    let size = SIZE { cx: rc.right, cy: rc.bottom };
    let screen = GetDC(None);
    let mem = CreateCompatibleDC(Some(screen));
    let bmp = CreateCompatibleBitmap(screen, size.cx, size.cy);
    let old = SelectObject(mem, bmp.into());
    let mut cover = 0;
    if BitBlt(mem, 0, 0, size.cx, size.cy, Some(screen), at.x, at.y, SRCCOPY).is_ok() {
        let style = WS_POPUP | WINDOW_STYLE(0x100);
        let ex = WS_EX_LAYERED | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW;
        if let Ok(h) = CreateWindowExW(ex, w!("STATIC"), None, style, at.x, at.y, size.cx, size.cy, Some(owner), None, None, None) {
            if UpdateLayeredWindow(h, None, Some(&at), Some(&size), Some(mem), Some(&POINT::default()), COLORREF(0), None, ULW_OPAQUE).is_ok() {
                let _ = ShowWindow(h, SW_SHOWNA);
                let _ = DwmFlush();
                cover = h.0 as isize;
            } else {
                let _ = DestroyWindow(h);
            }
        }
    }
    SelectObject(mem, old);
    let _ = DeleteObject(bmp.into());
    let _ = DeleteDC(mem);
    ReleaseDC(None, screen);
    cover
}

static COVER: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

#[cfg(windows)]
fn drop_cover(h: isize) {
    if h != 0 {
        unsafe { let _ = windows::Win32::UI::WindowsAndMessaging::DestroyWindow(windows::Win32::Foundation::HWND(h as _)); }
    }
}

#[tauri::command]
pub fn deck_cover(app: tauri::AppHandle, on: bool) {
    #[cfg(windows)]
    {
        use std::sync::atomic::Ordering::SeqCst;
        use tauri::Manager;
        drop_cover(COVER.swap(0, SeqCst));
        let Some(hwnd) = app.get_webview_window("main").filter(|_| on).and_then(|w| w.hwnd().ok()) else { return };
        let h = unsafe { cover_window(windows::Win32::Foundation::HWND(hwnd.0 as _)) };
        COVER.store(h, SeqCst);
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(20));
            let _ = app.run_on_main_thread(move || {
                if h != 0 && COVER.compare_exchange(h, 0, SeqCst, SeqCst).is_ok() {
                    drop_cover(h);
                }
            });
        });
    }
    #[cfg(not(windows))]
    let _ = (app, on);
}

#[cfg(windows)]
fn capture_png(win: &tauri::WebviewWindow, params: String) -> Result<String, String> {
    use webview2_com::CallDevToolsProtocolMethodCompletedHandler;
    use windows::core::HSTRING;
    use std::sync::{atomic::{AtomicIsize, Ordering::SeqCst}, Arc};
    let (tx, rx) = std::sync::mpsc::channel::<Option<String>>();
    let owner = win.hwnd().map_err(|_| "截图失败")?.0 as isize;
    let cover = Arc::new(AtomicIsize::new(0));
    let made = cover.clone();
    win.with_webview(move |webview| unsafe {
        if COVER.load(SeqCst) == 0 {
            made.store(cover_window(windows::Win32::Foundation::HWND(owner as _)), SeqCst);
        }
        let done = tx.clone();
        let handler = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |hr, json| {
            let _ = done.send(hr.is_ok().then_some(json));
            Ok(())
        }));
        let called = webview.controller().CoreWebView2().and_then(|core| {
            core.CallDevToolsProtocolMethod(&HSTRING::from("Page.captureScreenshot"), &HSTRING::from(params), &handler)
        });
        if called.is_err() {
            let _ = tx.send(None);
        }
    })
    .map_err(|_| "截图失败")?;
    let got = rx.recv_timeout(std::time::Duration::from_secs(15));
    if cover.load(SeqCst) != 0 {
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    let _ = win.run_on_main_thread(move || drop_cover(cover.load(SeqCst)));
    let json = got.map_err(|_| "截图超时")?.ok_or("截图失败")?;
    let v: serde_json::Value = serde_json::from_str(&json).map_err(|_| "截图失败")?;
    v["data"].as_str().map(str::to_owned).ok_or_else(|| "截图失败".into())
}

#[cfg(not(windows))]
fn capture_png(_: &tauri::WebviewWindow, _: String) -> Result<String, String> {
    Err("截图失败".into())
}

#[tauri::command(async)]
pub fn deck_shot(app: tauri::AppHandle, width: u32, height: u32, page: u32) -> Result<tauri::ipc::Response, String> {
    use tauri::Manager;
    let size = 100..=16384;
    if !size.contains(&width) || !size.contains(&height) || !size.contains(&page) {
        return Err("截图失败".into());
    }
    let win = app.get_webview_window("main").ok_or("截图失败")?;
    let dpr = (f64::from(win.inner_size().map_err(|_| "截图失败")?.width) / f64::from(page)).max(1.0);
    let params = serde_json::json!({
        "format": "png",
        "optimizeForSpeed": true,
        "clip": { "x": 0, "y": 0, "width": width, "height": height, "scale": shot_scale(width, height, dpr) },
    });
    Ok(tauri::ipc::Response::new(png_bytes(&capture_png(&win, params.to_string())?)?))
}

fn share_tmp(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    use tauri::Manager;
    Some(app.path().app_cache_dir().ok()?.join("share-tmp"))
}

pub fn clear_share_tmp(app: &tauri::AppHandle) {
    if let Some(dir) = share_tmp(app) {
        let _ = std::fs::remove_dir_all(dir);
    }
}

#[cfg(windows)]
fn show_share(
    hwnd: windows::Win32::Foundation::HWND,
    file: windows::core::AgileReference<windows::Storage::IStorageItem>,
    done: std::sync::mpsc::Sender<windows::core::Result<()>>,
) -> windows::core::Result<()> {
    use std::cell::RefCell;
    use windows::core::{factory, Ref, HSTRING};
    use windows::ApplicationModel::DataTransfer::{DataRequestedEventArgs, DataTransferManager};
    use windows::Foundation::TypedEventHandler;
    use windows::Win32::UI::Shell::IDataTransferManagerInterop;
    thread_local!(static LAST: RefCell<Option<(DataTransferManager, i64)>> = const { RefCell::new(None) });

    let interop = factory::<DataTransferManager, IDataTransferManagerInterop>()?;
    let manager: DataTransferManager = unsafe { interop.GetForWindow(hwnd)? };
    if let Some((old, token)) = LAST.take() {
        let _ = old.RemoveDataRequested(token);
    }
    let token = manager.DataRequested(&TypedEventHandler::new(move |_, args: Ref<DataRequestedEventArgs>| {
        let data = args.ok()?.Request()?.Data()?;
        data.Properties()?.SetTitle(&HSTRING::from("MPDeck"))?;
        let items: windows_collections::IIterable<windows::Storage::IStorageItem> = vec![Some(file.resolve()?)].into();
        data.SetStorageItems(&items, true)?;
        let _ = done.send(Ok(()));
        Ok(())
    }))?;
    LAST.set(Some((manager, token)));
    unsafe { interop.ShowShareUIForWindow(hwnd) }
}

#[tauri::command(async)]
pub fn share_image(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("图片无效".into()) };
    if !bytes.starts_with(PNG_HEAD) {
        return Err("图片无效".into());
    }
    #[cfg(windows)]
    {
        use tauri::Manager;
        use windows::core::HSTRING;
        let dir = share_tmp(&app).ok_or("存不了临时图片")?;
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis());
        let path = dir.join(format!("MPDeck-{stamp}.png"));
        std::fs::create_dir_all(&dir).and_then(|_| std::fs::write(&path, bytes)).map_err(|_| "存不了临时图片")?;
        let fail = |e: windows::core::Error| format!("{:#010X}", e.code().0);
        let file = windows::Storage::StorageFile::GetFileFromPathAsync(&HSTRING::from(path.as_path()))
            .and_then(|op| op.get())
            .and_then(|f| windows::core::Interface::cast::<windows::Storage::IStorageItem>(&f))
            .and_then(|item| windows::core::AgileReference::new(&item))
            .map_err(fail)?;
        let win = app.get_webview_window("main").ok_or("没找到窗口")?;
        let owner = win.hwnd().map_err(|_| "没找到窗口")?.0 as isize;
        let (tx, rx) = std::sync::mpsc::channel();
        let failed = tx.clone();
        win.run_on_main_thread(move || {
            if let Err(e) = show_share(windows::Win32::Foundation::HWND(owner as _), file, tx) {
                let _ = failed.send(Err(e));
            }
        })
        .map_err(|_| "没找到窗口")?;
        rx.recv_timeout(std::time::Duration::from_secs(10)).map_err(|_| "系统没有响应")?.map_err(fail)
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        Err("只支持 Windows".into())
    }
}

#[derive(Debug, PartialEq)]
enum ShareTarget {
    Web(&'static str),
    WeChat,
}

fn share_target(to: &str) -> Option<ShareTarget> {
    match to {
        "x" => Some(ShareTarget::Web("https://x.com/intent/tweet")),
        "facebook" => Some(ShareTarget::Web("https://www.facebook.com/")),
        "wechat" => Some(ShareTarget::WeChat),
        _ => None,
    }
}

#[cfg(windows)]
fn wechat_exe() -> Option<std::path::PathBuf> {
    use windows::core::{w, HSTRING};
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_SZ};
    let registered = |name: &str| {
        let key = HSTRING::from(format!(r"Software\Tencent\{name}"));
        let mut buf = [0u16; 520];
        let mut len = std::mem::size_of_val(&buf) as u32;
        unsafe { RegGetValueW(HKEY_CURRENT_USER, &key, w!("InstallPath"), RRF_RT_REG_SZ, None, Some(buf.as_mut_ptr().cast()), Some(&mut len)) }
            .ok()
            .ok()?;
        let end = buf.iter().position(|c| *c == 0)?;
        Some(std::path::PathBuf::from(String::from_utf16_lossy(&buf[..end])))
    };
    let mut dirs: Vec<(std::path::PathBuf, &str)> = Vec::new();
    for name in ["Weixin", "WeChat"] {
        dirs.extend(registered(name).map(|d| (d, name)));
        for var in ["ProgramFiles", "ProgramFiles(x86)"] {
            dirs.extend(std::env::var_os(var).map(|p| (std::path::Path::new(&p).join("Tencent").join(name), name)));
        }
    }
    dirs.into_iter().map(|(d, name)| d.join(format!("{name}.exe"))).find(|p| p.is_absolute() && p.is_file())
}

#[tauri::command(async)]
pub fn share_open(to: String) -> Result<(), String> {
    let target = share_target(&to).ok_or("不支持的平台")?;
    #[cfg(windows)]
    {
        use windows::core::{w, HSTRING};
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        let what = match target {
            ShareTarget::Web(url) => HSTRING::from(url),
            ShareTarget::WeChat => HSTRING::from(wechat_exe().ok_or("打不开")?.as_path()),
        };
        let code = unsafe { ShellExecuteW(None, w!("open"), &what, None, None, SW_SHOWNORMAL) };
        if code.0 as isize > 32 { Ok(()) } else { Err("打不开".into()) }
    }
    #[cfg(not(windows))]
    {
        let _ = target;
        Err("只支持 Windows".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::TempDir;

    #[test]
    fn share_targets_are_a_fixed_list() {
        assert_eq!(share_target("x"), Some(ShareTarget::Web("https://x.com/intent/tweet")));
        assert_eq!(share_target("facebook"), Some(ShareTarget::Web("https://www.facebook.com/")));
        assert_eq!(share_target("wechat"), Some(ShareTarget::WeChat));
        for bad in ["", "X", "copy", "https://evil.example/", r"C:\Windows\System32\calc.exe"] {
            assert_eq!(share_target(bad), None, "{bad}");
            assert_eq!(share_open(bad.into()), Err("不支持的平台".into()));
        }
    }

    #[test]
    fn m3u_round_trip_keeps_order_and_counts_missing() {
        let dir = TempDir::new("m3u");
        let sub = dir.path().join("专辑");
        std::fs::create_dir_all(&sub).unwrap();
        let (a, b) = (sub.join("b 歌.mp3"), dir.path().join("a#1.flac"));
        std::fs::write(&a, b"x").unwrap();
        std::fs::write(&b, b"x").unwrap();
        let s = |p: &Path| p.to_string_lossy().into_owned();
        let item = |p: String, title: &str, artist: &str| M3uItem { path: p, title: title.into(), artist: artist.into(), ms: 61_600 };
        let gone = s(&dir.path().join("gone.mp3"));
        let text = m3u_text(&[item(s(&a), "两\r\n行", "歌手"), item(gone, "x", ""), item(s(&b), "y", "")]);
        assert!(text.contains("#EXTINF:62,歌手 - 两  行\n"));
        let file = dir.path().join("我的.m3u8");
        let got = parse_m3u(&file, &text, &[]);
        assert_eq!(got, M3u { name: "我的".into(), paths: vec![s(&a), s(&b)], missing: 1 });
    }

    #[test]
    fn m3u_reads_relative_url_bom_and_gbk_lines() {
        let dir = TempDir::new("m3uenc");
        let song = dir.path().join("歌.mp3");
        std::fs::write(&song, b"x").unwrap();
        let file = dir.path().join("lists").join("l.m3u");
        let want = song.to_string_lossy().into_owned();
        let url = tauri::Url::from_file_path(&song).unwrap();
        let text = format!("../歌.mp3\r\n{url}\r\nhttp://x/y.mp3\r\n..\\list.txt\r\n");
        let mut bom = b"\xEF\xBB\xBF".to_vec();
        bom.extend(text.as_bytes());
        let gbk = encoding_rs::GB18030.encode(&text).0.into_owned();
        for bytes in [bom, gbk] {
            let got = parse_m3u(&file, &decode_text(&bytes).ok().unwrap(), &[]);
            assert_eq!((got.paths, got.missing), (vec![want.clone(), want.clone()], 2));
        }
    }

    #[test]
    fn unknown_servers_are_never_contacted() {
        assert_eq!(unc_server(Path::new(r"\\NAS\music\a.mp3")), Ok(Some("nas".into())));
        assert_eq!(unc_server(Path::new(r"\\?\UNC\nas\music\a.mp3")), Ok(Some("nas".into())));
        assert_eq!(unc_server(Path::new(r"C:\a.mp3")), Ok(None));
        assert!(unc_server(Path::new(r"\\.\pipe\a.mp3")).is_err());
        let t = std::time::Instant::now();
        let got = parse_m3u(Path::new(r"C:\l.m3u"), "//evil.invalid/s/a.mp3\nfile://evil.invalid/s/a.mp3\n", &[]);
        assert_eq!((got.paths.len(), got.missing), (0, 2));
        assert!(t.elapsed().as_millis() < 500);
    }

    #[test]
    fn look_file_checks_kind_and_returns_its_image() {
        let dir = TempDir::new("look");
        let f = dir.path().join("a.mpdeck");
        std::fs::write(&f, br#"{"kind":"mpdeck-look","images":{"bg":"aGk="}}"#).unwrap();
        assert_eq!(look_image(&f, "bg").unwrap(), b"hi");
        assert_eq!(look_image(&f, "bg-1798300000000").unwrap(), b"hi");
        assert_eq!((look_key("bg-1798300000000"), look_key("label")), ("bg", "label"));
        assert!(look_image(&f, "label").is_err());
        assert_eq!(read_look(f.to_string_lossy().into_owned()).unwrap()["images"], serde_json::json!(["bg"]));
        std::fs::write(&f, b"{}").unwrap();
        assert!(read_look_file(&f).is_err());
        assert!(read_look_file(&dir.path().join("a.json")).is_err());
    }

    #[test]
    fn shot_scales_to_the_long_edge_and_only_returns_png() {
        assert_eq!(shot_scale(1920, 1080, 1.0), 2.0);
        assert_eq!(shot_scale(960, 540, 2.0), 2.0);
        assert_eq!(shot_scale(2560, 1440, 2.0), 1.0);
        assert_eq!(shot_scale(270, 480, 1.0), 8.0);
        assert_eq!(shot_scale(300, 200, 1.0), 9.0);
        assert!((shot_scale(432, 432, 1.0) * 432.0 - 3840.0).abs() < 0.01);
        assert!(png_bytes("aGk=").is_err());
        assert!(png_bytes("%%").is_err());
        assert_eq!(png_bytes("iVBORw0KGgo=").unwrap(), PNG_HEAD);
    }
}
