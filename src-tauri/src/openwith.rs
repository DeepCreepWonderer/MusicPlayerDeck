use std::ffi::OsString;
use std::sync::Mutex;

pub struct PendingOpen(pub Mutex<Vec<String>>);

pub fn song_args(args: impl Iterator<Item = OsString>) -> Vec<String> {
    args.skip(1)
        .filter_map(|a| std::path::absolute(a).ok())
        .filter(|p| crate::scan::is_supported(p) && p.is_file())
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

#[tauri::command]
pub fn take_open_files(pending: tauri::State<PendingOpen>) -> Vec<String> {
    std::mem::take(&mut *pending.0.lock().unwrap_or_else(|e| e.into_inner()))
}

const MAX_DROP: u32 = 5000;
const DROP_MSG: &str = r#"{"cmd":"mpdeck-drop","callback":0,"error":0,"payload":null,"__TAURI_INVOKE_KEY__":""}"#;

#[derive(serde::Serialize, Clone, Debug, PartialEq)]
pub struct Dropped {
    pub path: String,
    pub dir: bool,
}

fn dropped_items(paths: Vec<String>) -> Vec<Dropped> {
    paths
        .into_iter()
        .filter_map(|path| {
            let p = std::path::Path::new(&path);
            let dir = p.is_dir();
            (dir || (crate::scan::is_supported(p) && p.is_file())).then_some(Dropped { path, dir })
        })
        .collect()
}

#[cfg(windows)]
pub fn watch_drop(app: tauri::AppHandle, core: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2) {
    use tauri::Emitter;
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2File, ICoreWebView2WebMessageReceivedEventArgs2};
    use webview2_com::{take_pwstr, WebMessageReceivedEventHandler};
    use windows::core::{Interface, PWSTR};
    let handler = WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
        let Some(args) = args else { return Ok(()) };
        let mut msg = PWSTR::null();
        if unsafe { args.TryGetWebMessageAsString(&mut msg) }.is_err() || take_pwstr(msg) != DROP_MSG {
            return Ok(());
        }
        let mut paths = Vec::new();
        unsafe {
            let objects = args.cast::<ICoreWebView2WebMessageReceivedEventArgs2>()?.AdditionalObjects()?;
            let mut count = 0;
            objects.Count(&mut count)?;
            for i in 0..count.min(MAX_DROP) {
                let Ok(file) = objects.GetValueAtIndex(i).and_then(|o| o.cast::<ICoreWebView2File>()) else { continue };
                let mut path = PWSTR::null();
                file.Path(&mut path)?;
                paths.push(take_pwstr(path));
            }
        }
        let app = app.clone();
        std::thread::spawn(move || app.emit_to("main", "drop-files", dropped_items(paths)));
        Ok(())
    }));
    let mut token = 0;
    let _ = unsafe { core.add_WebMessageReceived(&handler, &mut token) };
}

fn registry_entries(exe: &str) -> Vec<(String, String, String)> {
    let row = |k: &str, n: &str, v: &str| (k.to_string(), n.to_string(), v.to_string());
    let mut out = vec![
        row(r"Software\Classes\MPDeck.Audio", "", "MPDeck Audio"),
        row(r"Software\Classes\MPDeck.Audio\DefaultIcon", "", &format!("\"{exe}\",0")),
        row(r"Software\Classes\MPDeck.Audio\shell\open\command", "", &format!("\"{exe}\" \"%1\"")),
        row(r"Software\MPDeck\Capabilities", "ApplicationName", "MPDeck"),
        row(r"Software\MPDeck\Capabilities", "ApplicationDescription", "MPDeck music player"),
    ];
    for ext in crate::scan::EXTS {
        out.push(row(r"Software\MPDeck\Capabilities\FileAssociations", &format!(".{ext}"), "MPDeck.Audio"));
    }
    out.push(row(r"Software\RegisteredApplications", "MPDeck", r"Software\MPDeck\Capabilities"));
    out
}

