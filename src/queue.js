// The order of the cards in a training session. Moves of the same line come
// one after the other, in the order they are played, so the board can carry
// on from one to the next.

/** True when `b` comes later than `a` in the same line. */
export function leadsTo(a, b) {
  return a.color === b.color && b.path.length > a.path.length
    && b.path[a.path.length] === a.san && a.path.every((san, i) => b.path[i] === san);
}

/**
 * Group the cards into trees: under each card, the cards further down its
 * lines. Returns the cards that have no earlier card here, as
 * { card, children, fresh } where `fresh` is the first place any card of the
 * tree has in the order of new moves (Infinity when it has none).
 */
function toTrees(cards, freshAt) {
  const id = (color, sans) => `${color}:${sans.join(' ')}`;
  const nodes = cards.map((card) => ({ card, children: [], fresh: freshAt.get(card) ?? Infinity }));
  const byLine = new Map(nodes.map((x) => [id(x.card.color, [...x.card.path, x.card.san]), x]));
  /** The nearest earlier card in the same line, if there is one. */
  const parentOf = ({ card }) => {
    for (let n = card.path.length; n > 0; n--) {
      const x = byLine.get(id(card.color, card.path.slice(0, n)));
      if (x) return x;
    }
    return null;
  };
  const roots = [];
  for (const x of nodes) {
    x.parent = parentOf(x);
    (x.parent ? x.parent.children : roots).push(x);
  }
  // Longest lines first, so a card's `fresh` is final before it is passed up.
  for (const { parent, fresh } of [...nodes].sort((m, n) => n.card.path.length - m.card.path.length)) {
    if (parent) parent.fresh = Math.min(parent.fresh, fresh);
  }
  return roots;
}

/** The cards of a tree line by line: each line to its end, then the next branch. */
function flatten(tree, out = []) {
  out.push(tree.card);
  // Branches without new moves first, then in the order of the new moves.
  const rank = (x) => (x.fresh === Infinity ? -1 : x.fresh);
  for (const child of [...tree.children].sort((a, b) => rank(a) - rank(b))) flatten(child, out);
  return out;
}

/**
 * The session's cards in order. Unrelated lines are mixed: lines with a move
 * still being learned come first, then the others in random order, with the
 * lines that have new moves spread through them in the order given.
 * `shuffle(list)` returns the list in random order.
 */
export function arrange({ learning, reviews, fresh }, shuffle) {
  const freshAt = new Map(fresh.map((card, i) => [card, i]));
  const isLearning = new Set(learning);
  const trees = toTrees([...learning, ...reviews, ...fresh], freshAt).map((x) => ({ fresh: x.fresh, cards: flatten(x) }));

  const withNew = trees.filter((x) => x.fresh < Infinity).sort((a, b) => a.fresh - b.fresh);
  const old = shuffle(trees.filter((x) => x.fresh === Infinity));
  const first = old.filter((x) => x.cards.some((c) => isLearning.has(c)));
  const rest = old.filter((x) => !first.includes(x));
  const step = (rest.length + withNew.length) / Math.max(1, withNew.length);
  withNew.forEach((x, i) => rest.splice(Math.min(rest.length, Math.round(i * step)), 0, x));
  return [...first, ...rest].flatMap((x) => x.cards);
}

const REPEAT_GAP = 5; // how many moves of other lines come before a repeat, when there are that many
const LOOK_AHEAD = 12; // how much later a repeat may come to join its own line

/**
 * Put the card just asked back in the queue, to be asked again. First comes
 * the rest of its line, then at least `gap` moves of other lines (or all
 * there are). It never goes into the middle of another line, and joins the
 * repeats of its own line, in order, when they are near.
 */
export function insertLater(queue, card, gap = REPEAT_GAP) {
  let rest = 0;
  while (rest < queue.length && leadsTo(queue[rest - 1] || card, queue[rest])) rest++;
  const start = Math.min(queue.length, rest + gap);
  let at = -1;
  for (let i = start; i <= queue.length; i++) {
    const prev = queue[i - 1];
    const next = queue[i];
    const after = Boolean(prev) && leadsTo(prev, card);
    const before = Boolean(next) && leadsTo(card, next);
    if (prev && next && leadsTo(prev, next) && !(after && before)) continue; // inside a line
    if (at < 0) at = i;
    if (i - start > LOOK_AHEAD) break;
    if (after || before) { at = i; break; }
  }
  queue.splice(at, 0, card);
}
