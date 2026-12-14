// Full donut-plan testnet proof (Venice fixes, Dec 14).
// Throwaway Friendbot accounts only, TESTNET, zero real funds.
// 1. Atomic wave-1 classic payment tx (flour 40 + sugar 15 XLM, one tx,
//    MEMO_HASH = sha256(canonical wave snapshot)) submitted to Horizon.
// 2. Fresh Soroban escrow of the SAME 127 XLM donut basket (6 payees,
//    waves 0-4), payer != coordinator, attest-before-release rejected
//    (DepNotReleased #15), early release WAVE_LOCKED (#7), per-edge
//    recipient attestation unlocks each wave, close() refund 0.
// Writes proof/PROOF-DONUT-2026-12-14.json (public keys + hashes only,
// never secrets) and prints a summary.
// Usage: node src/proof-donut.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import * as sdk from "@stellar/stellar-sdk";
import { graphHash, payoutWaves } from "./rantaibayar.js";
import {
  buildAtomicWaveTxPlan, buildAtomicWaveTransaction, stellarExpertTxLink,
} from "./atomic-wave.js";

const plan = JSON.parse(readFileSync(
  new URL("../examples/donut-supply-chain.json", import.meta.url), "utf8"));
const horizon = new sdk.Horizon.Server("https://horizon-testnet.stellar.org");
const rpcServer = new sdk.rpc.Server("https://soroban-testnet.stellar.org");
const XLM = 10_000_000n;
const NATIVE_SAC = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

const payer = sdk.Keypair.random();
const coordinator = sdk.Keypair.random();
const recipients = Object.fromEntries(plan.payouts.map((p) => [p.id, sdk.Keypair.random()]));

