# RantaiBayar (chain-pay) — dependency-aware payout waves on Stellar
**Pay suppliers in the order work actually unblocks. Never pay the courier before the flour.**
Small food sellers pay a chain from one pot. RantaiBayar models payouts as a DAG, releases wave by wave, and a wave unlocks only when the recipient attests the previous delivery. Each Stellar payment memo binds to the exact plan: `RB:<graphHash8>:w<wave>:<payoutId>`.
Built for Stellar Hacks: Full Orbit, Dec 2026. Testnet only, no real funds.

## Who buys this (B2B / cooperative, not a consumer wallet)
The buyer is the party who funds the pot and answers for it: a food
cooperative or warung group treasurer, a reseller-network or SME distributor
ops lead, or a small producer paying ingredient, production, packing, and
delivery vendors for one batch. Suppliers and couriers are recipients, not
the customer; they need no app beyond a Stellar account and one attestation
signature when a delivery lands. What the buyer gets that WhatsApp plus a
spreadsheet cannot give: (1) the batch budget is visibly escrowed up front,
so a supplier can check the money exists before starting; (2) release order
is enforced on-chain, so working capital cannot strand with a downstream
vendor who cannot start yet; (3) every payment and attestation is a signed,
timestamped record tied to the plan hash, usable when a delivery is disputed.
Honest status: no pilot, no interviews yet (`MARKET.md`); the donut basket
below is a testnet proof with throwaway accounts, not customer evidence.

## Architecture — two layers, one invariant
Deterministic engine (`engine.spec.md`, `src/rantaibayar.js`) plans waves and the
graph hash off-chain. Soroban escrow (`contracts/rantai-escrow/`) re-validates
every edge on-chain and holds funds. Classic atomic wave txs
(`src/atomic-wave.js`, MEMO_HASH = sha256 of the wave snapshot) are the
lightweight batch-audit mode; `index.html`/`verify.html` let judges check
hashes, Horizon memos, and escrow state read-only, no keys.

```mermaid
flowchart LR
  Flour["Wave 0: Flour 40"] --> Baker["Wave 1: Baker 30"]
  Sugar["Wave 0: Sugar 15"] --> Baker
  Baker --> Packer["Wave 2: Packer 10"]
  Packer --> Courier["Wave 3: Courier 12"]
  Courier --> Seller["Wave 4: Seller 20"]
  Baker -. "attests flour+sugar delivery" .-> Flour
  Courier -. "attests packer delivery" .-> Packer
```

