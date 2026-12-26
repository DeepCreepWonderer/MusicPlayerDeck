function dragActive() {
  return (typeof dragItem !== 'undefined' && !!dragItem) || rordActive();
}
let _pollSkip = 0;
let _badRun = 0;
function openFailed(t) {
  const note = msg => (S.mini ? miniToast(msg, true) : flashNote(msg));
  if (++_badRun >= 3) {
    _badRun = 0;
    spinPlaying(false); patchState('play-state');
    note(tr('连续 3 首无法播放，已停止', 'Stopped: 3 tracks in a row could not be played'));
    return;
  }
  const name = t ? t.title || t.path : '';
  note(tr('无法播放：', 'Cannot play: ') + name);
  if (S.playing) next(true); else render();
}
async function poll() {
  if (S.current < 0 || S._restorePending) return;
  if (!S.playing && !S.mini && performance.now() - (S._toggleAt || 0) > 800 && ++_pollSkip % 4) return;
  try {
    const t0 = performance.now(), p0 = posNow();
    const st = await invoke('status');
    if (!st) return;
    if (st.exclusive !== S.outInfo.exclusive || st.bit_perfect !== S.outInfo.bitPerfect || st.out_desc !== S.outInfo.desc) {
      S.outInfo = { exclusive: !!st.exclusive, bitPerfect: !!st.bit_perfect, desc: st.out_desc || '' };
      if (S.view === 'settings' && !S.mini) patchState('switch');
      else if (S.mini || S.view === 'now') render();
    }
    if (st.play_seq !== gaplessSt.playSent) return;
    const c = cur();
    if (st.open_failed) {
      if (!S._ending) { S._ending = true; openFailed(c); }
      else if (S.playing) { spinPlaying(false); patchState('play-state'); }
      return;
    }
    if (st.playing) { _badRun = 0; if (st.pos_ms >= 500) countPlay(); }
    if (st.play_seq === gaplessSt.playSent && st.gapless_seq !== gaplessSt.gseq) {
      gaplessSt.gseq = st.gapless_seq;
      if (st.path) { adoptGapless(st.path, st.playing); return; }
    }
    if (c && st.path && st.path !== c.path) return;
    if (t0 < (S._toggleAt || 0) + 400 && st.playing !== S.playing) return;
    if (st.dur_ms > 0) S.dur = st.dur_ms;
    if (!S._ending && t0 >= (S._seekAt || 0) + 400) {
      S.pos = st.pos_ms;
      const lead = S._posPlaying && S._posTime != null ? p0 - st.pos_ms : 0;
      if (!st.playing || !S._posPlaying || lead < -150 || lead > 3000) { S._posBase = st.pos_ms; S._posTime = t0; }
      else if (lead > 150) { const now = performance.now(); S._posBase = posNow(); S._posTime = now + lead; }
      S._posPlaying = st.playing;
    }
    updateProgress();
    if (S.playing && S.dur > 0 && !st.playing && st.pos_ms >= S.dur - 400 && !S._ending) { S._ending = true; next(true); return; }
    if (st.playing !== S.playing && !S._ending && !dragActive()) { spinPlaying(st.playing); patchState('play-state'); }
    syncNextIfChanged();
  } catch (e) { }
}
