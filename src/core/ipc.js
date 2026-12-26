const TAURI = window.__TAURI__;
const invoke = TAURI.core.invoke;
const win = TAURI.window.getCurrentWindow();
const app = document.getElementById('app');
