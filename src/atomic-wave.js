// Atomic multi-operation wave settlement (Gemini-filtered upgrade, Dec 14).
// One Stellar transaction carries every payment op in a releasable wave:
// all suppliers in the wave are paid in the same ledger close, or the whole
// wave reverts. The tx memo is MEMO_HASH = SHA-256 of the canonical wave
// snapshot, so anyone can re-derive the hash from the plan and match it
// against Horizon / stellar.expert. Pure builder: no network, no keys.
// Building/signing/submitting with the SDK is a separate explicit step
// (buildAtomicWaveTransaction below + src/friendbot-setup.mjs).
import { createHash } from "node:crypto";
import { payoutWaves, criticalPath, graphHash, validatePlan } from "./rantaibayar.js";

export const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";
export const HORIZON_TESTNET = "https://horizon-testnet.stellar.org";
export const SOROBAN_TESTNET_RPC = "https://soroban-testnet.stellar.org";
export const FRIENDBOT_URL = "https://friendbot.stellar.org";
export const BASE_FEE_STROOPS = 100; // per operation
export const MAX_OPS_PER_TX = 100;    // Stellar protocol limit

const G_ADDRESS = /^G[A-Z2-7]{55}$/;
export const isGAddress = (s) => typeof s === "string" && G_ADDRESS.test(s);

// Exact decimal -> stroops (1 XLM = 10^7 stroops). No floats anywhere near money.
export function toStroops(amount) {
  const s = String(amount).trim();
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new Error(`invalid amount: ${amount}`);
  const frac = m[2] || "";
  if (frac.length > 7) throw new Error(`amount has more than 7 decimal places (sub-stroop): ${amount}`);
  const stroops = BigInt(m[1]) * 10_000_000n + BigInt(frac.padEnd(7, "0") || "0");
  if (stroops <= 0n) throw new Error(`amount must be > 0: ${amount}`);
  return stroops;
}
export function fromStroops(stroops) {
  const v = BigInt(stroops);
  return `${v / 10_000_000n}.${String(v % 10_000_000n).padStart(7, "0")}`;
}

// Canonical snapshot of one wave. Deterministic: payouts sorted by id,
// dependsOn sorted, amounts as stroop strings. This exact JSON is hashed
// into MEMO_HASH; publish it next to the tx hash for pre-image inspection.
export function canonicalWaveSnapshot(plan, wave, destinations = {}) {
  const waves = payoutWaves(plan);
  if (!Number.isInteger(wave) || wave < 1 || wave > waves.length)
    throw new Error(`wave ${wave} out of range 1..${waves.length}`);
  const payouts = waves[wave - 1].map((p) => ({
    id: p.id, payee: p.payee,
    destination: destinations[p.id] || p.destination || null,
    amountStroops: toStroops(p.amount).toString(),
    dependsOn: [...p.dependsOn].sort(),
  })).sort((a, b) => a.id.localeCompare(b.id));
  return {
    spec: 1, planId: plan.id, asset: plan.asset || "XLM", wave,
    graphHash: graphHash(plan),
    criticalPath: criticalPath(plan).path,
    payouts,
    totalStroops: payouts.reduce((s, p) => s + BigInt(p.amountStroops), 0n).toString(),
  };
}
export const waveMemoHash = (snapshot) =>
  createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");

// Build the unsigned atomic tx plan (JSON) for one wave. Honest labelling:
// status is "plan-only" until a real submit returns a hash; explorerTxUrl
// stays null, never fabricated.
export function buildAtomicWaveTxPlan(plan, wave, { source = null, destinations = {}, allowPlaceholderDestinations = false } = {}) {
  const errors = validatePlan(plan);
  if (errors.length) throw new Error(errors.join("; "));
  if ((plan.asset || "XLM") !== "XLM")
    throw new Error("atomic builder supports native XLM only (no trustline risk in demo)");
  const snapshot = canonicalWaveSnapshot(plan, wave, destinations);
  if (snapshot.payouts.length > MAX_OPS_PER_TX)
    throw new Error(`wave has ${snapshot.payouts.length} ops, Stellar tx limit is ${MAX_OPS_PER_TX}`);
  const operations = snapshot.payouts.map((p) => {
    if (!isGAddress(p.destination) && !allowPlaceholderDestinations)
      throw new Error(`${p.id}: destination must be a Stellar G-address (got ${p.destination}); run friendbot setup or pass destinations`);
    return { type: "payment", payoutId: p.id, destination: p.destination,
             asset: "XLM", amount: fromStroops(p.amountStroops), amountStroops: p.amountStroops };
  });
  const memoHash = waveMemoHash(snapshot);
  return {
    status: "plan-only", // becomes real only after submit returns a hash
    network: "testnet", networkPassphrase: TESTNET_PASSPHRASE, horizonUrl: HORIZON_TESTNET,
    source, wave, atomic: true,
    operations,
    operationCount: operations.length,
    totalStroops: snapshot.totalStroops,
    totalXlm: fromStroops(snapshot.totalStroops),
    feeStroops: String(BASE_FEE_STROOPS * operations.length),
    memo: { type: "hash", value: memoHash },
    snapshot,
    explorerTxUrl: null,
    explorerAccountUrls: operations.filter((o) => isGAddress(o.destination))
      .map((o) => ({ payoutId: o.payoutId, url: stellarExpertAccountLink(o.destination) })),
  };
}

export const stellarExpertTxLink = (hash) =>
  hash ? `https://stellar.expert/explorer/testnet/tx/${hash}` : null;
export const stellarExpertAccountLink = (addr) =>
  isGAddress(addr) ? `https://stellar.expert/explorer/testnet/account/${addr}` : null;
export const stellarExpertContractLink = (id) =>
  id ? `https://stellar.expert/explorer/testnet/contract/${id}` : null;

// SDK path: turn a tx plan into a real (unsigned) Stellar transaction with
// one payment op per payout and MEMO_HASH attached. Caller signs + submits
// explicitly; nothing here touches the network or a secret.
export function buildAtomicWaveTransaction(sdk, sourceAccount, txPlan) {
  if (txPlan.status !== "plan-only") throw new Error("txPlan already executed?");
  const builder = new sdk.TransactionBuilder(sourceAccount, {
    fee: String(BASE_FEE_STROOPS), // SDK fee is per-op; total = fee * ops
    networkPassphrase: sdk.Networks.TESTNET,
  });
  for (const op of txPlan.operations) {
    if (!isGAddress(op.destination)) throw new Error(`${op.payoutId}: not a G-address, cannot build real tx`);
    builder.addOperation(sdk.Operation.payment({
      destination: op.destination, asset: sdk.Asset.native(), amount: op.amount,
    }));
  }
  return builder.addMemo(sdk.Memo.hash(Buffer.from(txPlan.memo.value, "hex")))
    .setTimeout(180).build();
}
