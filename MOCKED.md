# What is mocked / not done (honest status)
- Soroban escrow contract: DEPLOYED on testnet 2026-12-14, contract CCC5XSDVQZKABT42ZI5UUG5ZGPIGIWENERDTXCMPLO2R5QLNZRSU46FT, proof tx hashes in README + contracts/rantai-escrow/proof/PROOF-2026-12-14.json. Testnet only, throwaway Friendbot accounts, 9 XLM proof basket (not the 127 XLM demo plan).
- Classic-payment memo tx hashes: none recorded; on-chain proof is the Soroban escrow run above. Replan/close are unit-tested (cargo) but not yet exercised on testnet.
- Destinations in example plan: placeholders filled at proof time with testnet G-addresses (`npm run setup:testnet` generates + Friendbot-funds throwaways; not yet run for a recorded proof).
- Atomic wave tx: builder + SDK unsigned-tx construction are real and tested offline; NO wave tx has been signed/submitted yet, so no tx hash or explorer tx link exists. Demo wave-1 output is a labelled tx plan with placeholder destinations.
- Delivery attestation: modeled + tested in engine/enforcer; no real vendors, no pilot names invented.
- Deferred by design: blocker bond/slash, USDC path payment, sponsored reserves, auth, mobile, branding, AI layer.
