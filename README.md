# Chess Openings Trainer

Learn and keep your opening repertoire with spaced repetition, the way Anki
schedules flashcards. The app plays each line out on a real board up to your
turn, and you answer by making the move.

**Open it:** <https://xadrez.amww.com.br/>

It runs in the browser, installs as an app on a phone, and works offline. No
account is needed: your repertoire and progress are kept in your browser.

- Spaced repetition for every move you play, White and Black mixed
- New moves taught most common line first, from real game numbers
- A move tree editor with PGN import and export
- **Explore**: the moves played in each position, with real game numbers from
  Lichess
- **Gaps**: the opponent moves you have no answer to, ranked by how often you
  would meet them
- **Your games**: where your recent Lichess and Chess.com games left your
  preparation
- **Stats**: streaks, a training calendar, accuracy and upcoming reviews
- Sync between devices (private to the owner of this copy; see
  [Sync](#sync-between-devices))

## Getting started

There are three ways to use it. On one device the website and the installed
app share their data; the downloaded file keeps its own. Sync, or a backup
file, moves data between them.

| | Website | Installed app (phone or computer) | Downloaded file |
| --- | --- | --- | --- |
| How | Open the link above | Install from the website (below) | Download [`ChessOpeningsTrainer.html`](ChessOpeningsTrainer.html), double-click it |
| Works offline | After the first visit | Yes | Yes |
| Connect Lichess | Sign in on lichess.org | Sign in on lichess.org | Paste a token |
| Sync sign-in | Email link | Email link | Not with the default email |

**Installing as an app.** On Android, open the website in Chrome, go to
**Settings → App** and press **Install**. If there is no button, open Chrome's
⋮ menu, tap **Add to home screen**, then **Install**. The app appears on your
home screen, opens full screen and works offline. On an iPhone: in Safari,
Share → Add to Home Screen. On a computer, Chrome and Edge show an install
icon in the address bar.

**First steps.** Add some lines in the **Repertoire** tab (or press **Try a
sample repertoire** on the Train screen), then go to **Train**.

## Training

Every move *you* play in your repertoire is a card. For each card the app
plays the line out to your turn, and you answer by making the move.

- **New moves** are shown with an arrow the first time. You then have to play
  the move right 2 times in the same session before it is scheduled for the
  next day.
- **Reviews** come back at growing intervals. A right answer pushes the move
  further out; a wrong one brings it back in the same session and restarts it
  at one day. A late review counts as if it was on time, so a long break does
  not push moves further out.
- **Line by line.** Moves of the same line are asked in the order they are
  played, and the board carries on from your last move instead of starting
  over. At a side line it only goes back to where the two lines part. Moves
  that need another go come back in order too, as a second pass through the
  line. Unrelated lines come in random order.
- **Daily limit**: 10 new moves a day by default. When you are done for the
  day, you can ask for a few more.
- **Common lines first.** With a Lichess account connected, new moves come
  line by line, starting with the line you are most likely to meet. A line is
  followed down its most common branch until it reaches an opponent move
  you would meet in fewer than 1 in 100 of your games with that colour; then
  the next most common line starts. A line that ends in checkmate is taught
  to the mate, however rare. The rarer moves come only once every common one
  has been started, again most common line first, each to its end. The chances
  come from the game database chosen in Settings, the same way as for gaps.
  Without Lichess, new moves come in the order of your repertoire.
- If you play a different move that is also in your repertoire for that
  position, it is not counted as a mistake; the app asks for the other one.
- **A move belongs to a position, not a line.** When two lines reach the same
  position (a transposition), your move there is one card: learning it in
  one line counts for the other, and it is always asked in the line where it
  first appears in your repertoire.
- **One full line per session.** After the last card, the app picks one line
  and has you play all of your moves in it from move 1. It stops before the
  first move you have not started learning, and does not change the review
  schedule. **Play a full line** on the Train screen starts one at any time.

The name of the opening you are in (for example "C50 Italian Game") is shown
while training and editing.

## Building a repertoire

The **Repertoire** tab keeps a separate move tree for White and for Black,
with three views.

**Moves** shows the tree.

- Play moves on the board to add them, including the opponent's replies, so
  the app knows which positions to quiz you on. Each added move can be undone
  from the message that appears.
- **Delete move** removes the selected move and everything after it; **Make
  main** promotes a sideline.
- A **note** on a move is shown after you answer it in training.
- **Progress dots** on your moves: new (grey ring), learning (amber), young
  (green ring), mature (solid green: reviewed at intervals of three weeks or
  more).
- Arrow keys step through the tree on a computer.

**Explore** lists the moves for the position on the board. With Lichess
connected it shows how often each is played and how those games ended;
otherwise it uses the built-in opening book and counts how many named lines
follow each move. Your moves are ticked, and opponent moves without an answer
are marked. Tap a move to add it and go there, or **+** to add it without
moving. You can also type moves (`1. e4 e5 2. Nf3` from the start, or
`Nf3 Nc6` from the current position).

**Gaps** lists opponent moves you have no answer to: moves in your tree you
never replied to, and common replies missing from it. With Lichess connected,
each gap shows how often you would meet it (see below) and the list is sorted
by that; gaps that came up in your real games are marked "met 3×" and listed
first. Tap a gap to jump to the position.

**Import PGN** (file or paste) merges games into the tree, keeping variations
and comments without duplicating moves you already have. **Export PGN** saves
a colour's tree as a `.pgn` file.

## Game data from Lichess

Lichess only shares its opening explorer with signed-in users, so real game
numbers need a free Lichess account. In **Settings → Game database**, press
**Connect Lichess** and approve on lichess.org; no permissions are asked for.
In the downloaded file, which cannot receive that sign-in, use **Paste a
token** instead, with a token made on lichess.org without any permissions
ticked.

- The connection is kept on that device only: it is not in this project and
  not synced, so connect once on each device.
- Choose **Lichess players** (filtered by rating and time control) or
  **Masters**.
- Answers are saved on the device for 30 days, so positions you have seen
  open instantly and work offline.
- Without a connection, Explore and Gaps use the built-in opening book.

**How gaps are ranked.** Your own moves are certain; at each opponent turn,
every reply has its share of the games played there. The chance of reaching
a position is the product of those shares, and a gap's number is that chance
times how often the missing reply is played. For example, if 1. e4 c5 is
played in 30% of games and 2. Nf3 d6 in 40% of those, a missing answer to
2... d6 shows 12%. The most likely positions are checked first; lines you
reach in under 1% of your games are skipped, and a reply counts as common
from 5% of games. Both limits are in Settings.

## Your games

**Your games** (at the bottom of the Train screen) compares your recent games
with your repertoire. Enter your Lichess and/or Chess.com username once; each
check fetches only the games played since the last one. If Chess.com does not
answer (it sometimes blocks requests from web pages), download your games
there as a PGN file and use **PGN file** instead.

It shows how often you kept to your preparation and how many moves of it you
played on average, plus three lists sorted by number of games:

- **Forgot**: you played something other than your prepared move. The board
  shows your preparation in green and what you played in red. **Review now**
  puts the move into today's training; a move you had not started yet is
  first shown with its arrow, like any new move.
- **Surprises**: opponent moves that are not in your repertoire. **Add an
  answer** opens the position in the Repertoire screen.
- **No answer**: opponent moves you added but never answered. **Add** puts in
  the move you played as your answer.

## Stats

- Current and best streak, answers in the last 30 days and the share right
  first time
- A training calendar of the last 26 weeks
- Right first time per week, for moves being learned and for reviews
- Reviews due on each of the next 30 days
- How many of your moves are new, learning, young and mature
- The moves you forget most often
- A summary of your games, once checked

Every chart has a **Table** button with the same numbers. Answers are counted
from the version that added this screen on, and counts from synced devices
are added up.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Theme | Auto | Light (paper), dark (ink) or follow the device; the sun/moon button in the header switches too. Kept per device |
| New moves per day | 10 | How many unseen moves are introduced each day |
| Common lines first | 1% | Below this share of your games a line counts as rare, and its moves wait until the common ones are started |
| Correct answers to learn a move | 2 | Times a new move must be played right before it is scheduled |
| Auto-play speed | Normal | How fast the line is played out before your move |
| Sound effects, volume | On | All sounds on or off, and how loud |
| Piece sounds | Lichess SFX | Sound for each move: Lichess SFX, Lichess Piano or off |
| Sync | | Sign in to sync (see below) |
| Game database | Lichess players, 1600–2199, blitz/rapid/classical | Which games Explore, Gaps and the order of new moves count |
| Common replies | 5% | In Gaps, how often a reply must be played to count as common |
| Lines to check | 1% | Gaps skips lines you reach in less of your games |
| Saved answers | | Clear the Lichess answers saved on this device |
| Lichess / Chess.com username | none | Whose games Your games checks |
| Games to check | 100 | How many recent games per site |
| Backup | | Export everything to a `.json` file, or restore one |
| Reset progress, Erase everything | | Forget the review history but keep the repertoire, or delete everything |
| App | | Install button, or how to install |

## Your data

Everything is stored in the browser you use (`localStorage` and IndexedDB):
repertoires, progress, settings, checked games and saved Lichess answers.
Clearing the browser's site data removes it. **Settings → Export backup**
saves everything to a file; **Restore…** loads it again.

| What | Where | Synced |
| --- | --- | --- |
| Repertoire, progress, settings, daily answer counts | This browser | Yes, when signed in |
| Lichess connection (token) | This browser | No |
| Your checked games, saved Lichess answers | This browser | No |
| Lichess and Chess.com usernames | This browser (they are settings) | Yes, when signed in |

The app only contacts other services when you use a feature that needs them:

- **lichess.org** and its opening explorer: when Lichess is connected (Explore
  and Gaps), and when checking your Lichess games
- **api.chess.com**: when checking your Chess.com games
- **Supabase**: only when signed in to sync
- **GitHub Pages**: serves the app itself, at xadrez.amww.com.br

## Sync between devices

Sync keeps the repertoire, progress and settings the same on every device you
sign in on. Each device keeps its full copy and works offline; it syncs when
the app opens or comes back to the screen, shortly after edits and answers,
and just before a training session starts (waiting a few seconds at most), so
the session is built from up-to-date progress. During a session your answers
are still sent, but changes from other devices are only taken in when it
ends; a session left in the background for 15 minutes is ended on return for
that reason. Changes from different devices are merged move by move, the most
recent change winning, and deleting a move deletes it everywhere.

**Who can use it.** The website is connected to a private Supabase project
that belongs to the owner of this repository. New sign-ups are closed, so for
anyone else **Settings → Sync** will say the server is private, and nothing is
sent. Everything else in the app works without an account.

**To sync your own devices**, use your own copy:

1. Fork this repository, delete the `CNAME` file (it holds this site's own
   domain), and turn on GitHub Pages for it (Settings → Pages, branch
   `main`, folder `/`).
2. Create a free Supabase project and connect it, following
   [docs/sync-setup.md](docs/sync-setup.md): run
   [`supabase/schema.sql`](supabase/schema.sql), add yourself as the only
   user, set the URL Configuration to your Pages address, and put the project
   URL and publishable key in [`src/sync-config.js`](src/sync-config.js).
3. Run `npm run build`, commit and push.

The project URL and publishable key in `src/sync-config.js` are meant to be
public: the database's row-level security rule is what keeps each account's
data private. Never put the secret key there.

**Limits of Supabase's free plan:** its built-in email sends at most 2
sign-in emails per hour per project, and only to the project team's own
addresses (yours). A sign-in lasts until you sign out, so this rarely matters. A free project
that gets no requests for a week is paused; using the app keeps it awake, and
a paused project can be resumed from the Supabase dashboard.

## Known limitations

- The downloaded file cannot sign in to sync with Supabase's default email,
  which only sends a link; it needs your own email server and a code in the
  email (see the sync guide). It also cannot be installed as an app.
- Chess.com sometimes refuses requests from web pages; the PGN file route
  always works.
- The downloaded file falls back to the system's serif and monospace fonts
  unless the `fonts/` folder sits next to it.
- Sync merges by the time of each change, so devices with a badly wrong clock
  can let an older change win.
- The Lichess connection is per device, so a device without it introduces
  new moves in repertoire order rather than most common line first. The first
  time, the game numbers for that order take a little while to arrive (in the
  background); after that they are saved for 30 days.
- The first full Gaps check with Lichess data can take a minute or two for a
  big repertoire, since Lichess requests are spaced out; later checks reuse the
  saved answers.

## Development

The app is plain JavaScript (ES modules in `src/`), bundled with esbuild into
one HTML file.

```bash
npm install
npm test
npm run build
```

`npm run build` writes `index.html` (the installable app, with
`manifest.webmanifest` and the offline cache `sw.js`) and
`ChessOpeningsTrainer.html` (the same app as a standalone file). `npm test`
checks the PGN, scheduling, order of new moves and of a session, opening book, merge, sync,
Lichess, gap ranking, games and statistics logic; the sync, Lichess and games tests run against fake
servers.

To try the installable version locally, run `node scripts/serve.mjs` and open
<http://localhost:8080/>. The icons in `icons/` are drawn by
`scripts/make-icons.ps1` (Windows). The opening book in `src/openings-data.js`
is generated and committed; `node scripts/build-openings.mjs` refreshes it
from the Lichess list.

| Path | Contents |
| --- | --- |
| `src/main.js` | App shell and navigation |
| `src/views/train.js` | Training screen and session flow |
| `src/views/repertoire.js` | Repertoire editor (Moves tab, import/export) |
| `src/views/repertoire-explore.js`, `src/views/repertoire-gaps.js` | Its Explore and Gaps tabs |
| `src/views/games.js` | Your games screen |
| `src/views/stats.js` | Statistics screen |
| `src/views/settings.js` | Settings screen |
| `src/srs.js` | Card generation, scheduling, full-line picker |
| `src/queue.js` | The order of the cards in a session, line by line |
| `src/neworder.js` | The order of new moves, from game data |
| `src/explore.js` | Known moves for a position |
| `src/gaps-book.js`, `src/gaps-games.js` | Gaps from the opening book, and ranked from game data |
| `src/lichess.js` | Lichess connection and opening explorer, with its cache |
| `src/games.js` | Your games: fetching them and comparing with the repertoire |
| `src/stats.js` | Statistics calculations |
| `src/openings.js`, `src/openings-data.js` | Opening book: names and known continuations |
| `src/pgn.js` | PGN import and export, typed moves |
| `src/tree.js` | Move tree helpers |
| `src/board.js` | Board wrapper around chessground |
| `src/sound.js`, `src/sounds/` | Sound effects and the Lichess piece sounds |
| `src/store.js` | Saved state, settings and answer history |
| `src/storage.js` | Everything kept in the browser's storage, and safe access to it |
| `src/merge.js` | Change tracking and merging two copies of the data |
| `src/sync.js`, `src/sync-config.js` | Sign-in and sync with Supabase |
| `src/install.js` | Installing as an app |
| `src/theme.js` | Light and dark theme |
| `src/ui.js`, `src/format.js`, `src/util.js` | DOM helpers and dialogs, text formatting, small shared helpers |
| `src/style.css` | Styles |
| `fonts/` | Newsreader and IBM Plex Mono (with their licences) |
| `supabase/schema.sql` | Database table and access rule for sync |
| `build.mjs` | Build script |
| `scripts/` | Local server, icon drawing, opening book generator |
| `docs/` | Sync setup guide and the feature plans |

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
- Fonts: [Newsreader](https://github.com/productiontype/Newsreader) by
  Production Type and [IBM Plex Mono](https://github.com/IBM/plex) by IBM,
  both under the SIL Open Font License 1.1 (`fonts/OFL-*.txt`)
- Game data from the [Lichess opening explorer](https://lichess.org/analysis#explorer)
  and the Lichess and Chess.com public APIs

This project is licensed under the GPL-3.0 (see [LICENSE](LICENSE)); the
built HTML file includes chessground, which is GPL-3.0 too. The piece sounds
inside it keep their own AGPL-3.0-or-later licence; this repository is their
public source.
