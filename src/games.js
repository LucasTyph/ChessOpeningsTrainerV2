// Your real games: fetch them from Lichess and Chess.com (or read a PGN
// file), and compare each one with your repertoire.
//
// Games are kept on this device only (localStorage), trimmed to the moves
// that matter for the opening. The usernames are settings, so they sync.

import { parseMoveText } from './pgn.js';
import { lichessAuth } from './lichess.js';

const KEY = 'chess-openings-trainer.games';
const MAX_PLIES = 40; // enough for any opening preparation
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

let fetchImpl = (...args) => fetch(...args);
export function _setFetch(f) { fetchImpl = f; }

// ---------- storage ----------

/** { lichess: { user, games }, chesscom: { user, games }, file: { name, games }, checkedAt } */
export function loadGames() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(KEY)); } catch { /* ignore */ }
  const site = (x) => ({ user: x?.user || '', name: x?.name || '', games: Array.isArray(x?.games) ? x.games : [] });
  return { lichess: site(data?.lichess), chesscom: site(data?.chesscom), file: site(data?.file), checkedAt: data?.checkedAt || 0 };
}

let version = 0;
export const getGamesVersion = () => version;

export function saveGames(data) {
  version++;
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; }
}

export const allGames = (data = loadGames()) =>
  [...data.lichess.games, ...data.chesscom.games, ...data.file.games].sort((a, b) => b.date - a.date);

// ---------- fetching ----------

/** A game as stored: { id, site, color, sans, date, opponent, url } */
function makeGame(site, id, color, sans, date, opponent, url) {
  return { id: `${site}:${id}`, site, color, sans: sans.slice(0, MAX_PLIES), date, opponent, url };
}