async function fund(kp, role) {
  const r = await fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`);
  if (!r.ok) throw new Error(`friendbot ${role}: HTTP ${r.status}`);
  console.log(`funded ${role}: ${kp.publicKey()}`);
}
await fund(payer, "payer");
await fund(coordinator, "coordinator");
for (const [id, kp] of Object.entries(recipients)) await fund(kp, id);

// ---- 1. Atomic wave-1 payment tx ----
const destinations = Object.fromEntries(
  Object.entries(recipients).map(([id, kp]) => [id, kp.publicKey()]));
const txPlan = buildAtomicWaveTxPlan(plan, 1, { source: payer.publicKey(), destinations });
const payerAccount = await horizon.loadAccount(payer.publicKey());
const atomicTx = buildAtomicWaveTransaction(sdk, payerAccount, txPlan);
atomicTx.sign(payer);
const atomicRes = await horizon.submitTransaction(atomicTx);
console.log(`atomic wave1 tx: ${atomicRes.hash} ledger ${atomicRes.ledger}`);
console.log(`  memo_hash ${txPlan.memo.value}`);

// ---- 2. Soroban escrow, donut basket ----
async function send(source, op, signers = [source]) {
  const account = await rpcServer.getAccount(source.publicKey());
  const tx = new sdk.TransactionBuilder(account, {
    fee: sdk.BASE_FEE, networkPassphrase: sdk.Networks.TESTNET,
  }).addOperation(op).setTimeout(120).build();
  const prepared = await rpcServer.prepareTransaction(tx);
  prepared.sign(...signers);
  const sent = await rpcServer.sendTransaction(prepared);
  if (sent.status === "ERROR") throw new Error(JSON.stringify(sent));
  let got = await rpcServer.getTransaction(sent.hash);
  for (let i = 0; i < 40 && got.status === "NOT_FOUND"; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    got = await rpcServer.getTransaction(sent.hash);
  }
  if (got.status !== "SUCCESS") throw new Error(`tx ${sent.hash}: ${got.status}`);
  return { hash: sent.hash, returnValue: got.returnValue };
}
async function simulate(source, op) {
  const account = await rpcServer.getAccount(source.publicKey());
  const tx = new sdk.TransactionBuilder(account, {
    fee: sdk.BASE_FEE, networkPassphrase: sdk.Networks.TESTNET,
  }).addOperation(op).setTimeout(120).build();
  return rpcServer.simulateTransaction(tx);
}

const wasm = readFileSync(new URL(
  "../contracts/rantai-escrow/rantai_escrow.wasm", import.meta.url));
const upload = await send(coordinator, sdk.Operation.uploadContractWasm({ wasm }));
const wasmHash = Buffer.from(sdk.scValToNative(upload.returnValue));
const deploy = await send(coordinator, sdk.Operation.createCustomContract({
  address: new sdk.Address(coordinator.publicKey()), wasmHash,
}));
const contractId = sdk.Address.fromScVal(deploy.returnValue).toString();
const contract = new sdk.Contract(contractId);
const call = (fn, ...args) => contract.call(fn, ...args);
const addr = (kp) => new sdk.Address(kp.publicKey()).toScVal();
console.log(`escrow contract: ${contractId}`);

const init = await send(coordinator,
  call("init", addr(coordinator), new sdk.Address(NATIVE_SAC).toScVal()));

// Nodes in plan order; wave = topological wave index (0-based for contract).
const waves = payoutWaves(plan);
const waveOf = {};
waves.forEach((w, i) => w.forEach((p) => { waveOf[p.id] = i; }));
const indexOf = Object.fromEntries(plan.payouts.map((p, i) => [p.id, i]));
const node = (p) => sdk.xdr.ScVal.scvMap([
  new sdk.xdr.ScMapEntry({ key: sdk.nativeToScVal("amount", { type: "symbol" }),
    val: sdk.nativeToScVal(BigInt(p.amount) * XLM, { type: "i128" }) }),
  new sdk.xdr.ScMapEntry({ key: sdk.nativeToScVal("deps", { type: "symbol" }),
    val: sdk.xdr.ScVal.scvVec(p.dependsOn.map((d) => sdk.nativeToScVal(indexOf[d], { type: "u32" }))) }),
  new sdk.xdr.ScMapEntry({ key: sdk.nativeToScVal("recipient", { type: "symbol" }),
    val: addr(recipients[p.id]) }),
  new sdk.xdr.ScMapEntry({ key: sdk.nativeToScVal("wave", { type: "symbol" }),
    val: sdk.nativeToScVal(waveOf[p.id], { type: "u32" }) }),
]);
const basket = sdk.xdr.ScVal.scvMap([
  new sdk.xdr.ScMapEntry({ key: sdk.nativeToScVal("graph_hash", { type: "symbol" }),
    val: sdk.xdr.ScVal.scvBytes(Buffer.from(graphHash(plan), "hex")) }),
  new sdk.xdr.ScMapEntry({ key: sdk.nativeToScVal("nodes", { type: "symbol" }),
    val: sdk.xdr.ScVal.scvVec(plan.payouts.map(node)) }),
  new sdk.xdr.ScMapEntry({ key: sdk.nativeToScVal("payer", { type: "symbol" }),
    val: addr(payer) }),
]);
const deposit = await send(payer, call("deposit", basket));
console.log(`deposit 127 XLM: ${deposit.hash}`);

// Negative proofs (simulation only, nothing moves):
const attestEarly = await simulate(recipients.baker, call("attest",
  sdk.nativeToScVal(indexOf.flour, { type: "u32" }),
  sdk.nativeToScVal(indexOf.baker, { type: "u32" })));
const releaseEarly = await simulate(coordinator,
  call("release", sdk.nativeToScVal(1, { type: "u32" })));
const simErr = (s) => sdk.rpc.Api.isSimulationError(s) ? s.error : "UNEXPECTED SUCCESS";
console.log(`attest before release sim: ${simErr(attestEarly)}`);
console.log(`early release wave1 sim: ${simErr(releaseEarly)}`);

// Release wave by wave; dependent recipient attests each dep edge.
const tx = { uploadWasm: upload.hash, deploy: deploy.hash, init: init.hash,
  deposit: deposit.hash, releases: {}, attests: {} };
for (let w = 0; w < waves.length; w++) {
  const rel = await send(coordinator, call("release", sdk.nativeToScVal(w, { type: "u32" })));
  tx.releases[`wave${w}`] = rel.hash;
  console.log(`release wave${w} (${waves[w].map((p) => p.id).join(",")}): ${rel.hash}`);
  // Recipients of next-wave nodes attest this wave's deliveries.
  for (const p of plan.payouts.filter((x) => waveOf[x.id] === w + 1)) {
    for (const dep of p.dependsOn.filter((d) => waveOf[d] === w)) {
      const at = await send(recipients[p.id], call("attest",
        sdk.nativeToScVal(indexOf[dep], { type: "u32" }),
        sdk.nativeToScVal(indexOf[p.id], { type: "u32" })));
      tx.attests[`${dep}->${p.id}`] = at.hash;
      console.log(`attest ${dep}->${p.id} by ${p.id}: ${at.hash}`);
    }
  }
}
const close = await send(coordinator, call("close"));
tx.close = close.hash;
const refund = sdk.scValToNative(close.returnValue);
console.log(`close refund: ${refund} stroops tx ${close.hash}`);

const proof = {
  date: "2026-12-14", network: "testnet",
  plan: { id: plan.id, totalXlm: 127, graphHash: graphHash(plan),
    waves: waves.map((w) => w.map((p) => p.id)) },
  accounts: { payer: payer.publicKey(), coordinator: coordinator.publicKey(),
    recipients: destinations },
  payerEqualsCoordinator: false,
  atomicWave1: {
    hash: atomicRes.hash, ledger: atomicRes.ledger,
    explorer: stellarExpertTxLink(atomicRes.hash),
    memoHash: txPlan.memo.value, snapshot: txPlan.snapshot,
    operations: txPlan.operations, totalXlm: txPlan.totalXlm,
  },
  escrow: {
    contractId,
    explorer: `https://stellar.expert/explorer/testnet/contract/${contractId}`,
    nativeSac: NATIVE_SAC, basketXlm: 127, tx,
    attestBeforeReleaseSimulation: simErr(attestEarly),
    earlyReleaseWave1Simulation: simErr(releaseEarly),
    closeRefundStroops: String(refund),
  },
};
mkdirSync(new URL("../proof/", import.meta.url), { recursive: true });
writeFileSync(new URL("../proof/PROOF-DONUT-2026-12-14.json", import.meta.url),
  JSON.stringify(proof, null, 2) + "\n");
console.log("wrote proof/PROOF-DONUT-2026-12-14.json");
