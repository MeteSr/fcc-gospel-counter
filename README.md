# Gospel Goal Counter (on the Internet Computer)

A community counter for evangelism goals. People enter their name, their
accountability partner(s), and how many gospel presentations they plan to make
next year. A public live page shows the running community total.

- **`/`**: pledge form (name, 1–5 partners, goal from 1 to 10,000)
- **`/live.html`**: big live total and participant count. Good for a projector. It refreshes every 2.5 seconds.
- **`/admin.html`**: admin page (Internet Identity sign-in). Search, edit, delete and add pledges,
  download a CSV, and change the target year.

Only the **total** and the **number of participants** are public. Names and
partners can be read only by the admin and the canister's controllers.

### The admin page

The **first person to sign in** at `/admin.html` and click *Make me the admin* becomes the
only admin. After that, other sign-ins see "Not authorized". The admin can:

- search, edit and delete pledges
- **add pledges** (paper cards or a group's combined goal). Partners are optional, and goals can be up to 1,000,000.
- download all pledges as a CSV (built in the browser; nothing is uploaded)
- change the target year

Your Internet Identity principal is specific to the site's address. If you later move to a
custom domain, run **Actions → Admin → `reset-admin`** and claim it again from the new address.
Use the same task if the wrong account ever claims it.

For local development (no Internet Identity), open `admin.html?dev` to sign in with a throwaway key.

## Layout

```
src/backend/main.mo      Motoko canister: stores pledges, computes stats
src/frontend/            Vite app served by an ICP assets canister
test/backend.test.mjs    End-to-end tests against PocketIC (local replica)
```

## Prerequisites

- [dfx](https://internetcomputer.org/docs/building-apps/getting-started/install)
- Node.js 20+
- [mops](https://mops.one) (`npm i -g ic-mops`) for the Motoko `core` library and pinned compiler

## Run locally

```bash
npm install
mops install
dfx start --background --clean
npm run deploy:local
```

> `npm run deploy:local` is `dfx deploy` using the moc version pinned in
> `mops.toml`. dfx's bundled compiler is too old for the `core` library.

dfx prints the frontend URL (`http://<frontend-id>.localhost:4943/`). Add
`live.html` to the URL for the live page.

For frontend hot-reload after one deploy, run `npm run dev` and open http://localhost:5173.

## Tests

```bash
npm run deploy:local   # builds .dfx/local/canisters/backend/backend.wasm
npm test
```

## Deploy from GitHub

`.github/workflows/ci-deploy.yml` runs on every push and pull request:

1. **test**: deploys both canisters to a local replica on the runner and runs the PocketIC tests.
2. **deploy** (pushes to `main` only, or *Run workflow* by hand): deploys to the
   Internet Computer, then commits `canister_ids.json` back to the repo after the first
   deploy so later deploys update the same canisters.

### One-time setup

1. **Create a deploy identity** on your computer, and give it cycles:

   ```bash
   dfx identity new gh-deploy --storage-mode plaintext
   dfx identity use gh-deploy
   dfx identity get-principal          # note this
   dfx ledger account-id               # send a little ICP here (~0.5 ICP is plenty to start)
   dfx cycles convert --amount 0.5 --network ic
   dfx cycles balance --network ic     # need roughly 3T+ cycles to create both canisters
   ```

2. **Add the identity to GitHub**: Settings → Secrets and variables → Actions →
   *New repository secret*, named `DFX_IDENTITY_PEM`. Paste the output of:

   ```bash
   dfx identity export gh-deploy
   ```

3. **(Recommended) Make yourself an admin.** The deploy identity owns the canisters,
   so only it can read names. To use your own identity for the admin commands below, add a
   repository *variable* (not secret) `ADMIN_PRINCIPALS` with your principal
   (`dfx identity use default && dfx identity get-principal`). Separate several with spaces.

4. **(Optional) Require approval for deploys.** Under Settings → Environments →
   `production`, add yourself as a required reviewer.

Push to `main` (or open *Actions → CI & Deploy → Run workflow*). The run summary shows
your URLs: `https://<frontend-id>.icp0.io/` and `.../live.html`.

Watch the cycles balance now and then. A small app like this uses very little, but
canisters stop when they run out. Top up with `dfx cycles top-up <canister-id> 1T --network ic`.

### Deploying by hand instead

```bash
npm run deploy:ic
git add canister_ids.json && git commit -m "Record canister IDs" && git push
```

## Admin tasks (repository owner only)

From GitHub, no local dfx needed: **Actions → Admin → Run workflow**, then pick a task.

| Task | Value | What it does |
|---|---|---|
| `status` | none | Totals, the canisters' cycle balances and memory, and the deploy account balance |
| `export-pledges` | none | All pledges (names, partners, goals) as a CSV in a password-protected zip |
| `remove-pledge` | pledge id | Deletes a spam or test entry (ids are in the export) |
| `top-up` | trillions of cycles, e.g. `0.5` | Sends cycles from the deploy account to each canister |
| `set-target-year` | e.g. `2028` | Starts a new year's count (older pledges are kept) |
| `reset-admin` | none | Clears the admin-page admin so the next sign-in can claim it |

**Before your first export**, add a repository secret `EXPORT_PASSWORD` (a strong passphrase).
This repo is public, so anyone can read Actions logs and download artifacts. The
export is therefore never printed: it is a zip encrypted with AES-256 using that password, and it is deleted after 1 day.
Open it with [7-Zip](https://www.7-zip.org/) (the built-in Windows zip viewer can't open AES zips).

The workflow refuses to run for anyone other than the repository owner. To buy more cycles,
send ICP to the deploy account and run **Actions → Fund cycles** (amount `0` shows the
deposit address and balances).

With dfx installed (macOS/Linux/WSL), you can also call the canister directly, e.g.
`dfx canister call backend listPledges --network ic` using the deploy identity.

## Notes

- **"Real time"**: ICP has no server push, so the live page polls the
  `getStats` query every 2.5 s. Query calls are fast and cost nothing for the caller.
- **No login**: anyone can submit, which keeps it simple for a church or
  campus. The canister pays the small cycle cost of each submission. Abuse is limited by
  input caps, and you can delete entries with `removePledge`. If spam becomes a problem,
  add Internet Identity login and limit one pledge per principal.
- Data lives in stable memory (`persistent actor`), so it survives upgrades.
