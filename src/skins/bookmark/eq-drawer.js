function bkEqBand(v, i) {
  const { topPct, fillTop, fillH } = eqBandGeom(v);
  return `<div class="eq-band-col">
    <div class="eq-band-track" data-vdrag="eq${i}">
      <div class="eq-band-rail"><div class="eq-band-mid"></div><div class="eq-band-fill" data-eq-fill style="top:${fillTop}%;height:${fillH}%"></div><div class="eq-band-knob" data-eq-knob style="top:${topPct}%"></div></div>
    </div>
    <div class="eq-band-freq">${FREQS[i]}</div>
  </div>`;
}
function bkEqCompCard() {
  const prof = S.settings.eqProfile;
  const sub = eqCompSub(prof);
  const trail = prof
    ? `<button type="button" class="btn" data-fk="eq:clear" onclick="event.stopPropagation();A.clearEqProfile()">移除</button>`
    : BK_ICON.folder;
  return `<div class="eq-section-label">${tr('耳机补偿', 'Headphone EQ')}</div>
    <div role="button" tabindex="0" data-fk="eq:import" class="eq-import-card" onclick="A.importEq()"><div style="flex:1;min-width:0"><div class="t" style="color:${S._eqMsg ? 'var(--danger)' : (prof ? 'var(--accent)' : 'inherit')}">${sub}</div></div>${trail}</div>`;
}
function bkEqDrawer() {
  const presets = Object.keys(PRESETS).map(n => `<button type="button" data-fk="eq:preset-${n}" aria-pressed="${S.eqPreset === n}" class="u-btn bk-pill${S.eqPreset === n ? ' on' : ''}" data-preset onclick="A.preset('${n}')">${esc(n)}</button>`).join('');
  const saved = S.eqSaved.map(e => {
    const on = S.eqPreset === 'u:' + e.name;
    return `<span class="eq-saved"><button type="button" translate="no" data-fk="eq:u-${esc(e.name)}" aria-pressed="${on}" class="u-btn bk-pill${on ? ' on' : ''}" data-preset onclick="A.eqUse('${pj(e.name)}')">${esc(e.name)}</button>${on ? `<button type="button" class="u-btn eq-drop" data-eq-drop data-fk="eq:drop" title="${tr('删除这条曲线', 'Delete this curve')}" aria-label="${tr('删除这条曲线', 'Delete this curve')}" onclick="A.eqDrop()">${BK_ICON.close}</button>` : ''}</span>`;
  }).join('');
  const bands = S.eqBands.map((v, i) => bkEqBand(v, i)).join('');
  const balLabel = balanceLabel();
  const rgOpts = [[0, '关闭'], [1, '单曲'], [2, '专辑']];
  return `<div class="bk-drawer-mask c-pmask" onclick="A.closeEq()"></div>
  <div class="bk-drawer c-sidep">
    <div class="bk-drawer-head"><div><div class="bk-drawer-title">音效与均衡器</div></div><button type="button" class="icon-btn" style="border:1px solid var(--paper-border-strong)" data-fk="eq:close" aria-label="关闭" onclick="A.closeEq()">${BK_ICON.close}</button></div>
    <div class="bk-drawer-body scroll-thin" data-keep-scroll="eq">
      <div class="eq-section-label" style="display:flex;justify-content:space-between;align-items:center"><span>${tr('预设', 'Preset')}</span><button type="button" data-fk="eq:save" class="u-btn chip-btn" onclick="A.eqSaveAs()">${tr('保存当前曲线', 'Save current')}</button></div>
      <div class="bk-pillbar" style="flex-wrap:wrap">${presets}</div>
      ${saved ? `<div class="bk-pillbar" style="flex-wrap:wrap" role="group" aria-label="${tr('我的曲线', 'My curves')}">${saved}</div>` : ''}

      <div class="eq-section-label" style="display:flex;justify-content:space-between;align-items:center">
        <span>${tr('均衡器', 'Equalizer')}</span>
        <span style="display:flex;gap:12px;align-items:center">
          <button type="button" data-fk="eq:bypass" aria-pressed="${!!S.eqBypass}" class="u-btn bk-pill${S.eqBypass ? ' on' : ''}" onclick="A.toggleEqBypass()">${S.eqBypass ? '已旁路' : tr('旁路对比', 'Bypass A/B')}</button>
          <button type="button" data-fk="eq:reset" class="u-btn chip-btn" onclick="A.resetEq()" style="cursor:pointer">重置</button>
        </span>
      </div>
      <div class="eq-bands${S.eqBypass ? ' bypassed' : ''}">${bands}</div>

      <div class="eq-section-label" style="display:flex;justify-content:space-between"><span>${tr('声道平衡', 'Balance')}</span><span data-bal-txt style="font-family:var(--font-mono)">${balLabel}</span></div>
      <div class="eq-hrow"><div class="pb-track" data-hdrag="bal" style="flex:1"><div class="fill" data-fill style="width:${S.balance}%"></div></div></div>
      <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--ink-faint)"><span>${tr('左', 'L')}</span><span>${tr('右', 'R')}</span></div>

      <div class="eq-section-label">响度均衡</div>
      ${bkSelectField(S.settings.replaygain, rgOpts, 'A.setReplayGain(this.value)')}

      ${bkEqCompCard()}
    </div>
  </div>`;
}
Bus.on('eq', i => {
  const { topPct, fillTop, fillH } = eqBandGeom(S.eqBands[i]);
  Drawers.host.querySelectorAll(`[data-vdrag="eq${i}"] [data-eq-fill]`).forEach(e => { e.style.top = fillTop + '%'; e.style.height = fillH + '%'; });
  Drawers.host.querySelectorAll(`[data-vdrag="eq${i}"] [data-eq-knob]`).forEach(e => { e.style.top = topPct + '%'; });
  Drawers.host.querySelector('[data-eq-drop]')?.remove();
  Drawers.host.querySelectorAll('[data-preset]').forEach(e => { e.classList.remove('on'); e.setAttribute('aria-pressed', 'false'); });
});
Bus.on('balance', () => {
  Drawers.host.querySelectorAll('[data-hdrag="bal"] [data-fill]').forEach(e => { e.style.width = S.balance + '%'; });
  Drawers.host.querySelectorAll('[data-bal-txt]').forEach(e => { e.textContent = balanceLabel(); translateDom(e); });
});
