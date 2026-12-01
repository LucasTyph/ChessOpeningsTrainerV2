// Stats screen: streaks, a training calendar, accuracy, upcoming reviews,
// repertoire progress, most-missed moves and a summary of your games.

import { state, today, dayToDate } from '../store.js';
import { getDeck, moveState } from '../srs.js';
import { dayTotals, streaks, calendar, weeklyAccuracy, forecast, progressByColor, mostMissed } from '../stats.js';
import { allGames, analyzeGames } from '../games.js';
import { h } from '../ui.js';
import { moveLabel, plural, formatLine, sideName, STAGE_LABELS } from '../format.js';
import { resolvedTheme } from '../theme.js';

const SVG = 'http://www.w3.org/2000/svg';
// Chart colours per theme, checked with the dataviz palette validator against
// each theme's page colour: a sepia ramp for amounts and progress (more = more
// ink), and categorical blue/orange for the two accuracy series.
const PALETTES = {
  light: {
    ramp: ['#c9a56d', '#a8834a', '#86652f', '#62481d', '#3e2c10'],
    progress: { new: '#c9a56d', learn: '#a8834a', young: '#6f5226', mature: '#3e2c10' },
    review: '#2a78d6',
    learn: '#eb6834',
    inkOn: { '#c9a56d': '#1d1b18', '#a8834a': '#1d1b18', '#6f5226': '#f4f1ea', '#3e2c10': '#f4f1ea' },
  },
  dark: {
    ramp: ['#6b5230', '#8c6d3f', '#b08d55', '#d1b07a', '#ecd5a8'],
    progress: { new: '#6b5230', learn: '#9a7a47', young: '#c9a76f', mature: '#ecd5a8' },
    review: '#3987e5',
    learn: '#d95926',
    inkOn: { '#6b5230': '#f3ead8', '#9a7a47': '#1a1815', '#c9a76f': '#1a1815', '#ecd5a8': '#1a1815' },
  },
};
// The palette of the theme showing when the screen was drawn (set by mountStats).
let pal = PALETTES.light;
const series = (key) => (key === 'review' ? { color: pal.review, name: 'Reviews' } : { color: pal.learn, name: 'Learning' });
const STAGES = ['new', 'learn', 'young', 'mature'];

const fmtDate = (day, opts = { day: 'numeric', month: 'short' }) => dayToDate(day).toLocaleDateString(undefined, opts);
const LONG_DATE = { weekday: 'short', day: 'numeric', month: 'short' };

/** An SVG element; string children become text. */
function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  for (const c of children) if (c !== null && c !== undefined) el.append(c);
  return el;
}

