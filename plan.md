# ftinvoices: status and plan

_Updated 18 Nov 2026_

## Where things stand

All 25 issues are done and merged (the last, #25 income, as PR #53).

## Recent changes (18 Nov)

| PR  | Issue | What changed                                                                                                                                                                                       |
| --- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #46 | #3    | The scan function checks sign-in itself, so it works with publishable keys. (#30 had been merged into an already-merged branch, so this re-opened it against `master`.)                            |
| #47 | #10   | Typed Supabase queries via `src/lib/database.types.ts` (re-opened #35)                                                                                                                             |
| #48 | #23   | Printable / PDF report per VAT quarter (re-opened #43)                                                                                                                                             |
| #49 | #11   | `store.tsx` split into `src/data/` hooks and actions: 499 → 193 lines, plus unit tests. Bulk delete now uses the same delayed photo delete as single delete                                        |
| #50 | #15   | **VAT rate per receipt** (20% / 5% / 0% / exempt / not registered): Calc follows the rate, a supplier's last rate is remembered, there's a rate filter and a CSV column                            |
| #51 | #14   | **Mark a VAT quarter as filed**: stores Box 4/7 and locks the quarter's receipts in the app and in the database (trigger)                                                                          |
| #52 | #19   | **Recurring expenses**: set when adding a receipt. A banner offers due ones for review, nothing is added silently, and a changed price carries forward. Also fixed dialogs being cut off on phones |
| #53 | #25   | **Income**: Income page, profit tiles, VAT Boxes 1/3/5/6, and filing saves Box 1/6 and locks income                                                                                                |

Database changes now come as files in `supabase/migrations/`. `schema.sql` stays the full schema for a new project.

## Before or after merging, check these

- [x] Migrations run in the Supabase SQL Editor, in order:
  - [x] `20261118120000_vat_rate.sql` (#50)
  - [x] `20261118130000_filed_quarters.sql` (#51)
  - [x] `20261118140000_recurring_expenses.sql` (#52)
  - [x] `20261118150000_income.sql` (#53)

- [ ] Turn off new sign-ups in Supabase Auth, if not done already.
- [ ] Deploy `scan-receipt` when you're ready to use Read receipt (needs `ANTHROPIC_API_KEY` in Supabase secrets).

## Next ideas

- Invoices: numbering and PDF generation on top of income (the second step of #25).
- Include income and recurring expenses in backups, and income in the printable report.
- Tidy-ups:
  - remove finished items from `docs/NEXT-STEPS.md`;
  - have `deleteClient` reuse `listImages`;
  - add unit tests for `daysBetween` and `taxYear`.
- Regenerate `database.types.ts` from the live project (`SUPABASE_PROJECT_REF=… npm run gen:types`) to confirm it matches.
