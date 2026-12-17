# DoraHacks submission pack — RantaiBayar (draft fields, paste-ready)

Hackathon: Stellar Hacks: Full Orbit
Deadline: Dec 29 2026 20:00 UTC = Dec 30 03:00 WIB (submit target Dec 28)
Prize: $10,000 in XLM, top 10 paid.

## Project name
RantaiBayar

## Tagline / one-liner
Dependency-aware payout waves on Stellar: pay suppliers in the order work actually unblocks.

## Description (paste)
The buyer is the party funding the pot: a food cooperative or warung-group treasurer, a reseller-network/distributor ops lead, or a small producer in Indonesia paying a chain of people for one batch:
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

Trust model: the coordinator can release only attested waves, replan unreleased nodes between waves, or close with refund solely to the payer; recipients/amounts are fixed at deposit and a supplier cannot self-attest (the dependent recipient signs). Residual risks are stated in the README threat table (coordinator liveness, false/withheld attestation, wave-0 exposure, Sybil recipients); no pilot yet.

Why Stellar: fast, cheap payments with text memos make per-node traceability
practical for micro-payouts, and testnet/Friendbot lets judges verify real
transactions with zero real funds. The Soroban escrow enforcing release on-chain is already deployed on testnet (donut basket contract CA2QYVO5W26NTZC6IEMUHOFCXO7T2HH4FDQ47VQ6O7HF2NWOIMN6DX26, 127 XLM, payer != coordinator): early release was rejected WAVE_LOCKED, attestation unlocked waves in order, close refund 0. Roadmap: stablecoin plans and capped agent execution of releasable waves.

## Tech / tags
Stellar, Soroban, Rust, Horizon, payments, memos, Node.js, deterministic agent, supply chain, Indonesia

## Repo
Public GitHub repo: https://github.com/RMeireza/rantaibayar — README has run instructions; verify.html checks the proof in-browser.
One-command demo: `npm run demo` · Tests: `npm test` (31 passing), contract `cargo test` 14/14 incl. trust tests

## Stellar proof
Atomic wave-1 tx: https://stellar.expert/explorer/testnet/tx/a853a93be4de6179ea61877c05ac046daace91c29217387784a4805e3d080c1f (MEMO_HASH = sha256 snapshot, pre-image in proof/PROOF-DONUT-2026-12-14.json)
Donut escrow contract: https://stellar.expert/explorer/testnet/contract/CA2QYVO5W26NTZC6IEMUHOFCXO7T2HH4FDQ47VQ6O7HF2NWOIMN6DX26 (127 XLM, 6 payees, payer != coordinator, waves 0-4 released in order, close refund 0; attest-before-release rejected #15, early release rejected #7 WAVE_LOCKED)

## Demo video (optional per rules)
DONE: https://youtu.be/nEzBedMOD_o
Live judge UI (GitHub Pages): https://rmeireza.github.io/rantaibayar/
Verify page: https://rmeireza.github.io/rantaibayar/verify.html

## Status / azeriem tap list (updated Dec 16 audit)
DONE: DoraHacks submitted Dec 14 night, editable to Dec 30 03:00 WIB;
public repo RMeireza/rantaibayar; Pages live and linked in DoraHacks Build
Dec 15; demo video https://youtu.be/nEzBedMOD_o linked in Build, confirmed
by screenshot Dec 15. Paste description now leads with donut-escrow
CA2QYVO5... (Dec 16 local fix; reaches judges only if DoraHacks text edited).
OPEN verify-only: DoraHacks description text itself (does it lead with
CA2QYVO5... or older CCC5XSDV...?) and YouTube description (no passkey
claim). Hard deadline Dec 30 03:00 WIB; optional edit well before Dec 28.


## Gemini-filtered upgrade Dec14 (atomic settlement)
Atomic multi-op wave tx builder: wave = one Stellar transaction, payment op per payout, MEMO_HASH sha256 of canonical wave snapshot, exact stroop conservation, diamond/tie-break/cycle tests. Friendbot one-click setup (`npm run setup:testnet`, secrets env-file only). SDK optional dep; unsigned multi-op tx builds offline in tests (31/31 with trust-model tests). SUBMITTED on testnet 2026-12-14: tx a853a93be4de6179ea61877c05ac046daace91c29217387784a4805e3d080c1f, snapshot pre-image in proof file.

## Venice-filtered upgrade Dec14
Evidence-first: spec v1 + 20 golden fixtures + CI, attestation gating, graph-hash memos, rejected early-release demo proof, Horizon verify script, MOCKED.md. Soroban escrow deployed testnet Dec14 with recorded contract ID/tx hashes (see README). Deadline Dec30 03:00 WIB (=Dec29 15:00 UTC-5). Demo script: waves -> WAVE_LOCKED early release -> attest flour/sugar -> baker unlocks -> Horizon verify.

## Venice-fix upgrade Dec14 (evening)
Atomic wave tx submitted + snapshot recorded; donut basket escrow proof (127 XLM, payer != coordinator, close refund 0); attest() patched to require dep Released (#15) + auth tests without mock_all_auths (cargo 14/14 incl. Dec 17 trust tests, cargo CI job); verify.html static proof checker; LICENSE, AGENTS.md, MARKET.md added; package.json private flag dropped.

## GitHub About suggestion (azeriem tap, repo Settings / About gear)
Description: Dependency-aware payout waves on Stellar for cooperatives and SME supply chains: escrowed batch budgets release only on recipient-attested delivery. Soroban + Horizon, testnet proof included.
Website: https://rmeireza.github.io/rantaibayar/
Topics: stellar, soroban, escrow, supply-chain, payments, indonesia, cooperative, dag
