# Setting up sync

Sync needs a free [Supabase](https://supabase.com) project. It holds one row
per account with that account's repertoire, progress and settings. Setting it
up takes about ten minutes and is done once.

## 1. Create the project

1. Sign up at supabase.com and create a new project (the free plan is
   enough). Pick a region near you and note the database password somewhere
   safe; the app does not need it.
2. Open **SQL Editor**, paste the contents of
   [`supabase/schema.sql`](../supabase/schema.sql) and run it. This creates
   the `user_state` table and the rule that each account can only see its own
   row.

## 2. Sign-in by email code

1. **Authentication → Sign In / Providers → Email**: make sure Email is
   enabled. Turn off **Allow new users to sign up**, so nobody else can make
   an account on your project.
2. **Authentication → Users → Add user → Create new user**: enter your email,
   any password (it is never used) and tick **Auto confirm user**.
3. **Authentication → Emails → Magic Link** template: the app signs in with a
   6-digit code, so the email must contain it. Replace the body with, for
   example:

   ```html
   <h2>Your sign-in code</h2>
   <p>{{ .Token }}</p>
   ```

## 3. Connect the app

1. **Project Settings → API Keys** (or **Data API**): copy the **Project URL**
   and the **publishable** key (called **anon** key on older projects).
   Never use the **secret** / **service_role** key.
2. Put both in [`src/sync-config.js`](../src/sync-config.js):

   ```js
   export const SUPABASE_URL = 'https://abcdefgh.supabase.co';
   export const SUPABASE_KEY = 'sb_publishable_...';
   ```

3. Run `npm run build`, then commit and push. These two values are meant to
   be public; the row-level security rule from step 1 is what protects the
   data.

## 4. Sign in on each device

**Settings → Sync**: enter your email, press **Send code**, type the code from
the email. The first sync merges what is on the device with what is in your
account; nothing is replaced. A dot next to the app name shows the state:
green synced, pulsing blue syncing, hollow offline, red failed.

## Good to know

- **Free projects pause** after a week with no requests. Using the app now
  and then keeps it awake; a paused project can be resumed from the
  Supabase dashboard.
- **Email limits**: Supabase's built-in email sender only allows a few emails
  per hour. Signing in stays valid for weeks, so this rarely matters.
- **Conflicts**: each move, review card and the settings carry the time they
  last changed, and the newest change wins. Deleting a move deletes it on all
  devices, unless another device added moves after it later. This relies on
  the devices' clocks being roughly right.
- **Before the first sync** on a device, its data is also copied to
  `chess-openings-trainer.before-first-sync` in the browser's storage, in
  case anything goes wrong.
- **Backups** (Settings → Export backup) still work and are the simplest way
  out if something goes wrong.
