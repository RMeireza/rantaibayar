# rantai-escrow — Soroban dependency-wave escrow

Enforces on-chain what the RantaiBayar engine plans off-chain:
`release(wave)` pays only when every inbound dependency edge into that
wave has been attested by the dependent node's recipient. Early release
fails `WaveLocked` (error 7) and moves nothing.

## Interface

| fn | auth | effect |
|---|---|---|
| `init(coordinator, token)` | coordinator | one-time setup; `token` is the SAC settlement asset |
| `deposit(BasketInput) -> wave_count` | payer | validates graph (deps in strictly earlier waves, contiguous waves, ≤32 nodes, 32-byte graph hash), records nodes, pulls basket total payer → contract via SAC `transfer` |
| `attest(dep, dependent)` | dependent's recipient | marks edge dep→dependent delivered; double-attest rejected |
| `release(wave) -> Vec<node_id>` | coordinator | invariant check, then pays each node in wave contract → recipient |
| `replan(assignment, new_hash) -> wave_count` | coordinator | reassigns unreleased nodes; released pinned; exact-length assignment |
| `close() -> refund` | coordinator | refunds all pending nodes to payer, seals basket (`BasketClosed` after) |
| `get_basket / get_node / get_wave / is_attested / wave_releasable` | — | judge/verify-page reads |

Events: `deposit`, `attest`, `release`, `replan`, `close`.
Errors: see `Error` enum in `src/lib.rs` (WaveLocked = 7).
Amounts are SAC base units (stroops for native XLM). One basket per
contract instance. No bond/slash by design.

## Build / test

```bash
cargo test            # host tests incl. SAC balances, WAVE_LOCKED, close refund
stellar contract build  # wasm (needs stellar CLI + wasm32 target)
```

soroban-sdk pinned `30` in Cargo.toml (23 no longer compiles against
current transitive deps; try_* error shape changed accordingly).
Deployed on testnet 2026-12-14:
CCC5XSDVQZKABT42ZI5UUG5ZGPIGIWENERDTXCMPLO2R5QLNZRSU46FT
Proof: `proof/proof.mjs` + `proof/PROOF-2026-12-14.json` (deposit,
WAVE_LOCKED early-release simulation, release wave0, attest, release
wave1). Stellar CLI in this VM could not reach RPC through the egress
proxy, so deployment used @stellar/stellar-sdk 17.5.0 via
soroban-testnet.stellar.org; wasm built with stellar-cli 30.0.1.
