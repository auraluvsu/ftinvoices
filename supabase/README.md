# Supabase setup

One-time setup for the bookkeeping app's backend.

## 1. Database and storage

Supabase dashboard → **SQL Editor** → New query → paste [`schema.sql`](schema.sql) → **Run**.

This creates `clients`, `categories`, `receipts`, `filed_quarters`, `recurring_expenses` and `income` (row-level security on all of them) plus a private `receipts` storage bucket. A signed-in user can only ever read or write their own rows and files.

### Updating an existing database

`schema.sql` always describes the whole, current schema, so a new project only ever runs that. Changes to a database that's already live come as numbered files in [`migrations/`](migrations/). When a pull request adds one, paste it into the SQL Editor and run it **before** merging, since the new app code expects the new columns. Each migration is safe to run twice.

| Migration                               | Adds                                                                                           |
| --------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `20261118120000_vat_rate.sql`           | `receipts.vat_rate` (20% / 5% / 0% / exempt / outside the scope)                               |
| `20261118130000_filed_quarters.sql`     | `filed_quarters` table and the trigger that locks receipts in filed quarters                   |
| `20261118140000_recurring_expenses.sql` | `recurring_expenses` table                                                                     |
| `20261118150000_income.sql`             | `income` table (locked in filed quarters like receipts), and Box 1 / Box 6 on `filed_quarters` |
| `20261220120000_fix_receipt_edits.sql`  | Fixes edits to receipts (including added photos) being silently discarded                      |

## 2. Google sign-in

1. Google Cloud Console → APIs & Services → **OAuth consent screen** (External, add your email as a test user), then **Credentials → Create credentials → OAuth client ID** → _Web application_.
   - Authorised redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`
2. Supabase → **Authentication → Sign In / Providers → Google**: enable it and paste the client ID and secret.
3. Supabase → **Authentication → URL Configuration**: set the Site URL and add redirect URLs for `http://localhost:5173` and your production URL.
4. After you've signed in once, turn off **Allow new users to sign up** (Authentication → Sign In / Providers). Then nobody else can create an account.

## 3. App environment

Create `.env.local` in the project root with the values from **Project Settings → API Keys**:

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Only the publishable key belongs in the browser. **Never use the secret key (`sb_secret_…`, formerly `service_role`) here.** If your `.env.local` or host still has `VITE_SUPABASE_ANON_KEY` from before, it keeps working; rename it when convenient.

## 4. Receipt scanning (optional)

The "Read receipt" button calls the `scan-receipt` Edge Function, which sends the photo to Claude (`claude-opus-5-5`, low effort). Your Anthropic API key stays on the server. Each scan costs roughly 1–2p.

```sh
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
npx supabase functions deploy scan-receipt
```

Only signed-in users can use it: the function checks your Supabase session itself. The gateway's older JWT check is turned off in [`config.toml`](config.toml), because it can reject valid sign-ins on projects using the new publishable keys. If you deploy from somewhere without that file, add `--no-verify-jwt`. If a request is declined by a safety classifier, it is retried on Anthropic's recommended fallback model (`fallbacks: "default"`).

Until the function is deployed, **Read receipt** says it isn't set up the first time it's clicked, then hides itself for the rest of the browser session. To hide it completely, set `VITE_SCAN_ENABLED=false` in `.env.local` (and in your host's environment variables).

## 5. Questions about your books (optional)

"Ask about your books" on the overview uses the `ask-books` Edge Function and the same `ANTHROPIC_API_KEY` secret as receipt scanning:

```sh
npx supabase functions deploy ask-books
```

Claude chooses a lookup, and the app runs it on the records it already has open ([`askBooks.ts`](../src/lib/askBooks.ts)), so the figures come from the app's own code. The function never reads the database, and there is no lookup that changes anything. Anthropic receives the question, a short summary (business name, categories, recurring expenses, filed quarters) and the records or totals each lookup returns, but no photos.

## Hosting

The app is a single-page app: configure your host to serve `index.html` for unknown paths (e.g. `/receipts`).
