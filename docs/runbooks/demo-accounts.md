# Runbook: demo accounts and activity

How to seed the demo store, add the demo activity and set a new password on the demo accounts, locally and in production. Written Dec 16, 2026, after the production password was lost; demo activity added Dec 30, 2026.

## Background

- `npm run db:seed` creates the 6 merchant owner accounts from [seed-data.md](../seed-data.md), their stores and 45 products. All 6 use the password in `SEED_DEMO_PASSWORD`.
- The accounts are `brewhaven@`, `sweetcrumbs@`, `habi@`, `lakad@`, `gadgetnook@` and `lolanena@`, all `@jcbstore.test`. Lola Nena's Kakanin is a pending merchant.
- `npm run demo:activity` (TS-13) needs that seed. It adds `customer@`, `maria@` and `juan@`, with the same password, and 30 days of orders, clicks, approvals and payouts ([seed-data.md](../seed-data.md) section 6). Running it again adds only what is missing.
- The database keeps only a hash of the password. A lost password cannot be recovered, only replaced.
- The seed never changes an account that already exists. Running it again does not fix a lost password: use `npm run demo:reset-passwords`.
- `demo:reset-passwords` sets `SEED_DEMO_PASSWORD` on those 9 accounts only and ends their sessions. It touches no other account.
- 3 failed logins on one email lock it for 15 minutes.

## Development (local)

1. In `.env.local`, set `SEED_DEMO_PASSWORD` (at least 8 characters).
2. New database: `npm run db:seed`.
3. Demo activity: `npm run demo:activity` (about 1.5 minutes).
4. Lost password: `npm run demo:reset-passwords`, then type the host it shows and press Enter.

The scripts read `.env.local` only when `DATABASE_URL` is not already set in the shell. Check that `$env:DATABASE_URL` prints nothing first.

## Production

Run every step in the same PowerShell window, from the project folder.

1. Make a password with no `$` or backtick, and save it in a password manager:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(18).toString('base64url'))"
   ```

2. Copy the production connection string from the Neon console: **Connect**, branch **`main`** (not `dev`), database **`neondb`**, role **`neondb_owner`**, **Show password**. Set it in single quotes:

   ```powershell
   $env:DATABASE_URL = 'postgresql://...'
   ```

3. Check it. These print no password:

   ```powershell
   ([uri]$env:DATABASE_URL).Host           # must not be the dev host (ep-royal-sea-biyq491o...)
   ([uri]$env:DATABASE_URL).AbsolutePath   # must be /neondb, with no space after it
   ```

   If the `?` before `sslmode` became a space while copying, fix it:

   ```powershell
   $env:DATABASE_URL = $env:DATABASE_URL -replace '/neondb(\s|%20)+sslmode', '/neondb?sslmode'
   ```

4. Set the password, in single quotes (16 characters or more in production):

   ```powershell
   $env:SEED_DEMO_PASSWORD = 'the-password'
   ```

5. Run one of these:

   - New database: `npm run db:seed:production`, then type the host it shows.
   - Demo activity: `npm run demo:activity:production`, then type the host it shows. `SEED_DEMO_PASSWORD` must be the password the demo merchants use now. Do not start it in the last 3 minutes of an hour: on the hour a job cancels unpaid orders older than 24 hours, and each demo order is unpaid for a moment.
   - Lost password:

     ```powershell
     ([uri]$env:DATABASE_URL).Host | npm.cmd run demo:reset-passwords -- --production
     ```

     It ends with `New password set: 9. Not found: 0.` (6 and 3 before the demo activity was added)

6. Remove the secrets from the window:

   ```powershell
   Remove-Item Env:DATABASE_URL, Env:SEED_DEMO_PASSWORD
   $env:DATABASE_URL   # must print nothing
   ```

7. Log in on the live site with one of the accounts.

## Troubleshooting

| What you see                                       | Cause                                                                               | Fix                                                      |
| -------------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Login says the password is wrong after seeding     | PowerShell changed the password: `$` or a backtick inside double quotes             | Use single quotes and a password without `$` or backtick |
| `The host did not match. Nothing was changed.`     | The dev URL was copied, or the host was mistyped                                    | Check step 3, then pipe the host in as in step 5         |
| `npm warn config production Use --omit=dev`        | PowerShell's `npm` drops `--`, so `--production` goes to npm, not the script        | Use `npm.cmd`                                            |
| `User was denied access on the database`           | Prisma's message for a connection problem; here the database name had a space in it | Check step 3                                             |
| `database "neondb sslmode=..." does not exist`     | The `?` before `sslmode` became a space                                             | The `-replace` in step 3                                 |
| The script printed nothing after the host question | It stopped at the host check                                                        | Read the whole output; check step 3                      |
| `Too many attempts`                                | 3 failed logins on that email                                                       | Wait 15 minutes or try another account                   |
