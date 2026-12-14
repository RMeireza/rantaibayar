# RantaiBayar (chain-pay) — dependency-aware payout waves on Stellar
**Pay suppliers in the order work actually unblocks. Never pay the courier before the flour.**
Small food sellers pay a chain from one pot. RantaiBayar models payouts as a DAG, releases wave by wave, and a wave unlocks only when the recipient attests the previous delivery. Each Stellar payment memo binds to the exact plan: `RB:<graphHash8>:w<wave>:<payoutId>`.
Built for Stellar Hacks: Full Orbit, Dec 2026. Testnet only, no real funds.
## What works (confirmable)
- Deterministic engine per `engine.spec.md` v1: waves, top blocker, critical path, attestation gating, graph hash.
- 20 golden fixtures (`fixtures/`) + CI (`.github/workflows/test.yml`).
- One-command demo incl. rejected early-release proof: `npm run demo`
- Tests: `npm test` — 28/28; contract `cargo test` 10/10 (incl. attest-before-release rejection + auth tests without mock_all_auths) (engine, enforcer invariant, golden fixtures, Horizon memo parser, atomic wave builder).
- Atomic wave settlement builder (`src/atomic-wave.js`): one Stellar tx per wave, one payment op per payout (all-or-nothing in one ledger close), `MEMO_HASH` = SHA-256 of the canonical wave snapshot (plan, wave, critical path, sorted payouts, stroop totals) for pre-image inspection against Horizon. Exact stroop math, conservation across waves tested. Submitted on testnet 2026-12-14: wave-1 atomic tx (flour 40 + sugar 15 XLM, one tx) https://stellar.expert/explorer/testnet/tx/a853a93be4de6179ea61877c05ac046daace91c29217387784a4805e3d080c1f ledger 6247872, MEMO_HASH `135da5a080c4ac7a783684fe1948f58d9061f17ad8d095c7e2736aa8d5194b6c` = sha256 of the canonical snapshot recorded in `proof/PROOF-DONUT-2026-12-14.json`.
- One-click testnet setup: `npm run setup:testnet` creates throwaway keypairs (payer + one per payout), Friendbot-funds them, prints public keys + stellar.expert account links, writes secrets only to `.env.local` (mode 600, gitignored). `--dry-run` previews with no keys/network.
- Horizon read-back verify (no DB): `node src/verify-horizon.mjs <testnetTxHash...>` re-derives released set from memos.
- Soroban escrow enforcing the same invariant on-chain: `contracts/rantai-escrow/` (`cargo test` 10/10 incl. SAC balances, WAVE_LOCKED, DepNotReleased, recipient-auth, close refund). Donut basket proof below; static `verify.html` recomputes the plan hash, checks the Horizon memo, and reads escrow state via RPC — no terminal needed.
## What's mocked
See `MOCKED.md`. Short version: atomic wave tx AND donut-basket escrow are submitted/deployed on testnet with recorded hashes; accounts are throwaway Friendbot, no real vendors, no pilot yet (see `MARKET.md`).
## What's next
Stablecoin (USDC SAC) plans, sponsored reserves, per-wave deadline/timeout, payer-triggered close, market interviews/pilot (see `MARKET.md`).
## Run
Node >=20, zero deps for core.
```bash
npm test
npm run demo
```
Demo output includes graphHash, waves, `release(courier) -> WAVE_LOCKED`, flour+sugar release+attest, baker unlock, and the atomic wave-1 tx plan (2 ops, 55 XLM, MEMO_HASH); the submitted version with real destinations is recorded in `proof/PROOF-DONUT-2026-12-14.json`. Re-run the whole proof: `npm run proof:donut`.
## Soroban escrow — deployed on testnet (2026-12-14)
Contract: [`CCC5XSDVQZKABT42ZI5UUG5ZGPIGIWENERDTXCMPLO2R5QLNZRSU46FT`](https://stellar.expert/explorer/testnet/contract/CCC5XSDVQZKABT42ZI5UUG5ZGPIGIWENERDTXCMPLO2R5QLNZRSU46FT)
(`contracts/rantai-escrow/`, soroban-sdk 30, `cargo test` 7/7, wasm 11,824 bytes optimized.)
Proof run (`contracts/rantai-escrow/proof/proof.mjs`, throwaway Friendbot accounts, 9 testnet XLM escrowed via native SAC):
- deposit: https://stellar.expert/explorer/testnet/tx/f3a939e31e8b63e5095c18dfb505c405d7cd7651c4a2c4992faa4444ebae726f
- early release wave 1 simulation: rejected `Error(Contract, #7)` = WAVE_LOCKED
- release wave 0: https://stellar.expert/explorer/testnet/tx/31f7a3fe100e79a4fdf2cb1812e7f168c48d96c4ebafb89b72b342e947a31d8a
- attest (recipient): https://stellar.expert/explorer/testnet/tx/1604de5afa550cf7c7b88dfb700a335a0235e943c35ac4fb214543f2700cda85
- release wave 1: https://stellar.expert/explorer/testnet/tx/7bb94974b8759e5ce4a4cf9c8808c23cb2423d011413e2e377ca935741352093
Full record: `contracts/rantai-escrow/proof/PROOF-2026-12-14.json`.
## License
MIT

## Donut basket proof — atomic tx + escrow, payer != coordinator (2026-12-14)
Full record: `proof/PROOF-DONUT-2026-12-14.json` (public keys + hashes only).
- Atomic wave-1 payment tx: https://stellar.expert/explorer/testnet/tx/a853a93be4de6179ea61877c05ac046daace91c29217387784a4805e3d080c1f (2 payment ops, 55 XLM, MEMO_HASH = sha256(snapshot), snapshot pre-image in proof file; check it in `verify.html`).
- Fresh escrow contract (patched `attest` requires dep Released): https://stellar.expert/explorer/testnet/contract/CA2QYVO5W26NTZC6IEMUHOFCXO7T2HH4FDQ47VQ6O7HF2NWOIMN6DX26
- Basket = the demo donut plan itself: 127 testnet XLM, 6 payees, waves 0-4. Payer `GAS32JHFJSRTYAIVZDBYCYR5BHJK22MNC5GIFMFZVXJRBEGG7HTLCRQ4` != coordinator `GCUEO56AXT674RRMKCPV4X2ZI6PT5NH3DMSZS3A42GKZVZAMHPQNQ53L`.
- deposit: https://stellar.expert/explorer/testnet/tx/406950cb5303685abbf646fca3b28bae21181ad2d9f82718e87f929d5ab464ae
- attest before dep release (simulation): rejected `Error(Contract, #15)` DepNotReleased; early release wave 1 (simulation): rejected `Error(Contract, #7)` WAVE_LOCKED.
- releases wave0-4 + 5 recipient-signed attests + close refund 0: tx hashes in proof file. Basket closed, all waves paid in order.
- Why this isn't a milestone escrow: release is gated per dependency edge by the recipient's attestation and the contract re-validates every edge; there is no single milestone approver, and the wave payment memo binds to the exact plan snapshot.
