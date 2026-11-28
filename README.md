# Gospel Goal Counter (on the Internet Computer)

A community counter for evangelism goals. People enter their name, their
accountability partner(s), and how many gospel presentations they plan to make
next year. A public live page shows the running community total.

- **`/`**: pledge form (name, 1–5 partners, goal from 1 to 10,000)
- **`/live.html`**: big live total and participant count. Good for a projector. It refreshes every 3 seconds.

Only the **total** and the **number of participants** are public. Names and
partners can be read only by the canister's controllers (you).

## Layout

```
src/backend/main.mo      Motoko canister: stores pledges, computes stats
src/frontend/            Vite app served by an ICP assets canister
test/backend.test.mjs    End-to-end tests against PocketIC (local replica)
```

## Prerequisites

- [dfx](https://internetcomputer.org/docs/building-apps/getting-started/install)
- Node.js 20+
- [mops](https://mops.one) (`npm i -g ic-mops`) for the Motoko `core` library

## Run locally

```bash
npm install
mops install
dfx start --background --clean
dfx deploy
```

dfx prints the frontend URL (`http://<frontend-id>.localhost:4943/`). Add
`live.html` to the URL for the live page.

For frontend hot-reload after one `dfx deploy`, run `npm run dev` and open http://localhost:5173.

## Tests

```bash
dfx build backend
npm test
```

## Deploy to mainnet

You need cycles on your identity (see `dfx cycles balance`).

```bash
dfx deploy --network ic
```

Your public pages will be at `https://<frontend-canister-id>.icp0.io/` and
`https://<frontend-canister-id>.icp0.io/live.html`.

## Admin tasks (controllers only)

```bash
# Export every pledge (names, partners, goals)
dfx canister call backend listPledges --network ic

# Remove a spam/mistaken entry by id
dfx canister call backend removePledge '(3)' --network ic

# Start a new year's count (old pledges are kept, but no longer counted)
dfx canister call backend setTargetYear '(2028)' --network ic
```

## Notes

- **"Real time"**: ICP has no server push, so the live page polls the
  `getStats` query every 3 s. Query calls are fast and cost nothing for the caller.
- **No login**: anyone can submit, which keeps it simple for a church or
  campus. The canister pays the small cycle cost of each submission. Abuse is limited by
  input caps, and you can delete entries with `removePledge`. If spam becomes a problem,
  add Internet Identity login and limit one pledge per principal.
- Data lives in stable memory (`persistent actor`), so it survives upgrades.
