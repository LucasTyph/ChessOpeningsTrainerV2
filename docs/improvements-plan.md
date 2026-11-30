# Plan: repertoire explorer, real gaps, your games, statistics

Status: 1 to 4 are built (Explore tab; Lichess connection, game data and
cache; gaps ranked from game data; Your games). 5 is not started. Every part must work on the computer and on the phone
(installed app), and in the downloaded single file where possible; see the
checklist at the end.

| # | Feature | Needs |
| --- | --- | --- |
| 1 | Explore tab: see and add moves for any position | nothing |
| 2 | Game data from the Lichess opening explorer | Lichess account, connected in the app |
| 3 | Gaps ranked by how often you will meet them | 2 (falls back to the built-in book) |
| 4 | Check your real games against the repertoire | a Lichess and/or Chess.com username |
| 5 | Statistics screen | nothing |

1 comes first. 2 then 3 build on each other. 4 and 5 are independent of the
others and of each other. 4 gets more useful once 3 exists, because it adds
what you actually face to the gaps.

## Where things stand

The Repertoire screen can already add moves: playing a move on the board
adds it to the tree. Its **Gaps** tab finds missing replies, but from the
built-in opening book, which only knows named openings, not how often a move
is actually played. Adding moves is easy to miss, since nothing on screen
says the board is for editing and there is no list of moves to pick from.

## 1. Explore tab

A new **Explore** tab in the Repertoire screen, next to Moves and Gaps, for
the position on the board:

| Move | Games | Share | Result | In repertoire |
| --- | --- | --- | --- | --- |
| Nf3 | 1.2M | 54% | white/draw/black bar | ● (your main line) |
| Nc3 | 310k | 14% | … | + add |

- Rows come from the game database (step 2) or, without it, the built-in
  book, merged with the moves already in your tree, so your own rare moves
  still show.
- Tapping a row plays it on the board; **+** adds it to the repertoire
  without moving there. Your moves and the opponent's are labelled, and
  opponent moves you have no answer to are marked.
- The board works as now: drag or tap a piece to add a move.
- A line above the tabs says what is going on: "Adding to your White
  repertoire: play a move or pick one below".
- **Add moves** box: type or paste `1. e4 e5 2. Nf3 Nc6`, or `Nf3 Nc6 Bb5`
  to continue from the current position. Uses the existing PGN reader.

Phone: the tab sits under the board like the move tree; rows are full-width
tap targets; the typing box is a single input with an **Add** button.

## 2. Game data: Lichess opening explorer

- Source: the Lichess opening explorer, either **Lichess players** (filtered
  by rating range and time control) or **Masters**. For any position it
  gives every move with its game count and results.
- **Lichess requires an account for it.** Checked on 30 Nov 2026: requests
  without a token are refused, and the explorer accepts requests from any
  website, so the app calls it directly with no server of its own.
- **Connecting**, in Settings → Game database:
  - Website and installed app: **Connect Lichess** goes to lichess.org to
    approve and returns signed in (OAuth with PKCE, no permissions asked,
    no app registration needed). Once per device.
  - Downloaded file: that return trip cannot work from a file, so paste a
    personal token instead (lichess.org/account/oauth/token, no permissions
    ticked).
  - The token stays on the device: not in the project, not synced.
- **Settings**: database (Lichess / Masters), rating range (for example
  1600–2000), time controls (blitz, rapid, classical), minimum share for a
  move to count as a gap (default 5%). These sync with the other settings.
- **Cache**: every answer is kept on the device for 30 days (IndexedDB), so
  revisiting a position is instant and works offline. Requests are spaced
  out and back off when Lichess says "too many requests".
- Without a token or a connection, everything falls back to the built-in
  book, as today.

To check early: that the Lichess approval page returns into the installed
app on Android (expected, since the return address is inside the app). If
not, pasting a token works there too.

## 3. Gaps ranked by how often you will meet them

When the game data is available, the Gaps tab works like this:

1. Walk your tree. At every position where it is the opponent's turn, get
   the database moves.
2. Your own moves are certain; each opponent move has its share. The chance
   of reaching a position is the product of the opponent shares on the way.
