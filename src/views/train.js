// Training view: today's overview and the review session itself.

import { Chess } from 'chess.js';
import { state, save, touchTrees, setBusy, recordAnswer } from '../store.js';
import { onNewOrderChange } from '../neworder.js';
import { getDeck, getToday, buildQueue, allowMoreNew, cardKind, introduce, grade, pickLine } from '../srs.js';
import { insertLater } from '../queue.js';
import { lookup, nameForLine, splitName } from '../openings.js';
import { countMoves } from '../tree.js';
import { createBoard } from '../board.js';
import { sfx } from '../sound.js';
import { h, scoresheet, tally, canHover, toast } from '../ui.js';
import { freshen } from '../sync.js';
import { plural, sideName } from '../format.js';
import { sleep } from '../util.js';
import { importPgn } from '../pgn.js';
import { SAMPLE_WHITE, SAMPLE_BLACK } from '../sample.js';

/** Pause between auto-played moves, per Settings > Auto-play speed. */
const AUTOPLAY_MS = { slow: 560, normal: 340, fast: 170 };
const autoplayMs = () => AUTOPLAY_MS[state.settings.speed] || AUTOPLAY_MS.normal;
/** A session left in the background this long is ended on return, so progress from other devices can come in. */
const STALE_MS = 15 * 60000;
const inDays = (n) => (n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);

function openingEl(name) {
  if (!name) return null;
  const { eco, title } = splitName(name);
  return h('div.opening', h('span.eco', eco), title);
}

