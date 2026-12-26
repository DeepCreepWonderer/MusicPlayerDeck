function cShell(cls, attrs, inner) {
  return `<div class="${cls} c-shell"${attrs}><div class="c-field" aria-hidden="true"></div>${inner}</div>`;
}
