# RantaiBayar (chain-pay) — dependency-aware payout waves on Stellar
**Pay suppliers in the order work actually unblocks. Never pay the courier before the flour.**
Small food sellers pay a chain from one pot. RantaiBayar models payouts as a DAG, releases wave by wave, and a wave unlocks only when the recipient attests the previous delivery. Each Stellar payment memo binds to the exact plan: `RB:<graphHash8>:w<wave>:<payoutId>`.
Built for Stellar Hacks: Full Orbit, Dec 2026. Testnet only, no real funds.
## What works (confirmable)
- Deterministic engine per `engine.spec.md` v1: waves, top blocker, critical path, attestation gating, graph hash.
- 20 golden fixtures (`fixtures/`) + CI (`.github/workflows/test.yml`).
- One-command demo incl. rejected early-release proof: `npm run demo`
- Tests: `npm test` — 28/28 (engine, enforcer invariant, golden fixtures, Horizon memo parser, atomic wave builder).
- Atomic wave settlement builder (`src/atomic-wave.js`): one Stellar tx per wave, one payment op per payout (all-or-nothing in one ledger close), `MEMO_HASH` = SHA-256 of the canonical wave snapshot (plan, wave, critical path, sorted payouts, stroop totals) for pre-image inspection against Horizon. Exact stroop math, conservation across waves tested. With optional `@stellar/stellar-sdk` installed it builds a real unsigned multi-op tx offline (tested); submit is a separate explicit step.
- One-click testnet setup: `npm run setup:testnet` creates throwaway keypairs (payer + one per payout), Friendbot-funds them, prints public keys + stellar.expert account links, writes secrets only to `.env.local` (mode 600, gitignored). `--dry-run` previews with no keys/network.
- Horizon read-back verify (no DB): `node src/verify-horizon.mjs <testnetTxHash...>` re-derives released set from memos.
- Soroban escrow enforcing the same invariant on-chain: `contracts/rantai-escrow/` (`cargo test` 7/7 incl. SAC balances, WAVE_LOCKED, close refund).
## What's mocked
See `MOCKED.md`. Short version: Soroban escrow IS deployed on testnet (below) with recorded tx hashes; example plan destinations are still placeholders and no real vendors are involved.
## What's next
Stablecoin (USDC SAC) plans, replan/close testnet proof, tiny verify UI reading contract state.
## Run
Node >=20, zero deps for core.
```bash
npm test
npm run demo
```
Demo output includes graphHash, waves, `release(courier) -> WAVE_LOCKED`, flour+sugar release+attest, baker unlock, and the atomic wave-1 tx plan (2 ops, 55 XLM, MEMO_HASH) labelled plan-only until a real submit returns a hash.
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