export function mountTrain(root, { go }) {
  const boardEl = h('div.board');
  const panel = h('div.panel');
  root.append(h('div.layout', h('div.board-wrap', boardEl), panel));
  const board = createBoard(boardEl, { onUserMove });

  // session: { queue, initial, finished, answered, correct, line: { total, clean } | undefined }
  let session = null;
  // cur: the move being asked. `mode` says which kind:
  //   'intro' | 'quiz': one card   { card, chess, names: [before, after] }
  //   'line':  a full line         { line, chess, ply, step, name }
  // and for all: { mode, phase: 'leadin' | 'input' | 'locked' | 'await', failed, done, lastMove, status, answer }
  let cur = null;
  let token = 0; // bumps whenever the current card/screen changes, cancelling pending timers

  /** Your colour in the current card or line. */
  const myColor = () => (cur.mode === 'line' ? cur.line.color : cur.card.color);
  /** The move you are asked to play now. */
  const wanted = () => (cur.mode === 'line' ? cur.line.sans[cur.ply] : cur.card.san);
  const draw = () => (cur.mode === 'line' ? renderLine() : renderCard());

  const onKey = (e) => {
    if (e.target.closest?.('input, textarea, select')) return;
    if (e.key !== ' ' && e.key !== 'Enter') return;
    if (!cur) return;
    e.preventDefault();
    if (cur.phase === 'await') next();
    else if (cur.phase === 'input') reveal();
  };
  document.addEventListener('keydown', onKey);

  // Game data for the order of new moves arrives in the background; keep the overview current.
  let homeFinished = null;
  const offOrder = onNewOrderChange(() => { if (!session && !cur) showHome(homeFinished); });

  let alive = true;
  let hiddenAt = 0;
  const onVisibility = () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (session && hiddenAt && Date.now() - hiddenAt > STALE_MS) {
      showHome();
      toast('Session ended after a long break, to bring in progress from your other devices');
    }
    hiddenAt = 0;
  };
  document.addEventListener('visibilitychange', onVisibility);

  showHome();

  // ---------- overview ----------

  function showHome(finished = null) {
    homeFinished = finished;
    token++;
    session = null;
    cur = null;
    setBusy(false);
    board.setSpeed(180);
    board.arrows([]);
    board.show(new Chess(), { orientation: 'white', movable: false });

    const t = getToday();
    const todo = t.learning.length + t.reviews.length + t.fresh.length;
    panel.replaceChildren();

    if (!t.total) {
      panel.append(
        h('div.eyebrow', 'Welcome'),
        h('h2', 'Your repertoire is empty'),
        h('p.muted', 'Add the lines you want to learn — import a PGN or play the moves on the board — and they will show up here for daily practice.'),
        h('div.stack',
          h('button.btn.primary', { onclick: () => go('repertoire') }, 'Build repertoire'),
          h('button.btn', { onclick: loadSample }, 'Try a sample repertoire'),
        ),
      );
      return;
    }

    if (finished && (finished.initial || finished.line)) {
      const acc = finished.answered ? Math.round((finished.correct / finished.answered) * 100) : null;
      const practised = `${plural(finished.finished, 'move')} practised`;
      panel.append(
        h('div.eyebrow.ok', finished.initial ? 'Session complete' : 'Line complete'),
        h('h2', 'Nicely done'),
        finished.initial ? h('p.muted', acc === null ? `${practised}.` : `${practised} · ${acc}% right first time.`) : '',
        finished.line ? h('p.muted', `Full line: ${finished.line.clean} of ${plural(finished.line.total, 'move')} right first time.`) : '',
      );
    } else {
      panel.append(h('div.eyebrow', 'Today'), h('h2', todo ? 'Ready to train' : 'All caught up'));
    }

    panel.append(h('div.stats',
      stat(t.fresh.length, 'New', 'new'),
      stat(t.learning.length, 'Learning', 'learn'),
      stat(t.reviews.length, 'Review', 'review'),
    ));

    if (todo) {
      panel.append(h('button.btn.primary.big', { onclick: (e) => begin(e, start), autofocus: true }, finished ? 'Keep going' : 'Start training'));
    } else {
      panel.append(h('p.muted',
        t.nextDueIn === null ? 'Nothing is scheduled yet.' : `Next review ${inDays(t.nextDueIn)} (${plural(t.nextDueCount, 'move')}).`));
      if (t.unseenTotal) {
        const n = Math.min(5, t.unseenTotal);
        panel.append(h('button.btn', { onclick: () => { allowMoreNew(n); save(); showHome(); } },
          `Learn ${n} more new ${n === 1 ? 'move' : 'moves'}`));
      }
      if (pickLine()) panel.append(h('button.btn', { onclick: (e) => begin(e, startLineOnly) }, 'Play a full line'));
    }

    panel.append(
      h('div.spacer'),
      h('button.games-link', { onclick: () => go('games') }, 'Your games: how your preparation held up'),
      h('div.footnote',
        h('span', `${plural(t.total, 'move')} to know`),
        h('span.dot', '·'),
        h('span', `${t.unseenTotal} not started`),
        t.unseenCommon === null || !t.unseenTotal ? null : h('span', ` (${t.unseenCommon} in common lines)`),
        h('br'),
        h('span', `White tree ${countMoves(state.trees.white)} · Black tree ${countMoves(state.trees.black)}`),
      ),
    );
  }

  function stat(n, label, kind) {
    return h(`div.stat.${kind}${n ? '' : '.zero'}`, h('div.stat-n', n), h('div.stat-l', label));
  }

  function loadSample() {
    importPgn(SAMPLE_WHITE, state.trees.white);
    importPgn(SAMPLE_BLACK, state.trees.black);
    touchTrees();
    save();
    showHome();
  }

  // ---------- session ----------

  /** Sync first (briefly), so the session is built from up-to-date progress; then run `fn`. */
  let beginning = false;
  async function begin(e, fn) {
    if (beginning) return;
    beginning = true;
    const btn = e?.currentTarget;
    const label = btn?.textContent;
    const slow = setTimeout(() => { if (btn) { btn.disabled = true; btn.textContent = 'Syncing…'; } }, 250);
    try {
      await freshen();
    } finally {
      clearTimeout(slow);
      beginning = false;
    }
    if (!alive || session) return;
    if (btn) { btn.disabled = false; btn.textContent = label; }
    fn();
  }

  function start() {
    const queue = buildQueue();
    if (!queue.length) return showHome();
    session = { queue, initial: queue.length, finished: 0, answered: 0, correct: 0 };
    setBusy(true);
    next();
  }

  async function next() {
    if (!session) return;
    if (!session.queue.length) {
      // Every session ends with one line played through in full.
      const line = session.line ? null : pickLine(state.lastLine);
      return line ? startLine(line) : showHome(session);
    }
    const my = ++token;
    const card = session.queue.shift();
    // Carry on from the board as it is: from here when the next card is
    // further down the same line, or from where the two lines part.
    const shown = cur && cur.done && cur.card.color === card.color ? [...cur.card.path, cur.card.san] : [];
    let from = 0;
    while (from < shown.length && shown[from] === card.path[from]) from++;
    const back = from < shown.length; // moves have to be taken back first
    const chess = new Chess();
    for (const san of card.path.slice(0, from)) chess.move(san);
    const last = chess.history({ verbose: true }).at(-1);
    cur = {
      card, chess,
      mode: cardKind(card) === 'new' ? 'intro' : 'quiz',
      failed: false, phase: 'leadin', lastMove: last ? [last.from, last.to] : null, status: null, answer: null,
      names: [nameForLine(card.path), nameForLine([...card.path, card.san])],
    };
    const n = card.path.length - from;
    const delay = Math.max(85, Math.min(autoplayMs(), 3600 / Math.max(1, n)));
    board.setSpeed(Math.min(180, Math.round(delay * 0.75)));
    board.arrows([]);
    board.show(chess, { orientation: card.color, movable: false, lastMove: cur.lastMove });
    renderCard();

    if (back || !from) await sleep(n ? 280 : 160);
    for (const san of card.path.slice(from)) {
      if (my !== token) return;
      const mv = chess.move(san);
      cur.lastMove = [mv.from, mv.to];
      board.show(chess, { movable: false, lastMove: cur.lastMove });
      await sleep(delay);
    }
    if (my !== token) return;

    board.setSpeed(180);
    askFor(card.san);
    if (cur.mode === 'intro') {
      board.arrows([{ ...cur.answer, brush: 'green' }]);
      cur.status = { kind: 'new', text: `New move — play ${card.san}` };
    }
    renderCard();
  }

  /** Wait for you to play `san` from the current position. */
  function askFor(san) {
    const mv = cur.chess.move(san);
    cur.chess.undo();
    cur.answer = { from: mv.from, to: mv.to };
    cur.phase = 'input';
    board.show(cur.chess, { movable: myColor(), lastMove: cur.lastMove });
  }

  /** "Show answer" / "Show move": draw the arrow; the answer no longer counts as right first time. */
  function reveal() {
    if (!cur || cur.phase !== 'input' || cur.mode === 'intro') return;
    cur.failed = true;
    board.arrows([{ ...cur.answer, brush: 'blue' }]);
    cur.status = { kind: 'bad', text: `The move is ${wanted()} — play it to continue` };
    draw();
  }

  /** Put the board back as it was before a move that was not accepted. */
  function restore() {
    if (!cur) return;
    board.show(cur.chess, { movable: cur.phase === 'input' ? myColor() : false, lastMove: cur.lastMove });
  }

  function onUserMove({ from, to, promotion }) {
    if (!cur || cur.phase !== 'input') return restore();
    let mv;
    try { mv = cur.chess.move({ from, to, promotion }); } catch { return restore(); }
    cur.chess.undo();
    if (mv.san === wanted()) return cur.mode === 'line' ? onLineCorrect(mv) : onCardCorrect(mv);
    const my = token;

    // Another of your repertoire moves from this position: not wrong, just not the one asked.
    const posKey = cur.mode === 'line' ? cur.line.steps[cur.step].posKey : cur.card.posKey;
    if (cur.mode !== 'intro' && !cur.failed && getDeck().alts.get(posKey)?.has(mv.san)) {
      const differs = cur.mode === 'line' ? 'this line continues differently' : 'a different move is wanted here';
      cur.status = { kind: 'info', text: `${mv.san} is in your repertoire too — ${differs}` };
      draw();
      setTimeout(() => { if (my === token) restore(); }, 380);
      return;
    }

    // Wrong: show it, then let you play the right move with an arrow to it.
    cur.phase = 'locked';
    if (cur.mode !== 'intro') cur.failed = true;
    board.flash(to, 'wrong');
    board.shake();
    sfx.wrong();
    cur.status = { kind: 'bad', text: `Not ${mv.san} — the move is ${wanted()}` };
    draw();
    setTimeout(() => {
      if (my !== token) return;
      cur.phase = 'input';
      restore();
      board.arrows([{ ...cur.answer, brush: cur.mode === 'intro' ? 'green' : 'blue' }]);
      draw();
    }, 560);
  }

  /** A right answer first time: flash and sound. */
  function cheer(square) {
    board.flash(square, 'correct');
    sfx.correct();
  }

  function onCardCorrect(mv) {
    const { card } = cur;
    const my = token;
    cur.chess.move(mv.san);
    cur.phase = 'locked';
    cur.lastMove = [mv.from, mv.to];
    board.arrows([]);
    board.show(cur.chess, { movable: false, lastMove: cur.lastMove });

    if (cur.mode === 'intro') {
      introduce(card);
      recordAnswer('n');
      requeue(card, 3);
      cur.status = { kind: 'new', text: 'Got it — you will be asked again in a moment' };
    } else {
      const clean = !cur.failed;
      session.answered++;
      if (clean) {
        session.correct++;
        cheer(mv.to);
      }
      const review = cardKind(card) === 'review';
      recordAnswer(review ? (clean ? 'rr' : 'rw') : (clean ? 'lr' : 'lw'));
      const res = grade(card, clean);
      if (res.again) {
        requeue(card, 3 + (state.srs[card.key].streak || 0) * 2);
        cur.status = clean
          ? { kind: 'ok', text: 'Correct — once more later to lock it in' }
          : { kind: 'bad', text: 'This one will come back shortly' };
      } else {
        session.finished++;
        cur.status = { kind: 'ok', text: `Correct — next review ${inDays(res.ivl)}` };
      }
    }
    save();
    cur.done = true;

    if (card.comment) {
      cur.phase = 'await'; // wait for Continue, so the note can be read
      renderCard();
    } else {
      renderCard();
      setTimeout(() => { if (my === token) next(); }, cur.failed ? 900 : 720);
    }
  }

  function requeue(card, gap) {
    insertLater(session.queue, card, gap);
  }

  /** The counts left in this session, as "4 new · 2 learning · 6 review". */
  function countsEl(counts) {
    return h('div.counts',
      h('span', h('strong', counts.new), 'new'),
      h('span', h('strong', counts.learn), 'learning'),
      h('span', h('strong', counts.review), 'review'));
  }

  /** The "Show answer" button (or Continue), with its key hint. */
  function actionRow(button) {
    return h('div.btn-row', button, canHover() ? h('span.hint-key', 'or press Space') : null);
  }

  function renderCard() {
    const { card } = cur;
    const counts = { new: 0, learn: 0, review: 0 };
    for (const c of session.queue) counts[cardKind(c)]++;
    if (!cur.done) counts[cur.mode === 'intro' ? 'new' : cardKind(card)]++;
    const side = sideName(card.color);
    const shown = cur.done ? [...card.path, card.san] : card.path;
    const kind = cur.mode === 'intro' ? 'New move' : cardKind(card) === 'review' ? 'Review' : 'Learning';
    const action = cur.phase === 'await'
      ? h('button.btn.primary.big', { onclick: next }, 'Continue')
      : cur.mode === 'quiz' && cur.phase !== 'leadin' && !cur.done
        ? h('button.btn.primary.big', { onclick: reveal, disabled: cur.failed }, 'Show answer')
        : null;

    panel.replaceChildren(
      h('div.session-top',
        h('span', kind),
        h('span', `${session.finished} of ${session.initial} done`),
        h('button.btn.ghost.small', { onclick: () => showHome() }, 'End session'),
      ),
      h('div.prompt',
        openingEl(cur.names[cur.done ? 1 : 0]),
        h('h2', cur.phase === 'leadin' ? `Playing as ${side}` : `${side} to play`),
      ),
      scoresheet(shown, { blank: !cur.done, played: cur.done }),
      cur.status ? h(`div.status.${cur.status.kind}`, cur.status.text) : h('div.status.idle', cur.phase === 'leadin' ? ' ' : 'Your move. Play it on the board.'),
      cur.done && card.comment ? h('div.note', card.comment) : '',
      h('div.spacer'),
      action ? actionRow(action) : '',
      tally(session.finished, session.initial),
      countsEl(counts),
    );
  }

  // ---------- full line ----------

  function startLineOnly() {
    session = { queue: [], initial: 0, finished: 0, answered: 0, correct: 0 };
    setBusy(true);
    next();
  }

  function startLine(line) {
    const my = ++token;
    session.line = { total: line.steps.length, clean: 0 };
    state.lastLine = line.id;
    save();
    cur = {
      line, chess: new Chess(), mode: 'line', ply: 0, step: 0,
      failed: false, phase: 'leadin', lastMove: null, status: null, answer: null, name: null,
    };
    board.setSpeed(180);
    board.arrows([]);
    board.show(cur.chess, { orientation: line.color, movable: false });
    renderLine();
    setTimeout(() => { if (my === token) advanceLine(); }, 450);
  }

  function playLineMove(san) {
    const mv = cur.chess.move(san);
    cur.lastMove = [mv.from, mv.to];
    cur.ply++;
    const entry = lookup(cur.chess.fen());
    if (entry && entry.name) cur.name = entry.name;
    board.show(cur.chess, { movable: false, lastMove: cur.lastMove });
    return mv;
  }

  /** Auto-play the opponent's moves until it is your turn or the line ends. */
  async function advanceLine() {
    const my = token;
    const { line } = cur;
    while (cur.ply < line.sans.length) {
      const mine = (cur.ply % 2 === 0) === (line.color === 'white');
      if (mine) {
        cur.failed = false;
        askFor(line.sans[cur.ply]);
        renderLine();
        return;
      }
      cur.phase = 'leadin';
      await sleep(autoplayMs());
      if (my !== token) return;
      playLineMove(line.sans[cur.ply]);
      renderLine();
    }
    cur.phase = 'locked';
    cur.done = true;
    cur.status = { kind: 'ok', text: `${session.line.clean} of ${session.line.total} right first time` };
    renderLine();
    await sleep(1400);
    if (my !== token) return;
    showHome(session);
  }

  function onLineCorrect(mv) {
    const clean = !cur.failed;
    cur.phase = 'locked';
    board.arrows([]);
    playLineMove(mv.san);
    cur.step++;
    cur.status = clean ? { kind: 'ok', text: 'Correct' } : null;
    if (clean) {
      session.line.clean++;
      cheer(mv.to);
    }
    renderLine();
    advanceLine();
  }

  function renderLine() {
    const { line } = cur;
    const total = line.steps.length;
    const side = sideName(line.color);
    panel.replaceChildren(
      h('div.session-top',
        h('span', 'Full line'),
        h('span', cur.done ? 'Done' : `Move ${Math.min(cur.step + 1, total)} of ${total}`),
        h('button.btn.ghost.small', { onclick: () => showHome(session) }, cur.done ? 'Finish' : 'Skip line'),
      ),
      h('div.prompt',
        openingEl(cur.name),
        h('h2', cur.done ? 'Line complete' : cur.phase === 'input' ? `${side} to play` : `Playing as ${side}`),
      ),
      scoresheet(line.sans.slice(0, cur.ply), { blank: cur.phase === 'input' }),
      cur.status ? h(`div.status.${cur.status.kind}`, cur.status.text) : h('div.status.idle', 'Play every one of your moves from memory.'),
      h('div.spacer'),
      cur.phase === 'input' ? actionRow(h('button.btn.primary.big', { onclick: reveal, disabled: cur.failed }, 'Show move')) : '',
      tally(cur.step, total),
      h('div.footnote', 'Extra practice: this line does not change your review schedule.'),
    );
  }

  return () => {
    token++;
    setBusy(false);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVisibility);
    alive = false;
    offOrder();
    board.destroy();
  };
}
