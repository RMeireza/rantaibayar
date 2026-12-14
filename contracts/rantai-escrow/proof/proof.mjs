// RantaiBayar Soroban testnet proof run. Throwaway Friendbot accounts only.
// Deploys rantai_escrow.wasm, escrows 9 testnet XLM (wave0 alice 5,
// wave1 bob 4 depends on alice), proves early release is WAVE_LOCKED,
// attests, releases both waves. Prints contract ID + tx hashes as JSON.
// Usage: node proof.mjs [rpcUrl]
import { readFileSync } from "node:fs";
import {
  Address, BASE_FEE, Contract, Keypair, Networks, Operation,
  TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr,
} from "@stellar/stellar-sdk";

const RPC_URL = process.argv[2] || "https://soroban-rpc.testnet.stellar.gateway.fm";
const server = new rpc.Server(RPC_URL);
const GRAPH_HASH = "32a17556d55e5fa447af35bdbe75220cece6e30b645c03c51e32447b99dea730";
const XLM = 10_000_000n;

const payer = Keypair.random(); // also coordinator for the proof
const alice = Keypair.random();
const bob = Keypair.random();

async function fund(kp) {
  const r = await fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`);
  if (!r.ok) throw new Error(`friendbot ${r.status}`);
}
for (const kp of [payer, alice, bob]) await fund(kp);

async function send(source, op, signers = [source]) {
  const account = await server.getAccount(source.publicKey());
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE, networkPassphrase: Networks.TESTNET,
  }).addOperation(op).setTimeout(120).build();
  const prepared = await server.prepareTransaction(tx);
  prepared.sign(...signers);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR") throw new Error(JSON.stringify(sent));
  let got = await server.getTransaction(sent.hash);
  for (let i = 0; i < 30 && got.status === "NOT_FOUND"; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    got = await server.getTransaction(sent.hash);
  }
  if (got.status !== "SUCCESS") throw new Error(`tx ${sent.hash}: ${got.status}`);
  return { hash: sent.hash, returnValue: got.returnValue };
}

// 1. upload wasm + deploy
const wasm = readFileSync(new URL("../rantai_escrow.wasm", import.meta.url));
const upload = await send(payer, Operation.uploadContractWasm({ wasm }));
const wasmHash = Buffer.from(scValToNative(upload.returnValue));
const deploy = await send(payer, Operation.createCustomContract({
  address: new Address(payer.publicKey()), wasmHash,
}));
const contractId = Address.fromScVal(deploy.returnValue).toString();
const contract = new Contract(contractId);
const call = (fn, ...args) => contract.call(fn, ...args);
const addr = (kp) => new Address(kp.publicKey()).toScVal();

// native XLM SAC id on testnet (deterministic)
const nativeSac = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

// 2. init + deposit (payer = coordinator = source, auth is root-covered)
const init = await send(payer, call("init", addr(payer), new Address(nativeSac).toScVal()));
const node = (kp, amount, wave, deps) => xdr.ScVal.scvMap([
  new xdr.ScMapEntry({ key: nativeToScVal("amount", { type: "symbol" }), val: nativeToScVal(amount, { type: "i128" }) }),
  new xdr.ScMapEntry({ key: nativeToScVal("deps", { type: "symbol" }), val: xdr.ScVal.scvVec(deps.map((d) => nativeToScVal(d, { type: "u32" }))) }),
  new xdr.ScMapEntry({ key: nativeToScVal("recipient", { type: "symbol" }), val: addr(kp) }),
  new xdr.ScMapEntry({ key: nativeToScVal("wave", { type: "symbol" }), val: nativeToScVal(wave, { type: "u32" }) }),
]);
const basket = xdr.ScVal.scvMap([
  new xdr.ScMapEntry({ key: nativeToScVal("graph_hash", { type: "symbol" }), val: xdr.ScVal.scvBytes(Buffer.from(GRAPH_HASH, "hex")) }),
  new xdr.ScMapEntry({ key: nativeToScVal("nodes", { type: "symbol" }), val: xdr.ScVal.scvVec([node(alice, 5n * XLM, 0, []), node(bob, 4n * XLM, 1, [0])]) }),
  new xdr.ScMapEntry({ key: nativeToScVal("payer", { type: "symbol" }), val: addr(payer) }),
]);
const deposit = await send(payer, call("deposit", basket));

// 3. early release of wave 1 must fail WAVE_LOCKED (simulation only)
async function simulate(source, op) {
  const account = await server.getAccount(source.publicKey());
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE, networkPassphrase: Networks.TESTNET,
  }).addOperation(op).setTimeout(120).build();
  return server.simulateTransaction(tx);
}
const early = await simulate(payer, call("release", nativeToScVal(1, { type: "u32" })));

// 4. release wave 0, bob attests alice's delivery, release wave 1
const release0 = await send(payer, call("release", nativeToScVal(0, { type: "u32" })));
const attest = await send(bob, call("attest", nativeToScVal(0, { type: "u32" }), nativeToScVal(1, { type: "u32" })));
const release1 = await send(payer, call("release", nativeToScVal(1, { type: "u32" })));

console.log(JSON.stringify({
  rpc: RPC_URL, contractId, nativeSac,
  accounts: { payerCoordinator: payer.publicKey(), alice: alice.publicKey(), bob: bob.publicKey() },
  tx: {
    uploadWasm: upload.hash, deploy: deploy.hash, init: init.hash,
    deposit: deposit.hash, releaseWave0: release0.hash,
    attest: attest.hash, releaseWave1: release1.hash,
  },
  earlyReleaseWave1Simulation: rpc.Api.isSimulationError(early) ? early.error : "UNEXPECTED SUCCESS",
}, null, 2));
