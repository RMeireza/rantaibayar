# Stellar Hacks: Full Orbit — Build Brief (azeriem, solo)

Built Dec 14 2026. DoraHacks: https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail

## Verified rules (mirrors; DoraHacks page itself returned HTTP 405 to fetch)
Sources: HackathonRadar + RiseIn full-text mirrors of the official description (crawled Dec 14),
Eventbrite listing, devgrantsdaily summary. Official Rules page not yet read directly — see Unverified.

- Prize pool $10,000 paid in XLM, top 10: $3,000 / $2,000 / $1,250 / $1,000 / $750 / $400 x5.
- Open theme, no required tech: "Anything on Stellar: payments app, DeFi tool, agent, game, dev tooling."
- Submissions open Dec 14 2026. Deadline Dec 29 2026 20:00 UTC = **Dec 30 03:00 WIB**
  (RiseIn metadata says 20:59:59 UTC; plan against the earlier 20:00 UTC).
- Deliverables: public open-source repo (GitHub/GitLab/Bitbucket) with clear README
  (what/who/how to run, honest about unfinished parts); something that runs on Stellar
  testnet OR mainnet with contract IDs or transaction hashes judges can verify;
  clear run instructions / one demo command (live link also ok). Demo video OPTIONAL.
- Judging /100: Working product 30, Innovation 25, Market fit 25, Code quality 20.
  Only work done during the hackathon scored. Ties -> higher Working product.
  Unconfirmable = not done. Gaming judging = disqualification.
- Field at scout time: ~18 participants listed. Small field, 10 paid places = best odds lane.
- Support: Telegram group + Stellar Dev Discord (links in official description).
  Team never DMs first asking keys/seeds/payment — scam warning.

## Unverified — confirm at registration (azeriem tap, screenshot back)
- Eligibility text: devgrantsdaily says "Individuals and teams aged 18+, worldwide";
  Indonesia exclusion NOT seen anywhere, but Official Rules page unread (405).
  Confirm no excluded-country list naming Indonesia before building further.
- Solo explicitly allowed per "individuals and teams" summary; confirm in rules.
- Entry fee: none seen anywhere (Eventbrite ticket $0); confirm DoraHacks shows no fee.
- Winner verification/payout: KYC/tax/XLM wallet requirements unknown; azeriem has wallets,
  IDRX off-ramp for XLM->IDR if paid. Confirm payout asset/network at registration.

## Concept: RantaiBayar (ChainPay)
Dependency-aware payout waves for micro supply chains, on Stellar.
"Pay suppliers in the order work actually unblocks — never pay the courier before the flour."

- Who: warung / home-food sellers and small resellers in Indonesia who pay a chain of
  suppliers, bakers, packers, couriers from one pot and lose track of who blocks whom.
  Grounded in azeriem's household donut-selling reality, generalized — not anchored to his job.
- Twist: payout plan is a DAG. Deterministic engine computes waves, top blocker
  (downstream count + money at stake), critical path, and releasable-now set.
  Only the releasable wave becomes Stellar payment intents, each with a short memo
  (RB:<plan>:<payout>) so every on-chain payment traces back to its plan node.
- Why Stellar: fast/cheap payments, text memos, testnet Friendbot proof with zero real funds;
  agent-payments theme from the '26 mixtape (x402/MPP) is the roadmap, not a dependency.
- Reuses azeriem strengths: Blocker Broker dependency math (impact/critical path/resequence),
  deterministic-agent pattern (code computes, narration explains), test-first builds.

## Architecture
- src/rantaibayar.js — pure zero-dependency core: validate, waves (Kahn), impact,
  critical path, release state, memo guard (28-byte Stellar text memo), payment intents.
- src/demo.mjs — CLI demo, one command, offline.
- src/stellar-testnet.mjs — explicit opt-in testnet payment via @stellar/stellar-sdk +
  Horizon testnet; secret from env only, throwaway Friendbot account, never mainnet.
- examples/donut-supply-chain.json — 6-payout warung chain, 127 testnet XLM.
- test/ — node:test suite, 10 tests.

## Remaining build steps (Atlas, before Dec 29)
1. Testnet proof run: generate throwaway keypair agent-side, Friendbot fund, submit
   wave-1 payments with memos, record tx hashes in README/SUBMISSION-PACK.
   (Needs npm install @stellar/stellar-sdk; egress to horizon-testnet.stellar.org.)
2. Optional stretch if time: tiny static web UI (waves board) for demo video/screenshots;
   Soroban escrow contract only if classic payments proof lands early — do not gold-plate.
3. Publish public GitHub repo (azeriem grant/tap), final README with tx hashes.
4. Optional <2min demo video (phone screen record, music) — optional per rules, helps Working 30.

## Azeriem taps (minimal)
1. Register on DoraHacks (link above), screenshot eligibility/rules + fee screen.
2. Approve public repo creation / grant GitHub app access if asked.
3. Final submit tap on DoraHacks before Dec 30 03:00 WIB (target Dec 28).
No payment, no mainnet funds, no seed phrases in chat — ever.

## Venice critique filter (Dec14, azeriem pasted; verified)
- Deadline claim "Dec29 15:00 UTC-5, 1.5d less": REJECTED as correction — 15:00 UTC-5 = 20:00 UTC = Dec30 03:00 WIB, identical instant already planned. No time lost.
- "642 hackers": UNVERIFIED in mirrors searched Dec14 (scout saw ~18 listed; registrations may differ). Plan as crowded: evidence-first.
- Tags Soroban/Rust/Payments/Stablecoins: UNVERIFIED; mirrors confirm open theme, no required tech. Soroban still adopted as score lever, not requirement.
- Adopted: engine.spec+20 golden fixtures+CI, one-command demo w/ rejected early-release proof, recipient attestation model, graph-hash memo, Horizon read-back verify script, MOCKED.md, evidence README.
- Soroban F1: no Rust toolchain in VM Dec14; interface+invariant documented contracts/INTERFACE.md, JS enforcer simulates. Deploy is next Atlas step, not claimed.
- Rejected/deferred: bond slash, USDC path payment, sponsored reserves, named pilots (no invented people), auth/mobile/branding/AI.
