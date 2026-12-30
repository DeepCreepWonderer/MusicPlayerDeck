# MPDeck

[English](README.md) | 简体中文

**为你喜欢的音乐，亲手布置一台播放器。**

![三台不同风格的 MPDeck 唱台](docs/hero.jpg)

MPDeck 是一款 Windows 桌面播放器，播放你自己的本地音乐文件。由 DeepCreepWonderer 设计，Claude Code 编写代码。

## 下载

在[最新版本页面](../../releases/latest)下载 `MPDeck.exe`。不用安装，放在任意位置，打开就能用。

需要 64 位 Windows 和 WebView2，Windows 11 已自带。这个文件由 GitHub 用本仓库的源码编译。程序没有代码签名，第一次打开时 Windows 可能提示“未知发布者”。

## 1.5.0 更新内容

- **新增**：分享面板。选好 9:16、1:1 或 16:10，图片会自动复制，再帮你打开微信、X 或 Facebook，粘贴就能发。
- **还没测过**：在装了微信的电脑上打开微信。如果没打开，图片应该还在剪贴板里，自己打开微信粘贴就行。

以前的版本在[发布页](../../releases)。

## 布置你自己的唱台

![在空白唱台上添加便签](docs/build.gif)

从一张空白唱台开始，想放什么就放什么：歌单、照片、一句话、时钟、倒数日、实时歌词或按键。便签可以拖到任意位置，再挑选唱盘、唱臂、唱片、背景和配色。

| 夜晚 | 海边 | 风筝日 |
|---|---|---|
| ![夜晚唱台](docs/deck-night.jpg) | ![海边唱台](docs/deck-coast.jpg) | ![风筝日唱台](docs/deck-kite.jpg) |

这三套都是用 MPDeck 做出来的，软件里不附带。不想从零开始，可以套用内置的 6 套样板：手账风、应援色、CD 随身听、磁带、日式咖啡店、深夜书桌。套样板会另开一套布局，原来的不变。最多可以保存 8 套布局，每套各自记住便签、唱台样式、背景和强调色；深浅色和字体由所有布局共用。想备份或送给别人，可以导出成 `.mpdeck` 文件，以后再导入。

也可以很简单：一张背景、一个收藏键、一个搜索键。背景可以是当前专辑封面、你自己的图片、纯色、横格纸或台灯光。自己的图片可以拖动、缩放，调到合适的位置。

| 用专辑封面做背景 | 用自己的图片做背景 |
|---|---|
| ![用专辑封面做背景的唱台](docs/backdrop-cover.jpg) | ![用热气球图片做背景的唱台](docs/backdrop-photo.jpg) |

| 歌词 | 唱片箱 |
|---|---|
| ![同步歌词面板](docs/lyrics.jpg) | ![用唱片箱翻歌单](docs/library.jpg) |

| 桌面歌词 | 迷你窗口 | 声音设置 |
|---|---|---|
| ![桌面歌词窗口](docs/desktop-lyrics.jpg) | ![迷你窗口](docs/mini-player.jpg) | ![均衡器和声音设置](docs/sound.jpg) |

桌面歌词和迷你窗口的图经过放大，并放在手绘背景上。截图用的是英文界面，软件也有中文界面。

无声短视频：[布置唱台](Showcase/video/1-build-a-deck.mp4) · [三套唱台](Showcase/video/2-three-decks.mp4) · [挑一张唱片](Showcase/video/3-pick-a-record.mp4) · [歌词](Showcase/video/4-lyrics.mp4)

## 功能