#[cfg(windows)]
#[tauri::command(async)]
pub fn open_default_apps() -> Result<(), String> {
    use windows::core::{w, HSTRING};
    use windows::Win32::System::Registry::{RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ};
    use windows::Win32::UI::Shell::{SHChangeNotify, ShellExecuteW, SHCNE_ASSOCCHANGED, SHCNF_IDLIST};
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    let exe = std::env::current_exe().map_err(|_| "登记失败")?;
    for (key, name, value) in registry_entries(&exe.to_string_lossy()) {
        let data: Vec<u16> = value.encode_utf16().chain([0]).collect();
        let r = unsafe {
            RegSetKeyValueW(
                HKEY_CURRENT_USER,
                &HSTRING::from(key),
                &HSTRING::from(name),
                REG_SZ.0,
                Some(data.as_ptr().cast()),
                (data.len() * 2) as u32,
            )
        };
        if r.is_err() {
            return Err("登记失败".into());
        }
    }
    let opened = unsafe {
        SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None);
        ShellExecuteW(None, w!("open"), w!("ms-settings:defaultapps?registeredAppUser=MPDeck"), None, None, SW_SHOWNORMAL)
    };
    if opened.0 as isize > 32 {
        Ok(())
    } else {
        Err("打不开系统设置".into())
    }
}

