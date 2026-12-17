# Soroban Escrow — implemented + deployed on testnet
Implementation: `rantai-escrow/` (Rust, soroban-sdk 30, cargo test 14/14 incl. trust tests).
Deployed 2026-12-14 testnet: CCC5XSDVQZKABT42ZI5UUG5ZGPIGIWENERDTXCMPLO2R5QLNZRSU46FT
Proof tx hashes + WAVE_LOCKED simulation: root README and
`rantai-escrow/proof/PROOF-2026-12-14.json`. Interface table:
`rantai-escrow/README.md`. Invariant: release(w) iff every inbound edge
into w attested by the dependent node's recipient; else WaveLocked (#7),
no funds move. Deposit pulls SAC total payer->contract; release pays
nodes; close refunds pending remainder to payer and seals basket.