## Trust and threat model
Actors: **payer** (the B2B/cooperative buyer who funds the basket),
**coordinator** (buyer's ops admin; may equal payer, proven separate on
testnet below), **supplier** (a node's recipient), **dependent recipient**
(the next vendor, who attests the supplier's delivery), the **contract**,
and the **token issuer** behind the SAC. The off-chain engine is untrusted:
the contract re-validates the graph, and the plan hash in memos/events lets
anyone check the escrowed basket is the plan they agreed to.

What each actor can and cannot do, as enforced today:
- **Coordinator** can release a wave only after every inbound edge is
  attested, replan unreleased nodes between waves, or close the basket.
  The coordinator cannot redirect funds (recipients/amounts are fixed at
  deposit, replan changes wave assignment only), cannot release early
  (`WaveLocked` #7), and cannot take the refund (sole destination: payer).
- **Dependent recipient** signs `attest(dep, dependent)` for their own
  inbound edges, only after the dep was released (`DepNotReleased` #15).
  A supplier cannot self-attest their own payout: auth must come from the
  dependent node's recipient, not the dep's payee (cargo auth tests run
  without `mock_all_auths`). There is no single milestone approver.
- **Payer** authorizes the deposit pull; after that, released payouts are
  final and pending funds return only via `close()`.

Residual risks, stated plainly (not solved in this build):
| Threat | What happens today | Mitigation / roadmap |
|---|---|---|
| Coordinator goes dark or refuses to release/close | Funds stay escrowed; nobody else can trigger release or refund | Per-wave deadline + payer-triggered close after timeout (roadmap, `MOCKED.md`) |
| Coordinator closes early, or payer+coordinator collude | Pending vendors go unpaid even if they delivered; refund goes to payer | Attestation events are public evidence for off-chain dispute; deadline/bond terms are buyer policy, not yet code |
| False attestation or attester-supplier collusion | Next wave unlocks on a signed claim; attestation proves who claimed delivery, not delivery quality | Buyer chooses attesters who lose if they lie (the dependent vendor); multi-attester/bond is roadmap |
| Attester withholds attestation (griefing/extortion) | Downstream wave stays locked; coordinator's only lever is close+refund | Timeout + coordinator override with public reason (roadmap) |
| Wave 0 paid before delivery | Head-of-chain suppliers have no deps, so wave 0 is releasable at deposit; exposure is bounded to wave 0 amounts | Keep wave 0 small / split head payments in plan design |
| Same person controls several recipient accounts (Sybil) | Attestation independence collapses; contract sees addresses, not people | Buyer-side vendor identity checks before deposit; not solvable on-chain alone |
| Key compromise (coordinator/payer/recipient) | Attacker inherits that actor's powers above; released funds are final | Multisig coordinator/payer accounts on Stellar; key hygiene is operator policy |
| Token issuer risk (e.g. USDC SAC) | Issuer freeze/clawback policy applies to escrowed funds; native XLM SAC has no issuer | Buyer picks the settlement asset at `init`; proof below uses native + self-issued test USDC, not Circle USDC |
| Contract bug / storage TTL expiry | No audit; persistent entries bump TTL ~10 days per write, a basket left untouched longer risks archival | Testnet only, capped at 32 nodes; audit + TTL keeper before any mainnet use |
| Privacy | Amounts, recipients, timing, and plan hash are public on-chain | Acceptable for cooperative audit; do not put personal data in memos |

## Enforced invariants
| Risk | Invariant | Verified where |
|---|---|---|
| Premature downstream payout | `release` fails `Error(Contract, #7)` WAVE_LOCKED until every inbound edge is attested | cargo test + donut proof simulations |
| Attesting undelivered work | `attest` fails `Error(Contract, #15)` DepNotReleased before dep payout | cargo test + donut proof |
| Circular / invalid graph | deps must sit in strictly earlier waves; waves contiguous from 0; max 32 nodes | contract validation + 20 golden fixtures |
| Supplier self-attestation | attest requires dependent recipient auth, not the payee of the dep | cargo auth tests (no mock_all_auths) |
| Coordinator redirect / replan bypass | replan cannot change recipient/amount/deps or move a node into its dep's wave to skip attestation | cargo trust tests |
| Abandoned batch | `close()` refunds exact pending remainder to payer, seals basket | testnet close-refund proof below |
| Rounding / double-spend | integer base-unit conservation; wave already-released check; MEMO_HASH binds snapshot | npm test + Horizon verify |

## What works (confirmable)
- Deterministic engine per `engine.spec.md` v1: waves, top blocker, critical path, attestation gating, graph hash.
- 20 golden fixtures (`fixtures/`) + CI (`.github/workflows/test.yml`).
- One-command demo incl. rejected early-release proof: `npm run demo`
- Tests: `npm test` — 31/31 (incl. trust-model tests); contract `cargo test` 14/14 (incl. attest-before-release rejection, auth tests without mock_all_auths, and coordinator/supplier trust tests: replan cannot bypass attestation or redirect funds, unauthenticated close fails, supplier cannot self-attest) (engine, enforcer invariant, golden fixtures, Horizon memo parser, atomic wave builder).
- Atomic wave settlement builder (`src/atomic-wave.js`): one Stellar tx per wave, one payment op per payout (all-or-nothing in one ledger close), `MEMO_HASH` = SHA-256 of the canonical wave snapshot (plan, wave, critical path, sorted payouts, stroop totals) for pre-image inspection against Horizon. Exact stroop math, conservation across waves tested. Submitted on testnet 2026-12-14: wave-1 atomic tx (flour 40 + sugar 15 XLM, one tx) https://stellar.expert/explorer/testnet/tx/a853a93be4de6179ea61877c05ac046daace91c29217387784a4805e3d080c1f ledger 6247872, MEMO_HASH `135da5a080c4ac7a783684fe1948f58d9061f17ad8d095c7e2736aa8d5194b6c` = sha256 of the canonical snapshot recorded in `proof/PROOF-DONUT-2026-12-14.json`.
- One-click testnet setup: `npm run setup:testnet` creates throwaway keypairs (payer + one per payout), Friendbot-funds them, prints public keys + stellar.expert account links, writes secrets only to `.env.local` (mode 600, gitignored). `--dry-run` previews with no keys/network.
- Horizon read-back verify (no DB): `node src/verify-horizon.mjs <testnetTxHash...>` re-derives released set from memos.
- Soroban escrow enforcing the same invariant on-chain: `contracts/rantai-escrow/` (`cargo test` 14/14 incl. SAC balances, WAVE_LOCKED, DepNotReleased, recipient-auth, close refund, trust tests). Donut basket proof below; static `verify.html` recomputes the plan hash, checks the Horizon memo, and reads escrow state via RPC — no terminal needed.
## What's mocked
See `MOCKED.md`. Short version: atomic wave tx AND donut-basket escrow are submitted/deployed on testnet with recorded hashes; accounts are throwaway Friendbot, no real vendors, no pilot yet (see `MARKET.md`).
## What's next
Sponsored reserves, per-wave deadline/timeout, payer-triggered close (coordinator closes, payer is sole refund destination), Circle USDC on mainnet, market interviews/pilot (see `MARKET.md`).
## Run
Node >=20, zero deps for core.
```bash
npm test
npm run demo
```
Demo output includes graphHash, waves, `release(courier) -> WAVE_LOCKED`, flour+sugar release+attest, baker unlock, and the atomic wave-1 tx plan (2 ops, 55 XLM, MEMO_HASH); the submitted version with real destinations is recorded in `proof/PROOF-DONUT-2026-12-14.json`. Re-run the whole proof: `npm run proof:donut`.
## Soroban escrow — deployed on testnet (2026-12-14)
Contract: [`CCC5XSDVQZKABT42ZI5UUG5ZGPIGIWENERDTXCMPLO2R5QLNZRSU46FT`](https://stellar.expert/explorer/testnet/contract/CCC5XSDVQZKABT42ZI5UUG5ZGPIGIWENERDTXCMPLO2R5QLNZRSU46FT)
(`contracts/rantai-escrow/`, soroban-sdk 30, `cargo test` 14/14, wasm 11,824 bytes optimized; the Dec 17 trust tests are test-only, deployed contract code unchanged.)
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

## Close-refund + USDC SAC proofs (2026-12-14)
Full record: `proof/PROOF-CLOSE-USDC-2026-12-14.json`; re-run `npm run proof:close-usdc`
(fresh throwaway Friendbot accounts each run).
- Partial release then close (native XLM SAC): escrow
  [CCCC5K62T7VCHQTOL74Z7T6BQEXFDSTOQ5MORDIIZ2ZPKMWFPBET6XEA](https://stellar.expert/explorer/testnet/contract/CCCC5K62T7VCHQTOL74Z7T6BQEXFDSTOQ5MORDIIZ2ZPKMWFPBET6XEA),
  9 XLM basket, wave 0 (4 XLM) released, wave 1 never attested,
  close refunded exactly 5 XLM to payer:
  [close tx b1980393…](https://stellar.expert/explorer/testnet/tx/b1980393f62fee6a9e01259cb65604fb181e5da1660af3650b44f0ae3f277ded).
- USDC SAC settlement (self-issued testnet USDC asset, not Circle USDC):
  SAC [CBZ77ZXM5LEDE5ML2VXFVFQHW72UPAR4LMEKT4N4YFV4CYD6CVBLSRUS](https://stellar.expert/explorer/testnet/contract/CBZ77ZXM5LEDE5ML2VXFVFQHW72UPAR4LMEKT4N4YFV4CYD6CVBLSRUS),
  escrow [CCHI3R4FM7PAB4I5BSQ6KZ3IQTKPPKQXPMLT7LPMX36TS56T57FDT2IF](https://stellar.expert/explorer/testnet/contract/CCHI3R4FM7PAB4I5BSQ6KZ3IQTKPPKQXPMLT7LPMX36TS56T57FDT2IF),
  40 USDC basket: deposit → release wave 0 (15) → baker attests →
  release wave 1 (25) → close refund 0. Tx hashes in proof file.
- Judge UI: `index.html` (visual waves + read-only verification), live on
  GitHub Pages: https://rmeireza.github.io/rantaibayar/ (verify page:
  https://rmeireza.github.io/rantaibayar/verify.html).
- Demo video: https://youtu.be/nEzBedMOD_o