/** Recent standard games of a Lichess user, newest first, from `since` (ms) on. */
export async function fetchLichessGames(user, { max = 100, since = 0 } = {}) {
  const q = new URLSearchParams({
    max, moves: 'true', tags: 'false', clocks: 'false', evals: 'false', opening: 'false',
    perfType: 'ultraBullet,bullet,blitz,rapid,classical,correspondence',
  });
  if (since) q.set('since', String(since + 1));
  const headers = { Accept: 'application/x-ndjson' };
  const auth = lichessAuth();
  if (auth) headers.Authorization = `Bearer ${auth.token}`; // allows faster downloads
  let res;
  try {
    res = await fetchImpl(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?${q}`, { headers });
  } catch {
    throw new Error('Could not reach Lichess');
  }
  if (res.status === 404) throw new Error(`There is no Lichess player called ${user}`);
  if (res.status === 429) throw new Error('Lichess asked to slow down; try again in a minute');
  if (!res.ok) throw new Error(`Lichess answered ${res.status}`);
  const me = user.toLowerCase();
  const games = [];
  for (const line of (await res.text()).split('\n')) {
    if (!line.trim()) continue;
    let g;
    try { g = JSON.parse(line); } catch { continue; }
    if (g.variant !== 'standard' || g.initialFen || !g.moves) continue;
    const white = g.players?.white?.user?.name || '';
    const black = g.players?.black?.user?.name || '';
    const color = white.toLowerCase() === me ? 'white' : black.toLowerCase() === me ? 'black' : null;
    if (!color) continue;
    games.push(makeGame('lichess', g.id, color, g.moves.split(' '), g.createdAt || g.lastMoveAt || 0,
      (color === 'white' ? black : white) || 'Anonymous', `https://lichess.org/${g.id}${color === 'black' ? '/black' : ''}`));
  }
  return games;
}

/** Recent standard games of a Chess.com user, newest first, from `since` (ms) on. */
export async function fetchChesscomGames(user, { max = 100, since = 0 } = {}) {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games`;
  const get = async (url) => {
    let res;
    try { res = await fetchImpl(url); } catch {
      throw new Error('Chess.com did not answer. It may block requests from web pages; download your games as a PGN file on chess.com and use "Import a PGN file" instead');
    }
    if (res.status === 404) throw new Error(`There is no Chess.com player called ${user}`);
    if (res.status === 429) throw new Error('Chess.com asked to slow down; try again in a minute');
    if (!res.ok) throw new Error(`Chess.com answered ${res.status}`);
    return res.json();
  };
  const { archives = [] } = await get(`${base}/archives`);
  const me = user.toLowerCase();
  const games = [];
  // Newest month first, until enough games or the months are older than `since`.
  for (const url of [...archives].reverse()) {
    const m = url.match(/(\d{4})\/(\d{2})$/);
    if (since && m && Date.UTC(Number(m[1]), Number(m[2]), 1) < since) break;
    const month = await get(url);
    const list = [...(month.games || [])].sort((a, b) => (b.end_time || 0) - (a.end_time || 0));
    for (const g of list) {
      const date = (g.end_time || 0) * 1000;
      if (since && date <= since) continue;
      if (g.rules !== 'chess' || !g.pgn) continue;
      if (g.initial_setup && g.initial_setup !== START_FEN) continue;
      const white = g.white?.username || '';
      const black = g.black?.username || '';
      const color = white.toLowerCase() === me ? 'white' : black.toLowerCase() === me ? 'black' : null;
      if (!color) continue;
      const sans = parseMoveText(movetext(g.pgn)).words;
      games.push(makeGame('chesscom', g.uuid || g.url, color, sans, date, color === 'white' ? black : white, g.url));
      if (games.length >= max) return games;
    }
  }
  return games;
}

const movetext = (pgn) => pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, '');

/**
 * Games from a PGN file. Your colour in each game comes from the White and
 * Black tags matching one of `names` (case does not matter).
 * Returns { games, skipped } (skipped: games where none of the names played,
 * or not from the normal starting position).
 */
export function parsePgnGames(text, names) {
  const me = names.filter(Boolean).map((n) => n.toLowerCase());
  const games = [];
  let skipped = 0;
  const chunks = text.replace(/^﻿/, '').replace(/\r/g, '').split(/\n\s*\n(?=\s*\[)/);
  chunks.forEach((chunk, i) => {
    const tags = {};
    for (const m of chunk.matchAll(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm)) tags[m[1]] = m[2];
    if (!Object.keys(tags).length && !chunk.trim()) return;
    const white = (tags.White || '').toLowerCase();
    const black = (tags.Black || '').toLowerCase();
    const color = me.includes(white) ? 'white' : me.includes(black) ? 'black' : null;
    const variant = (tags.Variant || 'standard').toLowerCase();
    if (!color || (tags.SetUp === '1' && tags.FEN && tags.FEN !== START_FEN) || !['standard', 'chess'].includes(variant)) {
      skipped++;
      return;
    }
    const sans = parseMoveText(movetext(chunk)).words;
    if (!sans.length) { skipped++; return; }
    const date = Date.parse((tags.UTCDate || tags.Date || '').replace(/\./g, '-')) || 0;
    const id = tags.Site && /^https?:/.test(tags.Site) ? tags.Site : `${date}-${i}-${tags.White}-${tags.Black}`;
    games.push(makeGame('file', id, color, sans, date, color === 'white' ? tags.Black : tags.White,
      /^https?:/.test(tags.Site || '') ? tags.Site : ''));
  });
  return { games, skipped };
}

/**
 * Fetch new games for the usernames in `settings` and store them.
 * Returns { added, errors: [{ site, message }] }.
 */
export async function refreshGames(settings) {
  const data = loadGames();
  const max = Math.max(10, Math.min(300, settings.gamesToCheck || 100));
  const errors = [];
  let added = 0;
  const sites = [
    ['lichess', settings.lichessUser, fetchLichessGames],
    ['chesscom', settings.chesscomUser, fetchChesscomGames],
  ];
  for (const [site, user, fetcher] of sites) {
    const name = (user || '').trim();
    if (!name) { data[site] = { user: '', games: [] }; continue; }
    if (data[site].user.toLowerCase() !== name.toLowerCase()) data[site] = { user: name, games: [] };
    const known = data[site].games;
    const since = known.length ? Math.max(...known.map((g) => g.date)) : 0;
    try {
      const fresh = await fetcher(name, { max, since });
      const ids = new Set(known.map((g) => g.id));
      const merged = [...fresh.filter((g) => !ids.has(g.id)), ...known].sort((a, b) => b.date - a.date).slice(0, max);
      added += merged.filter((g) => !ids.has(g.id)).length;
      data[site] = { user: name, games: merged };
    } catch (e) {
      errors.push({ site, message: e.message });
    }
  }
  data.checkedAt = Date.now();
  saveGames(data);
  return { added, errors };
}

// ---------- comparing with the repertoire ----------

/**
 * Follow each game through the repertoire for the colour you played.
 * Returns {
 *   games, inRepertoire (games where you had any repertoire),
 *   kept (games with no forgotten move), depth (average of your moves played from the repertoire),
 *   forgot:    [{ color, sans, played, prepared: [san], nodes, games: [game] }],
 *   surprises: [{ color, sans, san, nodes, games }],   opponent moves not in the tree
 *   unanswered:[{ color, sans, san, played, nodes, games }], opponent moves in the tree with no answer
 * }, each list sorted by number of games, most first. `nodes` are the tree
 * nodes leading to the position; `sans` its moves.
 */
export function analyzeGames(games, trees) {
  const groups = { forgot: new Map(), surprises: new Map(), unanswered: new Map() };
  let inRepertoire = 0;
  let kept = 0;
  let depthSum = 0;

  const add = (kind, key, make, game) => {
    const map = groups[kind];
    if (!map.has(key)) map.set(key, { ...make(), games: [] });
    map.get(key).games.push(game);
  };

  for (const game of games) {
    const tree = trees[game.color];
    if (!tree || !tree.children.length) continue;
    inRepertoire++;
    let node = tree;
    const nodes = [];
    let myMoves = 0;
    let forgot = false;
    for (let ply = 0; ply < game.sans.length; ply++) {
      const san = game.sans[ply];
      const mine = (ply % 2 === 0) === (game.color === 'white');
      const sans = game.sans.slice(0, ply);
      if (!node.children.length) {
        if (mine && nodes.length) {
          // The opponent's last move is in your tree, but you never added an answer.
          const prev = nodes[nodes.length - 1];
          add('unanswered', `${game.color}|${sans.join(' ')}`, () => ({
            color: game.color, sans: sans.slice(0, -1), san: prev.san, nodes: nodes.slice(0, -1), played: san,
          }), game);
        }
        break; // otherwise your line simply ended
      }
      const child = node.children.find((c) => c.san === san);
      if (child) {
        node = child;
        nodes.push(child);
        if (mine) myMoves++;
        continue;
      }
      if (mine) {
        forgot = true;
        add('forgot', `${game.color}|${sans.join(' ')}|${san}`, () => ({
          color: game.color, sans, played: san, prepared: node.children.map((c) => c.san), nodes: nodes.slice(),
        }), game);
      } else {
        add('surprises', `${game.color}|${sans.join(' ')}|${san}`, () => ({
          color: game.color, sans, san, nodes: nodes.slice(),
        }), game);
      }
      break;
    }
    if (!forgot) kept++;
    depthSum += myMoves;
  }

  const sorted = (map) => [...map.values()].sort((a, b) => b.games.length - a.games.length || a.sans.length - b.sans.length);
  return {
    games: games.length,
    inRepertoire,
    kept,
    depth: inRepertoire ? depthSum / inRepertoire : 0,
    forgot: sorted(groups.forgot),
    surprises: sorted(groups.surprises),
    unanswered: sorted(groups.unanswered),
  };
}

/**
 * How often each opponent move without an answer came up in your games, for
 * the Gaps tab: Map of "sans before the move|move" -> number of games.
 */
export function metInGames(color, trees) {
  const report = analyzeGames(allGames().filter((g) => g.color === color), trees);
  const met = new Map();
  for (const s of report.surprises) met.set(`${s.sans.join(' ')}|${s.san}`, s.games.length);
  for (const u of report.unanswered) met.set(`${u.sans.join(' ')}|${u.san}`, u.games.length);
  return met;
}
