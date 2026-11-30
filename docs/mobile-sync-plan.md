# Plan: phone app and synced progress

Status: phases 0 to 2 are built, and sync is connected to its Supabase project. Sync is switched on once a Supabase project
exists and its URL and key are in `src/sync-config.js`
(see [sync-setup.md](sync-setup.md)). App stores (phase 4) are dropped: the
app is installed from the browser on Android.

## Goal

- Use the trainer on a phone as an installed app, working offline.
- Sign in on any device and see the same repertoire and review schedule.
- Keep what works today: the app still runs with no account, and the
  downloadable single HTML file still exists.

## Recommended approach in one paragraph

Turn the GitHub Pages site into an installable web app (PWA), which gives a
home-screen app on Android and iOS without an app store. Add an optional
account backed by Supabase (hosted Postgres plus sign-in). Each device keeps
its full data locally, exactly as now, and syncs by pulling the account's
copy, merging it with the local one, and pushing the result. Store packaging
(Play Store, App Store) is an optional last step, not a requirement.

## Decisions to make first

| Decision | Recommendation | Why |
| --- | --- | --- |
| Backend | Supabase | Sign-in and a database with per-user access rules, free tier is enough for personal use, plain SQL, easy export. Firebase is the equivalent alternative. |
| Sign-in method | Email with a 6-digit code | Works in an installed phone app and in the downloaded file. Email links and Google sign-in redirect to a browser tab, which on iOS is not the installed app. |
| Who can sign up | Only you at first | Open sign-up brings email sending limits, a privacy notice and account deletion duties. It can be opened later. |
| App stores | Not at first | The PWA covers the need. See phase 4 for the costs. |

## Phase 0: make the data mergeable

Today a save overwrites one `localStorage` blob. Two devices need to be able
to combine their copies, so each piece of data needs to say when it changed.

- Bump the saved state to version 2, with a migration from version 1.
- Add a "last changed" time to every review card in `state.srs`, to every
  move in the trees, and to the settings.
- Record deletions. Deleting a move leaves a small marker (path and time) so
  the other device removes it too instead of syncing it back.
- Write `src/merge.js`: a pure function `merge(local, remote)`.
  - Review cards: for each card, the more recently changed copy wins.
  - Trees: union of the moves on both sides, minus anything with a newer
    deletion marker. Notes and main-line order follow the newer change.
  - Settings: newer wins as a whole.
  - Daily counters: for the same day, take the larger "new moves used" count.
- Tests in `test/` for the merge: same card reviewed on two devices, move
  deleted on one and extended on the other, re-adding a deleted move,
  merging twice gives the same result.

Known limit: times come from each device's clock. A badly wrong clock can
make an older change win. Acceptable for one person's devices.

## Phase 1: installable phone app (PWA)

No backend needed; this phase is useful on its own.

- Build output: `build.mjs` also writes the app as `index.html` (replacing
  the current forwarder), next to the downloadable
  `ChessOpeningsTrainer.html`.
- Add `manifest.webmanifest` (name, colours, `display: standalone`, start
  URL and scope `/ChessOpeningsTrainerV2/`) and app icons (192, 512,
  maskable, Apple touch icon).
- Add a service worker that caches the app so it opens offline, and shows
  "update available, reload" when a new version is published.
- Ask the browser to keep the data (`navigator.storage.persist()`). On iOS,
  Safari can clear data of sites not opened for a while; installed apps are
  treated better, and sync in phase 2 is the real safety net.
- Phone layout pass in `src/style.css`: board fills the width, navigation
  moves to a bottom bar, larger tap targets in the move tree, safe-area
  padding for notches, no accidental page scroll while dragging a piece.
- Check on a real Android phone and a real iPhone: install, offline start,
  drag and tap-to-move, promotion picker, sounds, PGN import from Files.

## Phase 2: accounts and sync

### Server side (Supabase)

- One project, one table:

  ```sql
  create table user_state (
    user_id    uuid primary key references auth.users on delete cascade,
    rev        bigint not null default 0,
    data       jsonb  not null,
    updated_at timestamptz not null default now()
  );
  alter table user_state enable row level security;
  create policy "own row" on user_state
    for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  ```

- One row per user holding the whole state (trees, cards, settings,
  deletion markers). A large repertoire is a few hundred KB, which is fine.
- The access rule above is what protects the data. The project's public key
  ships inside the app and is visible in this repository; that is by design
  and safe only as long as the rule is in place. The secret service key is
  never put in the app or the repository.
- Turn on email sign-in with one-time codes; turn off open sign-up at first.

### App side

- `src/sync.js`:
  1. Pull the row.
  2. `merge(local, remote)`.
  3. Save locally, then push with `rev + 1`, only if the server's `rev` is
     still the one pulled. If another device pushed in between, start again
     from step 1.
- When it runs: on opening the app, when a training session ends, a few
  seconds after any repertoire edit, when the app goes to the background,
  and when the connection comes back.
- Offline: nothing changes for the user; the next successful sync catches up.
- First sign-in on a device that already has data: merge, never replace, and
  save an automatic backup file of the local data first.
- Settings screen: sign in, sign out, "last synced" time, "sync now", delete
  account and its server data.
- A small status mark in the header: synced, syncing, offline, error.
- Use the `@supabase/supabase-js` client. It adds roughly 100 KB to the
  bundle.

### Checks

- Two browsers signed in to the same account: review on one, edit the
  repertoire on the other, both offline, then reconnect and compare.
- Sign out and back in; sign in on a fresh device; sign in on a device with
  different existing data.
- A second account cannot read the first one's row.

## Phase 3: tidy up

- README: the phone install steps, how sync works, what is stored where.
- Short privacy note (an email address and the repertoire data are stored on
  Supabase).
- Keep backup export and restore; they stay the way out if sync goes wrong.
- Decide whether to open sign-up to other people. If yes: own email sender
  for the codes (the built-in one is limited to a handful per hour), and a
  look at the free-tier limits.

## Phase 4 (optional): app stores

Only worth it for discoverability; the PWA already behaves like an app.

- Android: wrap the PWA as a Trusted Web Activity (PWABuilder or Bubblewrap).
  Play developer account is a one-time 25 USD fee.
- iOS: wrap with Capacitor. Needs the Apple developer programme (99 USD per
  year) and a Mac or a cloud Mac build service; this machine is Windows.
- Licence: the board library (chessground) is GPL-3.0. Apple's store terms
  have clashed with GPL apps before, so this needs checking before any iOS
  submission.

## Order and size

| Phase | Depends on | Rough size |
| --- | --- | --- |
| 0 Mergeable data | none | 1 to 2 sessions |
| 1 PWA and phone layout | none | 1 to 2 sessions, plus testing on phones |
| 2 Accounts and sync | 0 | 2 to 3 sessions, plus creating the Supabase project |
| 3 Tidy up | 2 | 1 session |
| 4 App stores | 1 | optional |

Phases 0 and 1 are independent, so either can go first. Phase 1 gives a
phone app soonest.

## To confirm before starting phase 2

- Current Supabase free-tier limits, in particular that idle free projects
  are paused after about a week without requests. Regular use of the app
  avoids it, but it should be checked.
- That a one-time email code sign-in works from the downloaded file
  (`file://`) as expected.
