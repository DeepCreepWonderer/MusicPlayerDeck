{
  let inner = false, tip = null, timer = 0;
  addEventListener('dragstart', () => { inner = true; }, true);
  for (const type of ['dragend', 'pointerdown', 'pointermove']) addEventListener(type, () => { inner = false; }, true);
  const outside = e => !inner && e.dataTransfer.types.includes('Files');
  const hide = () => { clearTimeout(timer); if (tip) tip.remove(); tip = null; };
  const over = e => {
    if (!outside(e)) return;
    e.preventDefault(); e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    if (!tip) {
      tip = document.body.appendChild(document.createElement('div'));
      tip.className = 'drop-tip'; tip.setAttribute('role', 'status');
    }
    tip.textContent = tr('松开就播放', 'Drop to play');
    clearTimeout(timer); timer = setTimeout(hide, 600);
  };
  addEventListener('dragenter', over, true);
  addEventListener('dragover', over, true);
  addEventListener('dragleave', e => { if (!e.relatedTarget) hide(); }, true);
  addEventListener('drop', e => {
    hide();
    if (!outside(e)) return;
    e.preventDefault(); e.stopPropagation();
    window.chrome.webview.postMessageWithAdditionalObjects('{"cmd":"mpdeck-drop","callback":0,"error":0,"payload":null,"__TAURI_INVOKE_KEY__":""}', e.dataTransfer.files);
  }, true);
}
