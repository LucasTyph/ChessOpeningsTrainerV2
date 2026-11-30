// Mergeable state. Every item (a move in a tree, a review card, the settings)
// records when it last changed in state.meta.t, and deleted items leave a
// marker with the deletion time in state.meta.dead. Two copies of the state
// are merged item by item: the most recent change wins.
//
// Item ids:  n:<color>|<san san ...>   a move, by its path from the start
//            c:<card key>              a review card
//            settings                  the settings as a whole

/** Map of item id -> { fp: fingerprint string, ...data needed to rebuild }. */
export function snapshot(s) {
  const out = new Map();
  for (const color of ['white', 'black']) {
    const walk = (node, sans) => {
      node.children.forEach((child, i) => {
        const p = [...sans, child.san];
        out.set(`n:${color}|${p.join(' ')}`, {
          fp: `${i}|${child.comment || ''}`,
          color, sans: p, i, comment: child.comment,
        });
        walk(child, p);
      });
    };
    walk(s.trees[color], []);
  }
  for (const [key, card] of Object.entries(s.srs)) {
    out.set(`c:${key}`, { fp: stable(card), key, card });
  }
  out.set('settings', { fp: stable(s.settings), settings: s.settings });
  return out;
}

/** Record in `meta` what changed between two snapshots. */
export function stampChanges(meta, before, after, now = Date.now()) {
  let changed = false;
  for (const [id, item] of after) {
    const old = before.get(id);
    if (old && old.fp === item.fp) continue;
    meta.t[id] = now;
    delete meta.dead[id];
    changed = true;
  }
  for (const id of before.keys()) {
    if (after.has(id)) continue;
    meta.dead[id] = now;
    delete meta.t[id];
    changed = true;
  }
  return changed;
}

/**
 * Merge two full states (local first). Pure: neither input is modified.
 * On a tie the local copy wins, and a live item beats a deletion.
 */
export function merge(local, remote) {
  if (!remote) return clone(local);
  const A = snapshot(local);
  const B = snapshot(remote);
  const ma = metaOf(local);
  const mb = metaOf(remote);
  const ids = new Set([...A.keys(), ...B.keys(), ...Object.keys(ma.dead), ...Object.keys(mb.dead)]);

  const meta = { t: {}, dead: {} };
  const alive = new Map(); // id -> item

  for (const id of ids) {
    const options = [];
    if (A.has(id)) options.push({ item: A.get(id), at: ma.t[id] || 0, rank: 3 });
    if (B.has(id)) options.push({ item: B.get(id), at: mb.t[id] || 0, rank: 2 });
    if (id in ma.dead) options.push({ dead: true, at: ma.dead[id], rank: 1 });
    if (id in mb.dead) options.push({ dead: true, at: mb.dead[id], rank: 0 });
    options.sort((x, y) => y.at - x.at || y.rank - x.rank);
    const win = options[0];
    if (win.dead) meta.dead[id] = win.at;
    else {
      alive.set(id, win.item);
      if (win.at) meta.t[id] = win.at;
    }
  }

  // A move that survives keeps the moves leading to it, even if one side
  // deleted them earlier.
  for (const [id, item] of [...alive]) {
    if (!id.startsWith('n:')) continue;
    for (let k = item.sans.length - 1; k > 0; k--) {
      const pid = `n:${item.color}|${item.sans.slice(0, k).join(' ')}`;
      if (alive.has(pid)) break;
      alive.set(pid, A.get(pid) || B.get(pid));
      delete meta.dead[pid];
      meta.t[pid] = meta.t[id] || 0;
    }
  }

  const trees = { white: { children: [] }, black: { children: [] } };
  const nodes = [...alive.entries()].filter(([id]) => id.startsWith('n:'))
    .sort((x, y) => x[1].sans.length - y[1].sans.length);
  const byId = new Map();
  for (const [id, item] of nodes) {
    const parentId = item.sans.length > 1 ? `n:${item.color}|${item.sans.slice(0, -1).join(' ')}` : null;
    const parent = parentId ? byId.get(parentId) : trees[item.color];
    const node = { san: item.sans[item.sans.length - 1], children: [] };
    if (item.comment) node.comment = item.comment;
    node._i = item.i;
    parent.children.push(node);
    byId.set(id, node);
  }
  const order = (node) => {
    node.children.sort((x, y) => x._i - y._i || (x.san < y.san ? -1 : x.san > y.san ? 1 : 0));
    for (const c of node.children) { delete c._i; order(c); }
  };
  order(trees.white);
  order(trees.black);

  const srs = {};
  for (const [id, item] of alive) if (id.startsWith('c:')) srs[item.key] = clone(item.card);

  const settings = clone((alive.get('settings') || A.get('settings')).settings);

  const da = local.daily || {};
  const db = remote.daily || {};
  let daily;
  if ((da.day || 0) === (db.day || 0)) {
    daily = { day: da.day || 0, newCount: Math.max(da.newCount || 0, db.newCount || 0), extra: Math.max(da.extra || 0, db.extra || 0) };
  } else daily = clone((da.day || 0) > (db.day || 0) ? da : db);

  return {
    version: local.version,
    trees, srs, settings, daily,
    lastLine: local.lastLine || '',
    meta,
    history: mergeHistory(local.history, remote.history),
  };
}

/**
 * Answer counts per day and device. Each device only ever raises its own
 * counters, so the larger value of each is the newer one; devices are kept
 * apart and added up when shown.
 */
export function mergeHistory(a = {}, b = {}) {
  const out = clone(a || {});
  for (const [day, devices] of Object.entries(b || {})) {
    const into = (out[day] ||= {});
    for (const [device, counts] of Object.entries(devices || {})) {
      const mine = (into[device] ||= {});
      for (const [k, v] of Object.entries(counts || {})) mine[k] = Math.max(mine[k] || 0, Number(v) || 0);
    }
  }
  return out;
}

function metaOf(s) {
  const m = s.meta || {};
  return { t: m.t || {}, dead: m.dead || {} };
}

const clone = (x) => JSON.parse(JSON.stringify(x));

/** JSON with sorted object keys, so equal data gives an equal string. */
export function stable(x) {
  if (Array.isArray(x)) return `[${x.map(stable).join(',')}]`;
  if (x && typeof x === 'object') {
    return `{${Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable(x[k])}`).join(',')}}`;
  }
  return JSON.stringify(x);
}