// One tooltip for the whole screen. h() adds text as text, never as HTML.
let tip = null;
function showTip(x, y, rows) {
  if (!tip) { tip = h('div.viz-tip', { role: 'status' }); document.body.append(tip); }
  tip.replaceChildren(...rows.map((r) => h('div.viz-tip-row',
    r.color ? h('span.viz-key', { style: `background:${r.color}` }) : null,
    h('strong', r.value),
    h('span', r.label || ''))));
  tip.hidden = false;
  const pad = 14;
  const w = tip.offsetWidth;
  const hgt = tip.offsetHeight;
  tip.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, x + pad))}px`;
  tip.style.top = `${Math.max(8, y - hgt - pad < 8 ? y + pad : y - hgt - pad)}px`;
}
const hideTip = () => { if (tip) tip.hidden = true; };

/** Show the tooltip `rows()` while the pointer is over `el` (or after a tap). */
function withTip(el, rows) {
  const show = (e) => showTip(e.clientX, e.clientY, rows());
  el.addEventListener('pointermove', show);
  el.addEventListener('pointerdown', show);
  el.addEventListener('pointerleave', hideTip);
  return el;
}

/** A card with a title, the chart, and a Table toggle that swaps in the same numbers as a table. */
function chartCard(title, note, drawChart, table) {
  let asTable = false;
  const body = h('div.chart-body');
  const toggle = h('button.btn.ghost.small', { 'aria-pressed': 'false' }, 'Table');
  const draw = () => {
    hideTip();
    body.replaceChildren(asTable ? table() : drawChart(body));
    toggle.textContent = asTable ? 'Chart' : 'Table';
    toggle.setAttribute('aria-pressed', String(asTable));
  };
  toggle.addEventListener('click', () => { asTable = !asTable; draw(); });
  const card = h('section.card.chart-card',
    h('div.chart-head', h('div', h('h3', title), note ? h('div.set-hint', note) : null), toggle),
    body);
  return { card, draw: () => { if (!asTable) draw(); }, init: draw };
}

function tableEl(head, rows) {
  return h('div.table-wrap', h('table.data-table',
    h('thead', h('tr', head.map((c) => h('th', c)))),
    h('tbody', rows.map((r) => h('tr', r.map((c) => h('td', c)))))));
}

// ---------- charts ----------

function drawCalendar(totals, t) {
  const cal = calendar(totals, t, 26);
  const grid = h('div.cal', { role: 'img', 'aria-label': `Training calendar for the last 26 weeks; most in one day: ${cal.max}` });
  const months = h('div.cal-months');
  let lastMonth = null;
  cal.columns.forEach((col, i) => {
    const first = col.find(Boolean);
    const m = first ? dayToDate(first.day).getMonth() : null;
    const label = h('span');
    if (m !== null && m !== lastMonth && (i > 0 || col[0])) label.textContent = fmtDate(first.day, { month: 'short' });
    lastMonth = m;
    months.append(label);
  });
  for (const col of cal.columns) {
    for (const cell of col) {
      if (!cell) { grid.append(h('span.cal-cell.future')); continue; }
      const el = h(`span.cal-cell.l${cell.level}`, cell.level ? { style: `background:${pal.ramp[cell.level - 1]}` } : null);
      grid.append(withTip(el, () => [{ value: cell.total ? plural(cell.total, 'answer') : 'No training', label: fmtDate(cell.day, LONG_DATE) }]));
    }
  }
  const legend = h('div.cal-legend', h('span', 'Less'),
    h('span.cal-cell.l0'), ...pal.ramp.map((c) => h('span.cal-cell', { style: `background:${c}` })), h('span', 'More'));
  return h('div.cal-wrap', months, grid, legend);
}

function niceMax(v) {
  if (v <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * pow >= v) return m * pow;
  return 10 * pow;
}

function drawAccuracy(rows, container) {
  const W = Math.max(280, container.clientWidth || 600);
  const H = 190;
  const m = { l: 40, r: 78, t: 12, b: 26 };
  const pw = W - m.l - m.r;
  const ph = H - m.t - m.b;
  const step = rows.length > 1 ? pw / (rows.length - 1) : 0;
  const x = (i) => m.l + i * step;
  const y = (v) => m.t + ph * (1 - v);
  const root = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img',
    'aria-label': 'Share of answers right first time, per week, for reviews and for moves being learned' });

  for (const v of [0, 0.5, 1]) {
    root.append(svg('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: v === 0 ? 'axis' : 'grid' }));
    root.append(svg('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'tick' }, `${v * 100}%`));
  }
  const xTicks = pw >= 360 ? [0, Math.floor((rows.length - 1) / 2), rows.length - 1] : [0, rows.length - 1];
  xTicks.forEach((i, k) => {
    const last = k === xTicks.length - 1;
    root.append(svg('text', { x: x(i), y: H - 6, 'text-anchor': k === 0 ? 'start' : last ? 'end' : 'middle', class: 'tick' },
      last ? 'This week' : fmtDate(rows[i].start)));
  });

  const ends = [];
  for (const key of ['review', 'learn']) {
    const { color } = series(key);
    const pts = rows.map((r, i) => (r[key].total ? { i, v: r[key].right / r[key].total } : null));
    let d = '';
    pts.forEach((p, i) => { if (p) d += `${d && pts[i - 1] ? 'L' : 'M'}${x(p.i)},${y(p.v)}`; });
    root.append(svg('path', { d, class: 'series-line', stroke: color }));
    pts.forEach((p, i) => {
      if (!p) return;
      const alone = !pts[i - 1] && !pts[i + 1];
      const last = pts.slice(i + 1).every((q) => !q);
      if (alone || last) root.append(svg('circle', { cx: x(p.i), cy: y(p.v), r: 4, fill: color, class: 'dot' }));
      if (last) ends.push({ key, v: p.v, i: p.i });
    });
  }
  // Direct labels at the line ends, unless they would collide (the legend still names them).
  const collide = ends.length === 2 && Math.abs(y(ends[0].v) - y(ends[1].v)) < 16;
  if (!collide) {
    for (const e of ends) {
      root.append(svg('text', { x: x(e.i) + 10, y: y(e.v) + 4, class: 'end-label' }, `${series(e.key).name} ${Math.round(e.v * 100)}%`));
    }
  }

  // Crosshair + tooltip: snaps to the nearest week.
  const cross = svg('line', { y1: m.t, y2: m.t + ph, class: 'crosshair', visibility: 'hidden' });
  root.append(cross);
  const hit = svg('rect', { x: m.l - step / 2, y: m.t, width: pw + step, height: ph, fill: 'transparent', class: 'hit' });
  const move = (e) => {
    const box = root.getBoundingClientRect();
    const i = Math.max(0, Math.min(rows.length - 1, Math.round((e.clientX - box.left - m.l) / (step || 1))));
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
    const r = rows[i];
    showTip(e.clientX, e.clientY, [
      { value: i === rows.length - 1 ? 'This week' : `Week of ${fmtDate(r.start)}` },
      ...['review', 'learn'].map((k) => ({
        color: series(k).color,
        value: r[k].total ? `${Math.round((r[k].right / r[k].total) * 100)}%` : '–',
        label: `${series(k).name} (${plural(r[k].total, 'answer')})`,
      })),
    ]);
  };
  hit.addEventListener('pointermove', move);
  hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); hideTip(); });
  root.append(hit);

  const legend = h('div.legend.chart-legend', ['review', 'learn'].map((k) =>
    h('span.legend-item', h('span.line-key', { style: `background:${series(k).color}` }), series(k).name)));
  return h('div', legend, root);
}

function drawForecast(counts, t, container) {
  const W = Math.max(280, container.clientWidth || 600);
  const H = 170;
  const m = { l: 34, r: 8, t: 18, b: 26 };
  const pw = W - m.l - m.r;
  const ph = H - m.t - m.b;
  const top = niceMax(Math.max(...counts));
  const band = pw / counts.length;
  const bw = Math.min(24, Math.max(2, band - 2));
  const y = (v) => m.t + ph * (1 - v / top);
  const root = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img',
    'aria-label': `Moves due each day for the next ${counts.length} days; ${counts[0]} today` });
  for (const v of [0, top / 2, top]) {
    root.append(svg('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: v === 0 ? 'axis' : 'grid' }));
    root.append(svg('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'tick' }, String(v)));
  }
  const peak = counts.indexOf(Math.max(...counts));
  counts.forEach((n, i) => {
    const cx = m.l + band * i + band / 2;
    const x0 = cx - bw / 2;
    if (n > 0) {
      const y0 = y(n);
      const hgt = m.t + ph - y0;
      const r = Math.min(4, hgt, bw / 2);
      const d = `M${x0},${m.t + ph}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + bw - r}Q${x0 + bw},${y0} ${x0 + bw},${y0 + r}V${m.t + ph}Z`;
      root.append(svg('path', { d, fill: pal.ramp[2], class: 'bar' }));
    }
    if (i === peak && n > 0) {
      root.append(svg('text', { x: cx, y: y(n) - 5, 'text-anchor': 'middle', class: 'value-label' }, String(n)));
    }
    if (i % 7 === 0) {
      root.append(svg('text', { x: i === 0 ? m.l : cx, y: H - 6, 'text-anchor': i === 0 ? 'start' : 'middle', class: 'tick' },
        i === 0 ? 'Today' : fmtDate(t + i)));
    }
    const hit = svg('rect', { x: m.l + band * i, y: m.t, width: band, height: ph, fill: 'transparent', class: 'hit' });
    root.append(withTip(hit, () => [{
      value: plural(n, 'move'), label: i === 0 ? 'today (and overdue)' : fmtDate(t + i, LONG_DATE),
    }]));
  });
  return root;
}

function progressBar(color, counts) {
  const total = STAGES.reduce((sum, k) => sum + counts[k], 0);
  const name = sideName(color);
  const bar = h('div.seg-bar', { role: 'img', 'aria-label': `${name}: ${STAGES.map((k) => `${counts[k]} ${STAGE_LABELS[k].toLowerCase()}`).join(', ')}` });
  for (const k of STAGES) {
    if (!counts[k]) continue;
    const share = counts[k] / total;
    const fill = pal.progress[k];
    // The count goes inside only where it fits; the tooltip and table always have it.
    const block = h('span.seg-part', { style: `flex:${counts[k]};background:${fill};color:${pal.inkOn[fill]}` },
      share * 100 >= 9 ? String(counts[k]) : '');
    bar.append(withTip(block, () => [{ color: fill, value: `${counts[k]} (${Math.round(share * 100)}%)`, label: `${STAGE_LABELS[k]}, ${name}` }]));
  }
  return h('div.prog-row', h('div.prog-name', h(`span.side-chip.small.${color}`), name, h('span.muted', ` · ${plural(total, 'move')}`)),
    total ? bar : h('div.muted', 'No moves yet'));
}

// ---------- screen ----------

export function mountStats(root, { go }) {
  pal = PALETTES[resolvedTheme()] || PALETTES.light;
  const page = h('div.settings.stats-page');
  root.append(page);
  const t = today();
  const totals = dayTotals(state.history);
  const { current, best } = streaks(totals, t);
  let answers30 = 0;
  let right30 = 0;
  let graded30 = 0;
  for (let d = t - 29; d <= t; d++) {
    const x = totals.get(d);
    if (!x) continue;
    answers30 += x.total;
    right30 += x.lr + x.rr;
    graded30 += x.lr + x.lw + x.rr + x.rw;
  }

  const tiles = h('div.stats.kpis',
    h('div.stat', h('div.stat-n', current), h('div.stat-l', `${current === 1 ? 'Day' : 'Days'} in a row`)),
    h('div.stat', h('div.stat-n', best), h('div.stat-l', 'Best streak')),
    h('div.stat', h('div.stat-n', answers30.toLocaleString()), h('div.stat-l', 'Answers, 30 days')),
    h('div.stat', h('div.stat-n', graded30 ? `${Math.round((right30 / graded30) * 100)}%` : '–'), h('div.stat-l', 'Right first time')));

  const charts = [];

  const calCard = chartCard('Training calendar', 'Answers per day over the last 26 weeks.',
    () => drawCalendar(totals, t),
    () => {
      const rows = weeklyAccuracy(totals, t, 26).reverse().map((w) => {
        let n = 0;
        for (let d = w.start; d < w.start + 7; d++) n += totals.get(d)?.total || 0;
        return [`Week of ${fmtDate(w.start)}`, n.toLocaleString()];
      });
      return tableEl(['Week', 'Answers'], rows);
    });
  charts.push(calCard);

  const acc = weeklyAccuracy(totals, t, 12);
  const accCard = chartCard('Right first time', 'Per week, for moves you are learning and for reviews.',
    (body) => drawAccuracy(acc, body),
    () => tableEl(['Week', 'Reviews', 'Learning'], [...acc].reverse().map((r, i) => [
      i === 0 ? 'This week' : `Week of ${fmtDate(r.start)}`,
      ...['review', 'learn'].map((k) => (r[k].total ? `${Math.round((r[k].right / r[k].total) * 100)}% of ${r[k].total}` : '–')),
    ])));
  charts.push(accCard);

  const due = forecast(state.srs, t, 30);
  const dueCard = chartCard('Coming up', `${plural(due.slice(0, 7).reduce((a, b) => a + b, 0), 'review')} in the next 7 days. New moves are not included.`,
    (body) => drawForecast(due, t, body),
    () => tableEl(['Day', 'Moves due'], due.map((n, i) => [i === 0 ? 'Today (and overdue)' : fmtDate(t + i, LONG_DATE), String(n)]).filter((r) => r[1] !== '0')));
  charts.push(dueCard);

  const deck = getDeck();
  const prog = progressByColor(deck.cards, moveState);
  const progCard = h('section.card.chart-card',
    h('div.chart-head', h('div', h('h3', 'Repertoire'), h('div.set-hint', 'Where your moves stand. Mature: reviewed at intervals of three weeks or more.'))),
    progressBar('white', prog.white),
    progressBar('black', prog.black),
    h('div.legend.chart-legend', STAGES.map((k) =>
      h('span.legend-item', h('span.swatch', { style: `background:${pal.progress[k]}` }), STAGE_LABELS[k]))));

  const missed = mostMissed(state.srs, deck.cards, 8);
  const missedCard = h('section.card.chart-card',
    h('div.chart-head', h('div', h('h3', 'Most missed'), h('div.set-hint', 'Moves you forgot most often after learning them. Tap one to see it in the repertoire.'))),
    missed.length
      ? h('div.missed', missed.map(({ card, lapses }) => h('button.gap', {
        onclick: () => go('repertoire', { color: card.color, sans: card.path, san: null }),
      }, h('div.gap-top', h(`span.side-chip.small.${card.color}`), h('span.gap-move', moveLabel(card.san, card.path.length)),
        h('span.gap-weight.muted-weight', `${lapses} ${lapses === 1 ? 'miss' : 'misses'}`)),
      h('div.gap-line', card.path.length ? `after ${formatLine(card.path)}` : 'first move'))))
      : h('p.muted', 'No move forgotten yet.'));

  // Your games, if they have been checked.
  const games = allGames();
  let gamesNote = 'Compare your recent Lichess or Chess.com games with your repertoire.';
  if (games.length) {
    const r = analyzeGames(games, state.trees);
    const kept = r.inRepertoire ? Math.round((r.kept / r.inRepertoire) * 100) : 0;
    gamesNote = `${plural(r.inRepertoire, 'game')} checked: you kept to your preparation in ${kept}%, playing ${r.depth.toFixed(1)} moves from it on average. ${plural(r.forgot.length, 'place')} where you forgot it, ${plural(r.surprises.length, 'surprise')}.`;
  }
  const gamesCard = h('section.card.chart-card',
    h('div.chart-head', h('div', h('h3', 'Your games'), h('div.set-hint', gamesNote)),
      h('button.btn.small', { onclick: () => go('games') }, games.length ? 'Open' : 'Check')));

  const empty = !totals.size
    ? h('p.muted.stats-empty', 'Your calendar, streak and accuracy fill in as you train; answers are counted from now on.')
    : null;

  page.append(...[h('h2', 'Statistics'), tiles, empty, calCard.card, accCard.card, dueCard.card, progCard, missedCard, gamesCard].filter(Boolean));
  for (const c of charts) c.init();

  // Redraw the charts at the new width when the window changes size.
  let width = page.clientWidth;
  const ro = new ResizeObserver(() => {
    if (Math.abs(page.clientWidth - width) < 8) return;
    width = page.clientWidth;
    for (const c of charts) c.draw();
  });
  ro.observe(page);

  return () => { ro.disconnect(); hideTip(); };
}
