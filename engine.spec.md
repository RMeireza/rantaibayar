# RantaiBayar Engine Spec v1 (spec_version: 1)
Deterministic = same input bytes => same waves, same graph hash, every run, any machine.
## Input
Plan {id, asset, payouts:[{id,payee,amount>0,dependsOn:[ids]}]}. Ids unique; deps must exist; no self-dep; DAG (cycle rejected).
## Waves
Kahn topological levels; wave 1 = no deps; ties sorted by id ascending. Wave N unlocks only when every dep in earlier waves is attested.
## Attestation (release precondition)
Paid != delivered. A payout is releasable iff every dependency is attested by the recipient of that dependency's delivery. Wave-1 releasable after deposit.
## Impact / critical path
Impact = transitive downstream count, tie-break total money at stake desc, then id. Critical path = amount-weighted longest chain, tie-break lexicographic path.
## Graph hash + memo
SHA-256 over canonical JSON {spec:1,id,asset,payouts sorted by id, deps sorted}. Memo `RB:<hash8>:w<wave>:<payoutId>` <=28 bytes (Stellar text memo cap), binds payment to exact plan+wave.
## Enforcer invariant
release(id) succeeds iff deposited>=amount AND all deps attested AND not already released. Else typed error WAVE_LOCKED / ALREADY_RELEASED / INSUFFICIENT_ESCROW / UNKNOWN_PAYOUT. attest(id) only after release, by recipient side.
## Golden fixtures
fixtures/f01..f20 + fixtures/golden.json (hash, waves, critical path, top blocker, releasable). CI runs them; any drift fails build.
