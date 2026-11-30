# Plan: repertoire explorer, real gap finding, and other improvements

Status: plan only. Everything here must work on the computer and on the
phone (installed app), and in the downloaded single file where possible.

## Where things stand

The Repertoire screen can already add moves: playing a move on the board
adds it to the tree. Its **Gaps** tab finds missing replies, but from the
built-in opening book, which only knows named openings, not how often a move
is actually played. Two problems follow:

- Adding moves is easy to miss: nothing on screen says the board is for
  editing, and there is no list of candidate moves to pick from.
- The gaps are ranked by how many named lines follow a move, a weak stand-in
  for how often you will meet it.

## Part 1: an explorer in the Repertoire screen

### 1.1 The moves panel

For the position on the board, a list of moves under a new **Explore** tab
(next to Moves and Gaps), one row per move:

| Move | Games | Share | Result | In repertoire |
| --- | --- | --- | --- | --- |
| Nf3 | 1.2M | 54% | white/draw/black bar | ● (your main line) |
| Nc3 | 310k | 14% | … | + add |

- Rows come from the game database (1.3), merged with the moves already in
  your tree, so your own rare moves still show.
- Tapping a row plays it on the board; **+** adds it to the repertoire
  without moving there. Your moves and the opponent's are labelled, and the
  moves you have no answer to are marked.
- The board keeps working as now: drag or tap a piece to add a move.
- A short line above the board says what mode you are in: "Adding to your
  White repertoire: play a move or pick one below".

Phone: the panel sits under the board as a tab, like the move tree today;
rows are full-width tap targets.

### 1.2 Typing lines

A **Add moves** box: type or paste `1. e4 e5 2. Nf3 Nc6` (or just
`Nf3 Nc6 Bb5`, continuing from the current position). Uses the PGN reader
that already exists. Handy on the computer, and on the phone when
dragging pieces is fiddly.

### 1.3 The game database: Lichess opening explorer

- Source: the Lichess opening explorer, either **Lichess players** (filter by
  rating range and time control) or **Masters**. It gives, for any position,
  each move with its game count and results.
- **It needs a Lichess account.** Lichess turned off anonymous access to the
  explorer; each request must carry a Lichess token. Checked on 30 Nov 2026:
  requests without one get "401", and the explorer accepts requests from
  any website, so the app can call it directly with no server of its own.
- Connecting: **Settings → Game database → Connect Lichess**, which goes to
  lichess.org to approve and comes back signed in (OAuth with PKCE, no
  permissions needed, no app registration). For the downloaded file, where
  that redirect cannot work, paste a personal token from
  lichess.org/account/oauth/token instead.
- The token stays on the device. It is not synced to Supabase.
- Settings: database (Lichess / Masters), rating range (for example
  1600–2000), time controls (blitz, rapid, classical), minimum share for a
  move to count as a gap (default 5%).
- Every answer is cached on the device for 30 days, so browsing is instant
  the second time and works offline for positions seen before. Requests are
  spaced out and back off when Lichess says "too many requests".
- Without a connection or a token, the app falls back to the built-in book,
  as today.

### 1.4 Gaps ranked by how often you will meet them

The Gaps tab, when the database is available:

1. Walk your tree. At every position where it is the opponent's turn, get
   the database moves.
2. Your own moves are certain; each opponent move has its share. The chance
   of reaching a position is the product of the opponent shares on the way.
3. A gap is an opponent move with no answer in your tree. Its importance is
   *chance of reaching the position × share of the move*: "you meet this in
   about 3% of your games with 1. e4".
4. Show the list sorted by that number, with the line, the opening name and
   the share. Tapping one jumps to the position, as today.

Branches below a set chance (1% by default) are not explored, which keeps a
full scan to a few dozen or a few hundred requests. The scan runs in the
background with a progress bar, uses the cache, and can be stopped.

A second, smaller list from the same data: **your moves that are rare or
score badly**, for example a move played in under 2% of games, or one that
scores 10 points below the most popular choice. Informational only.

### 1.5 Order of work

1. Explore tab with the built-in book data (no account needed), + add,
   typed lines, mode label. Works offline.
2. Lichess connection, settings and cache; Explore tab shows game data.
3. Gap scan with chances, replacing the current ranking when connected.
4. "Rare or weak moves" list.

To check before step 2: that the Lichess sign-in redirect comes back into
the installed app on Android (expected, since the return address is inside
the app's scope). If not, the paste-a-token route covers it.

## Part 2: other improvements, in the order I would do them

1. **Drill a line on demand.** In the repertoire, pick a move and press
   **Drill from here**: practise every line below it now, without touching
   the schedule. Good before a game or after adding a new line.
2. **Undo the last answer.** On a phone a slipped finger counts as a wrong
   move. A small **Undo** after a wrong answer marks it as right instead.
3. **Troublesome moves.** Moves you have failed 4 or more times get flagged
   and listed in the repertoire, with their notes, so you can add a note or
   change the line rather than keep failing it.
4. **Check your real games.** Enter your Lichess or Chess.com username; the
   app reads your recent games (both sites have free public game APIs) and
   lists where you left your repertoire, where you played a different move
   than your prepared one, and where the opponent played something you have
   no answer to. That last list feeds the gaps, weighted by what you actually
   face. One tap adds the missing answer.
5. **Statistics.** A review calendar, daily streak, share of correct answers
   by month, and a forecast of reviews due over the next weeks. Needs a small
   log of each answer (date, move, right or wrong), kept trimmed and synced.
6. **Phone touches.** A short vibration on a wrong answer (setting), keep the
   screen on during a session, swipe left and right on the board in the
   repertoire to step through moves.
7. **Looks.** Board colour and piece set choices, and a light theme.
8. **Sync extras.** "Delete my synced data", and showing which device last
   synced.

Left out on purpose:

- **Engine evaluation** (Stockfish in the browser): useful, but a 5 to 7 MB
  download and heavy on phones. Worth revisiting later as an optional
  extra loaded only when asked.
- **Daily reminder notifications**: on a phone these need a push server, more
  moving parts than they are worth here.

## Mobile parity checklist for every feature

- Works with touch only (no hover, no right click, no keyboard shortcut as
  the only way).
- Fits a 360 px wide screen with the bottom bar visible.
- Works offline, or says clearly that it needs a connection.
- Data it creates is part of the synced state, or deliberately device-only
  (the Lichess token, caches).