#[cfg(windows)]
pub mod single {
    use std::io::{Read, Write};
    use std::os::windows::io::{AsRawHandle, FromRawHandle};
    use windows::core::HSTRING;
    use windows::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_NO_DATA, ERROR_PIPE_BUSY, ERROR_PIPE_CONNECTED, HANDLE};
    use windows::Win32::Storage::FileSystem::{FILE_FLAG_FIRST_PIPE_INSTANCE, PIPE_ACCESS_INBOUND};
    use windows::Win32::System::Pipes::{
        ConnectNamedPipe, CreateNamedPipeW, DisconnectNamedPipe, PIPE_REJECT_REMOTE_CLIENTS, PIPE_TYPE_BYTE, PIPE_WAIT,
    };

    const MAX_BYTES: u64 = 1024 * 1024;

    pub fn pipe_name() -> String {
        format!(r"\\.\pipe\com.hifi.player.mpdeck.{}", std::env::var("USERNAME").unwrap_or_default())
    }

    pub struct Receiver(std::fs::File);

    pub fn claim(name: &str) -> Option<Receiver> {
        let h = unsafe {
            CreateNamedPipeW(
                &HSTRING::from(name),
                PIPE_ACCESS_INBOUND | FILE_FLAG_FIRST_PIPE_INSTANCE,
                PIPE_TYPE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
                1,
                0,
                64 * 1024,
                0,
                None,
            )
        };
        (!h.is_invalid()).then(|| Receiver(unsafe { std::fs::File::from_raw_handle(h.0) }))
    }

    impl Receiver {
        pub fn next(&mut self) -> std::io::Result<Vec<String>> {
            let h = HANDLE(self.0.as_raw_handle());
            let conn = unsafe { ConnectNamedPipe(h, None) }.or_else(|e| {
                let connected = [ERROR_PIPE_CONNECTED, ERROR_NO_DATA].iter().any(|c| e.code() == c.to_hresult());
                if connected { Ok(()) } else { Err(e) }
            });
            let mut buf = Vec::new();
            let read = conn.map_err(std::io::Error::from).and_then(|()| (&self.0).take(MAX_BYTES).read_to_end(&mut buf));
            let disconnected = unsafe { DisconnectNamedPipe(h) };
            read?;
            disconnected?;
            Ok(String::from_utf8_lossy(&buf).lines().map(String::from).collect())
        }
    }

    pub fn send(name: &str, paths: &[String]) -> bool {
        for _ in 0..60 {
            match std::fs::OpenOptions::new().write(true).open(name) {
                Ok(mut f) => return f.write_all(paths.join("\n").as_bytes()).is_ok(),
                Err(e) if [ERROR_PIPE_BUSY.0, ERROR_FILE_NOT_FOUND.0].map(|c| Some(c as i32)).contains(&e.raw_os_error()) => {
                    std::thread::sleep(std::time::Duration::from_millis(50));
                }
                Err(_) => return false,
            }
        }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::TempDir;
    use std::path::Path;

    #[test]
    fn song_args_keeps_only_existing_songs() {
        let dir = TempDir::new("openargs");
        let song = dir.path().join("a b.FLAC");
        let txt = dir.path().join("a.txt");
        std::fs::write(&song, b"x").unwrap();
        std::fs::write(&txt, b"x").unwrap();
        let gone = dir.path().join("gone.mp3");
        let args = [Path::new("MPDeck.exe"), &song, &txt, &gone].map(|p| p.as_os_str().to_owned());
        assert_eq!(song_args(args.into_iter()), vec![song.to_string_lossy().into_owned()]);
    }

    #[test]
    fn dropped_items_keep_order_songs_and_folders() {
        let dir = TempDir::new("dropargs");
        let song = dir.path().join("中 文.mp3");
        let list = dir.path().join("a.m3u8");
        let sub = dir.path().join("sub.mp3 folder");
        std::fs::write(&song, b"x").unwrap();
        std::fs::write(&list, b"x").unwrap();
        std::fs::create_dir(&sub).unwrap();
        let text = |p: &Path| p.to_string_lossy().into_owned();
        let input = vec![text(&sub), text(&list), String::new(), text(&dir.path().join("gone.mp3")), text(&song)];
        let want = vec![Dropped { path: text(&sub), dir: true }, Dropped { path: text(&song), dir: false }];
        assert_eq!(dropped_items(input), want);
    }

    #[test]
    fn registry_entries_quote_the_path_and_cover_every_format() {
        let e = registry_entries(r"C:\My Apps\MPDeck.exe");
        assert!(e.iter().any(|(k, _, v)| k.ends_with(r"shell\open\command") && v == r#""C:\My Apps\MPDeck.exe" "%1""#));
        for ext in crate::scan::EXTS {
            assert!(e.iter().any(|(k, n, v)| k.ends_with("FileAssociations") && *n == format!(".{ext}") && v == "MPDeck.Audio"));
        }
        assert!(!e.iter().any(|(k, _, _)| k.starts_with(r"Software\Classes\.")));
    }

    #[cfg(windows)]
    #[test]
    fn second_instance_hands_its_songs_to_the_first() {
        let name = format!(r"\\.\pipe\mpdeck-test-{}", std::process::id());
        let mut first = single::claim(&name).unwrap();
        assert!(single::claim(&name).is_none());
        let senders: Vec<_> = (0..12)
            .map(|i| {
                let name = name.clone();
                std::thread::spawn(move || single::send(&name, &[format!(r"C:\歌\{i}.mp3")]))
            })
            .collect();
        let mut got: Vec<String> = (0..12).flat_map(|_| first.next().unwrap()).collect();
        assert!(senders.into_iter().all(|s| s.join().unwrap()));
        got.sort();
        let mut want: Vec<String> = (0..12).map(|i| format!(r"C:\歌\{i}.mp3")).collect();
        want.sort();
        assert_eq!(got, want);
        let again = { let name = name.clone(); std::thread::spawn(move || single::send(&name, &[])) };
        assert!(first.next().unwrap().is_empty());
        assert!(again.join().unwrap());
    }

    #[cfg(windows)]
    #[test]
    fn songs_from_a_sender_that_already_left_still_arrive() {
        let name = format!(r"\\.\pipe\mpdeck-test-left-{}", std::process::id());
        let mut first = single::claim(&name).unwrap();
        let songs = |a, b| vec![format!(r"C:\歌\{a}.mp3"), format!(r"C:\歌\{b}.mp3")];
        assert!(single::send(&name, &songs(1, 2)));
        assert_eq!(first.next().unwrap(), songs(1, 2));
        let second = { let (name, list) = (name.clone(), songs(3, 4)); std::thread::spawn(move || single::send(&name, &list)) };
        assert_eq!(first.next().unwrap(), songs(3, 4));
        assert!(second.join().unwrap());
    }
}
