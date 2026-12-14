# DoraHacks submission pack — RantaiBayar (draft fields, paste-ready)

Hackathon: Stellar Hacks: Full Orbit
Deadline: Dec 29 2026 20:00 UTC = Dec 30 03:00 WIB (submit target Dec 28)
Prize: $10,000 in XLM, top 10 paid.

## Project name
RantaiBayar

## Tagline / one-liner
Dependency-aware payout waves on Stellar: pay suppliers in the order work actually unblocks.

## Description (paste)
Small food sellers and resellers in Indonesia pay a chain of people from one pot:
flour and sugar suppliers, the baker, the packer, the courier, the stall seller.
Pay out of order and money sits idle with someone who cannot start yet. Pay the head
of the chain late and everyone downstream waits.

RantaiBayar models a payout plan as a dependency graph and does the math
deterministically: payout waves, the top blocker ranked by downstream payouts and
money at stake, the amount-weighted critical path, and exactly which payouts are
releasable right now given what is confirmed done. Only the releasable wave becomes
Stellar payment intents, each carrying a short memo (RB:plan:payout) so every
on-chain payment traces back to its place in the plan.

Demo plan: a warung donut supply chain, 127 testnet XLM across 6 payouts.
Wave 1 (flour, sugar) releases first; the baker unlocks only after both suppliers
are confirmed; packer, courier and seller follow. The engine names flour as top
blocker: it unblocks 4 downstream payouts with 112 XLM at stake.

Why Stellar: fast, cheap payments with text memos make per-node traceability
practical for micro-payouts, and testnet/Friendbot lets judges verify real
transactions with zero real funds. The Soroban escrow enforcing release on-chain is already deployed on testnet (contract CCC5XSDVQZKABT42ZI5UUG5ZGPIGIWENERDTXCMPLO2R5QLNZRSU46FT): early release of wave 1 was rejected WAVE_LOCKED, then attestation unlocked it. Roadmap: stablecoin plans and capped agent execution of releasable waves.

## Tech / tags
Stellar, Soroban, Rust, Horizon, payments, memos, Node.js, deterministic agent, supply chain, Indonesia

## Repo
Public GitHub repo: https://github.com/RMeireza/rantaibayar — README has run instructions; verify.html checks the proof in-browser.
One-command demo: `npm run demo` · Tests: `npm test` (28 passing)

## Stellar proof
Atomic wave-1 tx: https://stellar.expert/explorer/testnet/tx/a853a93be4de6179ea61877c05ac046daace91c29217387784a4805e3d080c1f (MEMO_HASH = sha256 snapshot, pre-image in proof/PROOF-DONUT-2026-12-14.json)
Donut escrow contract: https://stellar.expert/explorer/testnet/contract/CA2QYVO5W26NTZC6IEMUHOFCXO7T2HH4FDQ47VQ6O7HF2NWOIMN6DX26 (127 XLM, 6 payees, payer != coordinator, waves 0-4 released in order, close refund 0; attest-before-release rejected #15, early release rejected #7 WAVE_LOCKED)

## Demo video (optional per rules)
Script (<2 min): 0:00 problem (paying courier before flour) -> 0:20 plan JSON ->
0:40 npm run demo, waves + top blocker -> 1:10 advance flour,sugar, baker unlocks ->
1:30 testnet tx on explorer with memo -> 1:50 roadmap line. Phone screen record + music.

## Azeriem tap list
1. DoraHacks register + screenshot rules/eligibility/fee (confirm Indonesia + solo + free).
2. Approve public repo publish.
3. Optional: record demo video from script.
4. Final submit tap by Dec 28 (hard deadline Dec 30 03:00 WIB).


## Gemini-filtered upgrade Dec14 (atomic settlement)
Atomic multi-op wave tx builder: wave = one Stellar transaction, payment op per payout, MEMO_HASH sha256 of canonical wave snapshot, exact stroop conservation, diamond/tie-break/cycle tests. Friendbot one-click setup (`npm run setup:testnet`, secrets env-file only). SDK optional dep; unsigned multi-op tx builds offline in tests (28/28). SUBMITTED on testnet 2026-12-14: tx a853a93be4de6179ea61877c05ac046daace91c29217387784a4805e3d080c1f, snapshot pre-image in proof file.

## Venice-filtered upgrade Dec14
Evidence-first: spec v1 + 20 golden fixtures + CI, attestation gating, graph-hash memos, rejected early-release demo proof, Horizon verify script, MOCKED.md. Soroban escrow deployed testnet Dec14 with recorded contract ID/tx hashes (see README). Deadline Dec30 03:00 WIB (=Dec29 15:00 UTC-5). Demo script: waves -> WAVE_LOCKED early release -> attest flour/sugar -> baker unlocks -> Horizon verify.

## Venice-fix upgrade Dec14 (evening)
Atomic wave tx submitted + snapshot recorded; donut basket escrow proof (127 XLM, payer != coordinator, close refund 0); attest() patched to require dep Released (#15) + auth tests without mock_all_auths (cargo 10/10, cargo CI job); verify.html static proof checker; LICENSE, AGENTS.md, MARKET.md added; package.json private flag dropped.
