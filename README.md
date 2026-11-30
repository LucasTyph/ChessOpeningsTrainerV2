# Chess Openings Trainer

Learn and keep your opening repertoire with spaced repetition, the way Anki
schedules flashcards. The whole app is one HTML file that runs in your browser,
with no install, no account and no server.

## Getting started

Open it online: <https://lucastyph.github.io/ChessOpeningsTrainerV2/>

**On a phone** (Android, Chrome): open that address, go to **Settings → App**
and press **Install**. If there is no button, open Chrome's ⋮ menu, tap **Add
to home screen**, then **Install**. It then opens like an app, full screen,
and works offline. (iPhone: in Safari, Share → Add to Home Screen.)

Or run it from your own computer:

1. Download [`ChessOpeningsTrainer.html`](ChessOpeningsTrainer.html).
2. Double-click it.

The online version and a downloaded copy keep separate progress. Sign in to
sync (see below), or use the backup export and restore in Settings to move
data between them.

On first launch, add some lines in the **Repertoire** tab (or press
**Try a sample repertoire**), then go to **Train**.

## How training works

Every move *you* play in your repertoire is a card. For each card the app plays
the line out on the board up to your turn, and you answer by making the move.
White and Black cards are mixed in the same session.

- **New moves** are shown with an arrow the first time. You then have to play
  the move correctly 2 times in the same session before it is scheduled for the
  next day.
- **Reviews** come back at growing intervals. A correct answer pushes the move
  further out; a wrong answer brings it back in the same session and restarts
  it at one day.
- **Daily limit**: 10 new moves per day by default. When you are done for the
  day you can ask for a few more.

If you play a different move that is also in your repertoire for that position,
it is not counted as a mistake; the app just asks for the other one.

**One full line per session.** After the last card, the app picks one line from
your repertoire and has you play every one of your moves in it from move 1,
with the opponent's replies played for you. The line stops before the first
move you have not started learning. It is extra practice and does not change
the review schedule. When you are caught up, **Play a full line** on the Train
screen starts one on its own.

The name of the opening you are in (for example "C50 Italian Game") is shown
during training and in the editor.

## Statistics

The **Stats** tab shows:

- your current and best streak (days in a row with training), answers in
  the last 30 days and how many were right first time;
- a **training calendar** of the last 26 weeks, one square per day;
- **right first time** per week, for moves being learned and for reviews;
- **coming up**: how many reviews are due on each of the next 30 days;
- **repertoire**: how many of your moves are new, learning, young and mature,
  for White and Black;
- **most missed**: the moves you forgot most often after learning them;
- a summary of **your games**, once they have been checked.

Every chart has a **Table** button that shows the same numbers as a table.
Answers are counted from the version that added this screen on; earlier
training is not in the calendar. Counts from all your synced devices are
added up.

## Your games

**Your games** (linked at the bottom of the Train screen) compares your
recent games with your repertoire. Enter your Lichess and/or Chess.com
username once; each check fetches only the games played since the last one.
If Chess.com does not answer (it sometimes blocks requests from web pages),
download your games there as a PGN file and use **PGN file** instead.

It shows how often you kept to your preparation and how many of your moves
came from it on average, plus three lists, each sorted by number of games:

- **Forgot**: you played something other than your prepared move. The board
  shows your preparation in green and what you played in red. **Review now**
  puts that move into today's training.
- **Surprises**: opponent moves that are not in your repertoire. **Add an
  answer** opens the position in the Repertoire screen.
- **No answer**: opponent moves you added but never answered. **Add** puts
  the move you played in as your answer.

In the Gaps tab, gaps that came up in your games are marked "met 3×" and
listed first. The games are kept on the device; the usernames sync.

## Building a repertoire

The **Repertoire** tab keeps a separate move tree for White and for Black.

- **Add moves** by playing them on the board. Play the opponent's replies too,
  so the app knows which positions to quiz you on. Each added move can be
  undone from the message that appears.
- **Explore** lists the known moves for the position on the board: with a
  Lichess account connected, how often each is played and how the games
  ended (see below); otherwise from the built-in opening book, with how many
  named lines follow each one. Your moves are ticked, and opponent moves you
  have not answered are marked.
  Tap a move to add it and go there, or **+** to add it without moving.
  You can also type moves (`1. e4 e5 2. Nf3` from the start, or `Nf3 Nc6`
  from the current position) and press **Add**.
- **Delete move** removes the selected move and everything after it.
- **Make main** promotes a sideline to the main line.
- **Import PGN** from a file or by pasting. Variations and comments are kept,
  several games are merged into one tree, and moves you already have are not
  duplicated.
- **Export PGN** saves the selected colour's tree as a `.pgn` file.
- A **note** can be attached to any move; it is shown after you answer.
- **Progress dots**: each of your own moves carries a dot showing where it
  stands: new (grey ring), learning (orange), young (green ring) or mature
  (solid green, reviewed at intervals of three weeks or more).
- **Gaps** lists opponent moves you have no answer to: moves in your tree that
  you never replied to, and replies that are missing from your tree. With
  Lichess connected, each gap shows how often you would meet it, as a share
  of all your games with that colour, and the list is sorted by that (see
  below). Without it, the replies come from the built-in opening book with
  how many named lines follow them, a rough guide only. Click a gap to jump
  to the position and add the moves.

Arrow keys step through the tree: left and right move one move, up and down
jump to the start and the end of the line.

### Game data from Lichess

Lichess only shares its opening explorer with signed-in users, so real game
numbers need a free Lichess account. In **Settings → Game database**, press
**Connect Lichess** and approve on lichess.org; no permissions are asked
for. In the downloaded file, which cannot receive that sign-in, use **Paste
a token** instead, with a token created on lichess.org without any
permissions ticked.

