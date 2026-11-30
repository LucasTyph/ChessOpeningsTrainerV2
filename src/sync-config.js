// Supabase project used for syncing. Leave empty to build without sync.
// Both values are public by design: they ship inside the app, and the
// database's row-level security rules are what keep each account's data
// private (see docs/sync-setup.md). Never put the secret/service key here.
export const SUPABASE_URL = '';
export const SUPABASE_KEY = '';
