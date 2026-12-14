# Incident Credit Desk

[Open the live demo](https://mieayam9.github.io/incident-credit-desk/). No wallet is needed to view the two finalized receipts.

A GenLayer Projects prototype for engineering operations teams. Turn a resolved GitHub Actions incident into a durable, reproducible advisory SLA receipt. No billing, escrow, payouts, or claims against GitHub.

## Actual workflow

1. Paste the deployed Studio Dev address into the app and select an incident. Reading the immutable policy and finalized receipt uses genlayer-js, without a wallet.
2. If the incident has no receipt, prepare the test transaction. The app requires chain 61997 and estimates the test fee before opening signing. It sends zero user value.
3. The GenLayer leader fetches the fixed official GitHub Status feed, validates the incident and computes eligibility. Validators independently fetch and recompute the same canonical result. A finalized decision is persisted by exact incident ID and rendered by the app.
4. Repeat reads require no new transactions. The consensus receipt, not a browser calculation, is the application result.

The demo threshold is 30 minutes, credit 500 basis points (5%) for a resolved major/critical incident with GitHub Actions listed. A complete but ineligible observation yields a zero-credit receipt. Open, missing, conflicting, malformed or unavailable source evidence does not create a receipt. The immutable first accepted observation is not refreshed after provider corrections. The feed retains only recent incidents. This is a provider-reported incident window (not account downtime), and the impact is the incident-wide rating. A single authoritative publisher is not corroboration of the provider's claims.

## Run locally

```sh
npm ci
npm test
npm run dev
npm run build
```

Use a GenLayer Studio Dev full-consensus deployment of `contracts/incident_credit_desk.py` initialized with `30`, `500`. For read-only review, append `?contract=0x…` to the page URL. Approve test transactions in the wallet yourself. The app refuses an estimated fee above 0.2 test GEN.

## Check the contract

```sh
python3.12 -m pip install -r requirements.txt
curl -fsS https://www.githubstatus.com/api/v2/incidents.json -o /tmp/incident-feed.json
GENVM_VERSION=v0.6.0-rc19 DESK_LIVE_FEED=/tmp/incident-feed.json python -m pytest -q
```

Live-feed replay uses recent official records; run without `DESK_LIVE_FEED` if the two December samples have aged out. With the tested Dec 14 capture: [53t083fsgv4t](https://www.githubstatus.com/incidents/53t083fsgv4t) had a 2,400.696-second window and qualified; [07jlls0lbzmr](https://www.githubstatus.com/incidents/07jlls0lbzmr) had a 930.256-second window and did not qualify.

## Current verification

12 Direct Mode tests (including source replay and falsified validator decisions), 3 front-end unit tests, production build, official Studio Dev schema response verified. Studio Dev deployment and both live frontend tests verified.

Deployment: [contract](https://explorer-studio-dev.genlayer.com/address/0x88b9f15B7337069313956a04f65Da17441599CeB) · [finalized deploy transaction](https://explorer-studio-dev.genlayer.com/tx/0x4202f6c1368c68250511542798a31d413eaceafc687e94f1501f984abcbfeefe).

## Finalized Studio Dev evidence (14 Dec 2026)

- Contract: https://explorer-studio-dev.genlayer.com/address/0x88b9f15B7337069313956a04f65Da17441599CeB
- Full Consensus deployment: https://explorer-studio-dev.genlayer.com/tx/0x4202f6c1368c68250511542798a31d413eaceafc687e94f1501f984abcbfeefe
- Frontend test #1: https://explorer-studio-dev.genlayer.com/tx/0x34572f8b9de16427ddf80b6efa854f54f62002b0cd3088fc4bec261aac4d1f19 — finalized; app read back 40.01 minutes and 5% advisory credit.
- Frontend test #2: https://explorer-studio-dev.genlayer.com/tx/0xbfc41263e3e6c6748f2ae7c0b2321ed9fb3ce1fce72c611e71191c0126804b3e — finalized; app read back 15.50 minutes and 0% advisory credit (duration below 30 minutes). The transaction succeeded; the incident did not qualify.

Both writes were initiated by the web app and approved in OKX on Studio Dev (61997). Neither case represents a real refund.
