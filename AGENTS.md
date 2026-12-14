# RantaiBayar — run steps for judges / agents

Testnet only. No real funds, no mainnet keys anywhere in this repo.

```bash
npm test            # engine, fixtures, enforcer, atomic wave builder
npm run demo        # waves, top blocker, WAVE_LOCKED rejection, wave-1 tx plan
```

Verify the recorded testnet proof without a terminal: open `verify.html`,
paste a plan JSON (or use the bundled donut plan), paste the atomic wave tx
hash from `proof/PROOF-DONUT-2026-12-14.json`, and compare the MEMO_HASH
against Horizon. The page also reads escrow state (`get_basket`,
`wave_releasable`) from Soroban testnet RPC.

Re-run the full donut proof (fresh throwaway Friendbot accounts, atomic
wave-1 payment tx + fresh Soroban escrow, payer != coordinator):

```bash
npm install         # optional @stellar/stellar-sdk
node src/proof-donut.mjs
```

Contract tests:

```bash
cd contracts/rantai-escrow && cargo test
```

Honest status of what is mocked/deferred: `MOCKED.md`.
