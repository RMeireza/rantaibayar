# Market evidence — honest status

No pilot, no interviews yet. Nothing here is invented user evidence; this
file separates the structural argument from what still needs field proof.

## The pain, structurally

A warung / small food seller pays a chain from one pot: flour and sugar
suppliers, baker, packer, courier, stall seller. Paying out of order strands
capital with someone who cannot start (courier paid before flour arrives);
paying the head late idles everyone downstream. Today this is coordinated by
WhatsApp messages and memory, with no enforceable order and no shared record
of "delivery confirmed, next payment unlocked."

## The buyer (B2B / cooperative framing)
The payer is the customer, not the vendors: a cooperative or warung-group
treasurer, a reseller-network/distributor ops lead, or a small producer
funding one batch across ingredient, production, packing, and delivery
vendors. That buyer already holds the pot and carries the dispute risk, so
escrowed-up-front proof, enforced release order, and a signed
attestation/payment trail are worth paying for in a way a consumer wallet
feature is not. Vendors are recipients: one Stellar account, one
attestation signature per delivery. Wedge to test first (hypothesis, not
evidence): a cooperative treasurer running repeated batches for member
stalls, where the same vendor chain recurs and the audit trail has a
standing audience. Pricing is untested; no number is claimed here.

## Why not a spreadsheet + WhatsApp group?

A spreadsheet records intent; it cannot hold funds, enforce release order, or
prove to a supplier that the money for their wave exists and unlocks on
attested delivery. RantaiBayar's escrow makes the order binding: early
release is rejected on-chain (`WAVE_LOCKED`), and each payment traces to the
plan hash. That is the difference from a milestone escrow too: release is
gated per dependency edge by the recipient's attestation, not by a single
milestone approver.

## Unit economics / friction (known gaps)

- Amounts are modeled in XLM for testnet; the user thinks in IDR. The
  contract already takes a token address, so a USDC SAC plan is config plus
  a proof tx, not new code. Deferred, not claimed.
- Every new supplier account needs a base reserve (~1 XLM) plus a trustline
  for non-native assets; on a 40 XLM payout that is real overhead.
  Sponsored reserves are the known answer, deferred.
- Escrow requires the payer to lock the basket upfront, a working-capital
  behaviour change. Partial-basket / wave-by-wave funding is roadmap.
- Phone-first users need a mobile surface; `verify.html` is the read-only
  start, not a product UI.

## What would prove it

3-5 short interviews with warung/reseller operators on current out-of-order
payment behaviour and cost per payout in rupiah, then one pilot basket.
Until then, market score should be judged on the structural argument only.