3. A gap is an opponent move with no answer in your tree. Its weight is
   *chance of reaching the position × share of the move*, shown as "about
   3% of your games with 1. e4".
4. The list is sorted by that weight, with the line, the opening name and
   the share. Tapping one jumps to the position, as today, with an arrow
   for the move to answer.

Branches below a set chance (1% by default) are not explored, which keeps a
full scan to a few dozen or a few hundred requests. The scan runs in the
background with a progress bar, reuses the cache, and can be stopped. Once
step 4 exists, gaps you have actually met in your games are tagged with how
many times and moved up.

## 4. Check your real games

Compare your recent games with your repertoire and show where it held, where
you forgot it, and where opponents went somewhere you have not prepared.

**Getting the games**
- Settings → Your games: Lichess username and/or Chess.com username (synced,
  they are not secret), and how many recent games to check (default 100).
- Lichess: the public games API, no token needed. Checked on 30 Nov 2026:
  it answers requests from any website.
- Chess.com: the public API gives a list of monthly archives with each
  game's PGN. In the first check on 30 Nov 2026 it refused requests from the
  test browser (a bot check); a later check the same day worked. That browser was not on your network, so this has
  to be checked from your own computer and phone. If it is blocked there too,
  two fallbacks: import a PGN file downloaded from chess.com (Import games
  accepts files), or a small Supabase function that fetches the games on the
  app's behalf.
- Only standard games from the normal starting position; only games newer
  than the last check are fetched again.

**Comparing**

For each game, take the repertoire for the colour you played and follow the
game through it until one of these happens:

| What happened | Meaning | What the app offers |
| --- | --- | --- |
| You played a different move than your prepared one | You forgot it | Make that move due for review today |
| The opponent played a move you have no answer to | A real gap | Jump there to add an answer |
| Your prepared line ended | You were out of book | Nothing; counts towards depth |
| The opponent's move is in your tree but you never added an answer | Known gap | Add the move you played as the answer |

**Showing it**
- A **Your games** view (a button on the Train screen, and a section in
  Statistics): number of games checked, how often you stayed in your
  preparation, how deep on average, then the lists above grouped by
  position, with counts ("Forgot 6. Be2 in 3 games").
- Each entry jumps to the position in the Repertoire screen, or offers
  **Review now**, which puts the forgotten moves into today's session.
- Results are kept on the device; only the usernames and the time of the
  last check sync.

## 5. Statistics

A **Stats** screen (fourth item in the navigation bar; it fits on the phone
bar).

- **Review calendar** for the last 26 weeks, one square per day, shaded by
  how many moves were reviewed. Fits a phone width (26 columns).
- **Streak**: days in a row with at least one review, and the best streak.
- **Accuracy**: share right first time, per week, for new moves and for
  reviews separately.
- **Coming up**: reviews due each day for the next 30 days, from the
  schedule already stored.
- **Repertoire**: how many moves are new, learning, young and mature, for
  White and Black.
- **Most missed**: the moves with the most lapses, each jumping to its
  position.
- With step 4 in place: the games summary.

**Data**: today nothing records what happened on each day, so a small
history is added to the saved state: per day, per device, the number of
right, wrong and new answers. Per-device counters merge cleanly in sync
(each device only ever raises its own numbers, so the merge takes the
highest per device and adds devices together). About a year is kept, a few
kilobytes. The other numbers come from the existing review schedule.

## Not planned for now

From the earlier list: drill a line on demand, undo a wrong answer,
troublesome-move flags (partly covered by "Most missed"), phone vibration and
swipes, board themes, sync extras. Engine evaluation and reminder
notifications stay out (large download; would need a push server).

## Checklist for every feature

- Works by touch alone: nothing only reachable by hover, right click or a
  keyboard shortcut.
- Fits a 360 px wide screen with the bottom bar visible.
- Works offline, or says plainly that it needs a connection.
- Its data is either in the synced state or deliberately device-only (the
  Lichess token, caches, games results).
- Tests for the logic (gap weights, game comparison, statistics merge) run
  with `npm test`.
