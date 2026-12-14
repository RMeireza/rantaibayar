# What is mocked / not done (honest status)
- Atomic wave tx: SUBMITTED on testnet 2026-12-14, hash a853a93be4de6179ea61877c05ac046daace91c29217387784a4805e3d080c1f, ledger 6247872, MEMO_HASH 135da5a080c4ac7a783684fe1948f58d9061f17ad8d095c7e2736aa8d5194b6c, snapshot pre-image in proof/PROOF-DONUT-2026-12-14.json. Throwaway Friendbot accounts.
- Soroban escrow: donut basket (127 XLM, 6 payees, waves 0-4) deployed + fully released + closed refund 0 on testnet 2026-12-14, contract CA2QYVO5W26NTZC6IEMUHOFCXO7T2HH4FDQ47VQ6O7HF2NWOIMN6DX26, payer != coordinator, attest-before-release rejected DepNotReleased (#15), early release WAVE_LOCKED (#7). Earlier 9 XLM proof contract CCC5XSDVQZKABT42ZI5UUG5ZGPIGIWENERDTXCMPLO2R5QLNZRSU46FT also on testnet.
- Replan: unit-tested (cargo) but not exercised on testnet. Close exercised on testnet (refund 0 after full release).
- Delivery attestation: modeled + tested + recipient-signed on testnet; no real vendors, no pilot, no interviews yet (see MARKET.md).
- verify.html: static page, plan hash + Horizon memo check are vanilla JS; contract-state read uses the Stellar SDK CDN + Soroban RPC simulation.
- Deferred by design: USDC SAC plan, sponsored reserves, per-wave deadline/timeout, payer-triggered close (coordinator closes, payer is sole refund destination), blocker bond/slash, auth, mobile, branding, AI layer.