- **唱台**：最多 8 套布局，可以放便签、歌单、快捷键、照片、文字、时钟、倒数日、歌词、贴纸和胶带，还有 6 套样板可以直接套用。唱片也能换成 CD 或磁带。强调色、唱臂款式、唱盘材质和字体都能换。
- **乐库**：歌单、收藏、专辑，还有翻歌单的唱片箱和摆专辑的唱片架。把文件或文件夹拖进窗口就能播放。
- **迷你窗口**：一个小窗，显示封面、进度和播放按键。
- **副屏模式**：把唱台单独摆成 9:16、1:1 或 16:10 的窗口，放在第二块屏幕上，或主屏的一角。大小可选，需要时可以置顶。在副屏上就能直接编辑：它有自己的一份便签，怎么改都不影响主版面；背景和唱台样式两边共用。
- **心情便签**：选个表情，写一句今天过得怎么样。导出布局时不会带上心情。
- **分享**：把唱台做成 9:16、1:1 或 16:10 的图片。图会先复制好，再帮你打开微信、X 或 Facebook，粘贴就能发。也可以只复制图片，或者交给 Windows 分享。图上默认有一行小字「用 MPDeck 布置」，可以关掉。
- **歌词**：读取歌曲内嵌歌词，或与歌曲同名的 `.lrc` 文件，另有桌面歌词窗口。通过 [LRCLIB](https://lrclib.net) 在线查找歌词默认关闭，需要你自己打开。
- **声音**：无缝播放、淡入淡出、10 段均衡器、响度均衡、耳机串音，WASAPI 共享或独占输出。
- **格式**：FLAC、ALAC、WAV、AIFF、MP3、AAC / M4A、OGG。
- **语言**：中文和英文。

## 从源码编译

只有想改代码时才需要这一步。需要 Windows、[Rust](https://rustup.rs) 和 [Tauri 2 的前置环境](https://v2.tauri.app/start/prerequisites/)。运行检查脚本还需要 Node.js。

```powershell
cargo install tauri-cli --version "^2"
cargo tauri build --no-bundle
```

编译好的程序在 `src-tauri/target/release/simple-hifi.exe`。

## 展示用的歌曲

截图里播放的是 [Pixabay Music](https://pixabay.com/music/search/no%20copyright%20music/) 上的三首歌。**本仓库不包含这些歌曲**，也不包含为它们制作的封面和歌词。你可能看到的其他歌单和专辑都是虚构的占位内容。

| 原名 | 作者 | 在 MPDeck 里显示为 | Pixabay 页面上的说明 |
|---|---|---|---|
| [No Copyright Music](https://pixabay.com/music/beats-no-copyright-music-211881/) | Loksii | *Window Seat, 2 A.M.*（专辑 *Quiet Hours*） | 已登记 Content ID |
| [No Copyright Music](https://pixabay.com/music/trap-no-copyright-music-632665/) | StudioKolomna | *Palm Line*（专辑 *Pacific Daylight*） | 已登记 Content ID |
| [No Copyright Music](https://pixabay.com/music/pop-no-copyright-music-581670/) | vibemode | *Kite Weather*（专辑 *Bright Side Up*） | AI 生成 |

**哪些是原作，哪些不是。** 音乐属于上面几位作者，音频没有改动。展示用的歌名、专辑名、封面和歌词都是为 MPDeck 虚构的，不是作者的作品，也不是官方发行，不代表作者或 Pixabay 认可本项目。

**为什么不附带歌曲。** Pixabay 允许免费使用这些音乐，但不允许把音乐单独拿出来分发。把原始 MP3 直接放进仓库可能就属于这种情况。详见[许可摘要](https://pixabay.com/service/license-summary/)和其中链接的完整条款。

**自己试试。**

1. 打开上面的链接，从 Pixabay 下载每首歌。
2. 把文件放进任意文件夹，例如本项目里的 `Showcase songs/`，Git 会忽略这个文件夹。
3. 在 MPDeck 里把该文件夹加入乐库，或直接拖进窗口。

你下载的文件不会带有展示用的歌名、封面和歌词。我们下载时原文件没有歌曲标签，所以 MPDeck 会显示文件名。想自己加，可以编辑歌曲标签，并在每首歌旁边放一个同名的 `.lrc` 文件。

**如果你要发布视频。** “No copyright” 只是歌名的一部分，这些歌仍受 Pixabay 许可约束。登记了 Content ID 的歌曲可能在 YouTube 等网站触发自动版权认领，请先查看该歌曲的 Pixabay 页面。

## 许可证

MPDeck 的代码以 [GPL-3.0](LICENSE)（`GPL-3.0-only`）发布。该许可证不涵盖展示用的歌曲，也不涵盖截图中出现的美术和歌曲素材。
