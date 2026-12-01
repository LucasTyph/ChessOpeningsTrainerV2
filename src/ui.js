// Tiny DOM helpers, modal dialogs and toasts.

/** h('div.a.b', {onclick, title}, ...children) */
export function h(spec, attrs, ...children) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (attrs !== null && attrs !== undefined && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs);
    attrs = null;
  }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  const add = (c) => {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else el.append(c instanceof Node ? c : String(c));
  };
  children.forEach(add);
  return el;
}

/** True on devices with a mouse, where hover effects and key hints make sense. */
export const canHover = () => window.matchMedia?.('(hover: hover)').matches;

/** Calls `fn` when Enter is pressed: use as `onkeydown: onEnter(fn)`. */
export const onEnter = (fn) => (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  fn();
};

/** A row of buttons where one is chosen: `options` is [[value, label], …]. */
export function segmented(options, current, pick) {
  return h('div.seg', options.map(([value, label]) =>
    h(`button.seg-btn${current === value ? '.on' : ''}`, { 'aria-pressed': String(current === value), onclick: () => pick(value) }, label)));
}

/** A drop-down list: `options` is [[value, label], …]. */
export function select(options, current, pick) {
  return h('select.input', { onchange: (e) => pick(e.target.value) },
    options.map(([value, label]) => h('option', { value, selected: current === value }, label)));
}

/**
 * Show a modal. `build(close)` returns the body node. Resolves with whatever
 * close() is called with (undefined when dismissed).
 */
export function modal(title, build) {
  return new Promise((resolve) => {
    const close = (value) => {
      document.removeEventListener('keydown', onKey, true);
      overlay.classList.add('out');
      setTimeout(() => overlay.remove(), 140);
      resolve(value);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      else e.stopPropagation();
    };
    const box = h('div.modal', { role: 'dialog', 'aria-modal': 'true' }, title && h('h3', title), build(close));
    const overlay = h('div.overlay', { onmousedown: (e) => { if (e.target === overlay) close(); } }, box);
    document.addEventListener('keydown', onKey, true);
    document.body.append(overlay);
    const focus = box.querySelector('[autofocus]') || box.querySelector('button');
    if (focus) focus.focus();
  });
}

export function confirmDialog(title, message, { ok = 'Confirm', danger = false } = {}) {
  return modal(title, (close) => h('div',
    h('p.modal-text', message),
    h('div.modal-actions',
      h('button.btn.ghost', { onclick: () => close(false) }, 'Cancel'),
      h(`button.btn${danger ? '.danger' : '.primary'}`, { onclick: () => close(true), autofocus: true }, ok),
    ),
  )).then((v) => !!v);
}

let toastBox = null;
/** Short message at the bottom. `action`: { label, run } adds a button (e.g. Undo). */
export function toast(message, kind = '', action = null) {
  if (!toastBox) { toastBox = h('div.toasts'); document.body.append(toastBox); }
  const hide = () => { el.classList.add('out'); setTimeout(() => el.remove(), 250); };
  const el = h(`div.toast${kind ? '.' + kind : ''}`, message,
    action && h('button.toast-action', { onclick: () => { hide(); action.run(); } }, action.label));
  toastBox.append(el);
  setTimeout(hide, action ? 5000 : 3200);
  return hide;
}

export function download(filename, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Open a file picker and resolve with [{name, text}]. */
export function pickFiles(accept, multiple = false) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, multiple });
    input.addEventListener('change', async () => {
      const out = [];
      for (const f of input.files) out.push({ name: f.name, text: await f.text() });
      resolve(out);
    });
    input.click();
  });
}

/**
 * A score sheet: one row per move number, White and Black columns.
 * `blank` adds the move still to be played as an empty underlined cell;
 * `played` marks the last move as just played.
 */
export function scoresheet(sans, { blank = false, played = false } = {}) {
  const cells = sans.map((san, i) => h(`span${played && i === sans.length - 1 ? '.played' : ''}`, san));
  if (blank) cells.push(h('span.blank', { 'aria-label': 'your move' }));
  const rows = [];
  for (let i = 0; i < Math.max(cells.length, 1); i += 2) {
    rows.push(h('tr', h('td', String(i / 2 + 1)), h('td', cells[i] || null), h('td', cells[i + 1] || null)));
  }
  const body = cells.length ? rows : [h('tr', h('td', { colspan: 3 }, h('span.start', 'Starting position')))];
  const box = h('div.sheet', h('table',
    h('thead', h('tr', h('th', { scope: 'col' }, 'NO.'), h('th', { scope: 'col' }, 'WHITE'), h('th', { scope: 'col' }, 'BLACK'))),
    h('tbody', body)));
  // Keep the latest moves in view when the line is long.
  requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
  return box;
}

/** Progress as tally boxes, or a ruled bar when there are too many to count. */
export function tally(done, total) {
  if (total > 40) return h('div.progress', { 'aria-label': `${done} of ${total} done` }, h('div.progress-bar', { style: `width:${Math.round((done / Math.max(1, total)) * 100)}%` }));
  return h('div.ticks', { 'aria-label': `${done} of ${total} done` },
    Array.from({ length: total }, (_, i) => h(`span.tick${i < done ? '.done' : ''}`)));
}