The connection is kept on that device only: it is not in the project and
not synced, so connect once on each device. Choose between Lichess players
(filtered by rating and time control) and Masters games. Answers are saved
on the device for 30 days, so positions you have seen open instantly and
work offline. Without a connection, Explore uses the built-in opening book.

**How gaps are ranked.** Your own moves are certain; at each opponent turn,
every reply has its share of the games played there. The chance of
reaching a position is the product of those shares along the way, and a
gap's number is that chance times how often the missing reply is played.
For example, if 1. e4 c5 is played in 30% of games and 2. Nf3 d6 in 40%
of those, a missing answer to 2... d6 shows 12%. The scan checks the most
likely positions first, skips lines you reach in under 1% of your games,
and lists a reply as common from 5% of games; both limits are in Settings.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| New moves per day | 10 | How many unseen moves are introduced each day |
| Correct answers to learn a move | 2 | Times a new move must be played right before it is scheduled |
| Auto-play speed | Normal | How fast the line is played out before your move |
| Sound effects, volume | On | All sounds on or off, and how loud |
| Piece sounds | Lichess SFX | Sound for each move on the board: Lichess SFX, Lichess Piano or off |
| Game database | Lichess players, 1600–2199, blitz/rapid/classical | Which games Explore and Gaps count |
| Common replies | 5% | In Gaps, how often a reply must be played to count as common |
| Lines to check | 1% | Gaps skips lines you reach in less of your games |
| Lichess / Chess.com username | none | Whose games Your games checks |
| Games to check | 100 | How many recent games per site |

## Your data

Repertoires, progress and settings are stored in the browser you open the file
with (`localStorage`). They are not shared between browsers or computers, and
clearing the browser's site data removes them.

Use **Settings → Export backup** to save everything to a `.json` file, and
**Restore…** to load it again, for example when moving to another computer.

### Sync between devices

Optionally, sign in under **Settings → Sync** with an emailed code to keep
the repertoire and progress the same on every device. The app still works
offline: each device keeps its full copy and syncs when it is online, after
a training session and shortly after edits. Changes from different devices
are merged move by move, the most recent change winning.

Sync uses a Supabase project you set up yourself; see
[docs/sync-setup.md](docs/sync-setup.md). Without it, the Sync section says
it is not set up and everything stays on the device.

## Development

The app is plain JavaScript, bundled with esbuild into a single file.

```bash
npm install
npm test
npm run build
```

`npm run build` writes `index.html` (the installable app, with
`manifest.webmanifest` and the offline cache `sw.js`) and
`ChessOpeningsTrainer.html` (the same app as a standalone file). `npm test`
checks the PGN, scheduling, opening book, gap, merge, sync, Lichess, gap-ranking, games and statistics
logic; the sync and Lichess tests run against fake servers.

To try the installable version locally, run `node scripts/serve.mjs` and open
<http://localhost:8080/>. The icons in `icons/` are drawn by
`scripts/make-icons.ps1` (Windows).

The opening book in `src/openings-data.js` is generated and committed. To
refresh it from the lichess list (needs internet):

```bash
node scripts/build-openings.mjs
```

| Path | Contents |
| --- | --- |
| `src/train.js` | Training screen and session flow |
| `src/srs.js` | Card generation, scheduling, full-line picker |
| `src/openings.js`, `src/openings-data.js` | Opening book: names and known continuations |
| `src/gaps.js`, `src/gapscan.js` | Coverage gaps from the opening book, and ranked from game data |
| `src/explore.js` | Known moves for a position (Explore tab) |
| `src/stats.js`, `src/statsview.js` | Statistics: calculations and the Stats screen |
| `src/games.js`, `src/yourgames.js` | Fetching your games and comparing them with the repertoire; the Your games screen |
| `src/lichess.js` | Lichess connection and opening explorer, with its cache |
| `src/repertoire.js` | Repertoire editor |
| `src/pgn.js` | PGN import and export |
| `src/board.js` | Board wrapper around chessground |
| `src/sound.js`, `src/sounds/` | Sound effects: synthesized right/wrong sounds, piece sounds from Lichess |
| `src/store.js` | Saved state and settings |
| `src/merge.js` | Change tracking and merging of two copies of the data |
| `src/sync.js`, `src/sync-config.js` | Sign-in and sync with Supabase |
| `supabase/schema.sql` | Database table and access rule for sync |
| `src/settings.js`, `src/ui.js`, `src/style.css` | Settings screen, UI helpers, styles |
| `build.mjs` | Build script |
| `scripts/serve.mjs` | Local web server for testing |
| `scripts/build-openings.mjs` | Regenerates the opening book data |

## Credits and license

- [chessground](https://github.com/lichess-org/chessground) (board, GPL-3.0)
  with the cburnett piece set by Colin M.L. Burnett
- [chess.js](https://github.com/jhlywa/chess.js) (move rules, BSD-2-Clause)
- [lichess chess-openings](https://github.com/lichess-org/chess-openings)
  (opening names and lines, CC0)
- [supabase-js](https://github.com/supabase/supabase-js) (sync client, MIT)
- Piece sounds (SFX and Piano sets) by [Enigmahack](https://github.com/Enigmahack),
  from [Lichess](https://github.com/lichess-org/lila), AGPL-3.0-or-later; see
  [src/sounds/COPYING.md](src/sounds/COPYING.md)

The built HTML file includes chessground, so it is distributed under the terms
of the GPL-3.0. The piece sounds inside it keep their own AGPL-3.0-or-later
licence; this repository is their public source.
