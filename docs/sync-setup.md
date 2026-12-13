# Setting up sync

Sync needs a free [Supabase](https://supabase.com) project. It holds one row
per account with that account's repertoire, progress and settings. Setting it
up takes about ten minutes and is done once.

The website at xadrez.amww.com.br is already connected to its owner's
private project, which nobody else can sign in to. This guide is for setting
up sync on **your own copy**: fork the repository, delete the `CNAME` file
(it holds that website's domain), turn on GitHub Pages for the fork
(Settings → Pages, branch `main`, folder `/`), then follow the steps
below. Your app's address is then
`https://<your-github-name>.github.io/<repository-name>/`.

## 1. Create the project

1. Sign up at supabase.com and create a new project (the free plan is
   enough). Pick a region near you and note the database password somewhere
   safe; the app does not need it.
2. Open **SQL Editor**, paste the contents of
   [`supabase/schema.sql`](../supabase/schema.sql) and run it. This creates
   the `user_state` table and the rule that each account can only see its own
   row.

## 2. Sign-in by email

1. **Authentication → Sign In / Providers → Email**: make sure Email is
   enabled. Turn off **Allow new users to sign up**, so nobody else can make
   an account on your project.
2. **Authentication → Users → Add user → Create new user**: enter your email,
   any password (it is never used) and tick **Auto confirm user**.
3. **Authentication → URL Configuration**: set **Site URL** to your app's
   address (for this repository, `https://xadrez.amww.com.br/`) and add the same
   address under **Redirect URLs**. The sign-in email's link brings you back
   there; without this it points to `localhost` and fails.

Supabase's built-in email sends a **link**, and that is all you need: open it
on the device you want to sign in on, and the app opens signed in. The email
template does not need changing (Supabase only allows editing it with your
own email server).

Optional: with your own email server (**Authentication → Emails → SMTP
Settings**; free tiers of services such as Resend or Brevo work, on
Supabase's free plan), you can also add the code to the Magic Link template,
for example `<p>Or enter this code: {{ .Token }}</p>`. A code is the only way
to sign in from the downloaded `ChessOpeningsTrainer.html`, which cannot
receive the link.

## 3. Connect the app

1. **Project Settings → API Keys** (or **Data API**): copy the **Project URL**
   and the **publishable** key (called **anon** key on older projects).
   Never use the **secret** / **service_role** key.
2. Put both in [`src/sync-config.js`](../src/sync-config.js):

   ```js
   export const SUPABASE_URL = 'https://abcdefgh.supabase.co';
   export const SUPABASE_KEY = 'sb_publishable_...';
   ```

3. Run `npm run build`, then commit and push; GitHub Pages publishes the
   new build within a few minutes. These two values are meant to be public;
   the row-level security rule from step 1 is what protects the data.

## 4. Sign in on each device

**Settings → Sync**: enter your email and press **Send email**. On that same
device, open the link in the email: the app opens and signs in. On a phone,
open the email on the phone; on Android the link opens in the installed app
(or in Chrome, which shares the sign-in with the app). There is no code to
type; only the downloaded file asks for one. The first sync merges what is on
the device with what is in your account; nothing is replaced. A dot next to the app name shows the state:
green synced, pulsing blue syncing, hollow offline, red failed.

## Good to know

- **Free projects pause** after a week with no requests. Using the app now
  and then keeps it awake; a paused project can be resumed from the
  Supabase dashboard.
- **Email limits**: Supabase's built-in email sender only allows a few emails
  per hour, and only sends to the email addresses of your Supabase account
  and team, which is fine for personal use. Signing in stays valid for weeks,
  so this rarely matters.
- **A link works once**, and expires after an hour. If it fails, the app says
  so; send a new email from Settings.
- **Conflicts**: each move, review card and the settings carry the time they
  last changed, and the newest change wins. Deleting a move deletes it on all
  devices, unless another device added moves after it later. This relies on
  the devices' clocks being roughly right.
- **Before the first sync** on a device, its data is also copied to
  `chess-openings-trainer.before-first-sync` in the browser's storage, in
  case anything goes wrong.
- **Backups** (Settings → Export backup) still work and are the simplest way
  out if something goes wrong.
