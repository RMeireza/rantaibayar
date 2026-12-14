// Close-refund + USDC SAC testnet proofs (Dec 14 score-lift).
// Adapted to the actual rantai-escrow interface in contracts/rantai-escrow/src/lib.rs:
//   init(coordinator, token) once per fresh contract instance
//   deposit(BasketInput{payer, graph_hash:Bytes32, nodes:[{recipient,amount,wave,deps}]})
//   attest(dep:u32, dependent:u32) signed by dependent's recipient
//   release(wave:u32) / close() signed by coordinator; close refunds pending to payer.
// Throwaway Friendbot accounts only, TESTNET, zero real funds, no secrets written.
// Usage: node src/proof-close-usdc.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import * as sdk from "@stellar/stellar-sdk";

const horizon = new sdk.Horizon.Server("https://horizon-testnet.stellar.org");
const rpcServer = new sdk.rpc.Server("https://soroban-testnet.stellar.org");
const UNIT = 10_000_000n; // 7-decimal base units (XLM stroops / USDC SAC units)
const NATIVE_SAC = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const wasm = readFileSync(new URL(
  "../contracts/rantai-escrow/rantai_escrow.wasm", import.meta.url));
const explorerTx = (h) => `https://stellar.expert/explorer/testnet/tx/${h}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fund(kp, role) {
  const r = await fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`);
  if (!r.ok) throw new Error(`friendbot ${role}: HTTP ${r.status}`);
  console.log(`funded ${role}: ${kp.publicKey()}`);
}

// Soroban invocation via RPC prepare/sign/send/poll (same shape as proof-donut).
async function invoke(source, op, signers = [source]) {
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
    await sleep(2000);
    got = await rpcServer.getTransaction(sent.hash);
  }
  if (got.status !== "SUCCESS") throw new Error(`tx ${sent.hash}: ${got.status}`);
  return { hash: sent.hash, returnValue: got.returnValue };
}

// Classic Horizon tx (trustlines, mint payment, SAC deploy is Soroban op).
async function classic(source, ops) {
  const account = await horizon.loadAccount(source.publicKey());
  const builder = new sdk.TransactionBuilder(account, {
    fee: sdk.BASE_FEE, networkPassphrase: sdk.Networks.TESTNET,
  });
  for (const op of ops) builder.addOperation(op);
  const tx = builder.setTimeout(120).build();
  tx.sign(source);
  const res = await horizon.submitTransaction(tx);
  return res.hash;
}

const addrVal = (pk) => new sdk.Address(pk).toScVal();
const u32 = (n) => sdk.nativeToScVal(n, { type: "u32" });
const i128 = (n) => sdk.nativeToScVal(n, { type: "i128" });
const sym = (s) => sdk.nativeToScVal(s, { type: "symbol" });
const mapVal = (entries) => sdk.xdr.ScVal.scvMap(entries.map(([k, v]) =>
  new sdk.xdr.ScMapEntry({ key: sym(k), val: v })));

function basketVal(payerPk, label, nodes) {
  // graph_hash: sha256 of a canonical label describing this proof basket.
  const hash = createHash("sha256").update(label).digest();
  return mapVal([
    ["graph_hash", sdk.xdr.ScVal.scvBytes(hash)],
    ["nodes", sdk.xdr.ScVal.scvVec(nodes.map((n) => mapVal([
      ["amount", i128(n.amount)],
      ["deps", sdk.xdr.ScVal.scvVec(n.deps.map(u32))],
      ["recipient", addrVal(n.recipient)],
      ["wave", u32(n.wave)],
    ])))],
    ["payer", addrVal(payerPk)],
  ]);
}

async function deployEscrow(coordinator, tokenSacId) {
  const upload = await invoke(coordinator, sdk.Operation.uploadContractWasm({ wasm }));
  const wasmHash = Buffer.from(sdk.scValToNative(upload.returnValue));
  const deploy = await invoke(coordinator, sdk.Operation.createCustomContract({
    address: new sdk.Address(coordinator.publicKey()), wasmHash,
  }));
  const contractId = sdk.Address.fromScVal(deploy.returnValue).toString();
  const contract = new sdk.Contract(contractId);
  const init = await invoke(coordinator,
    contract.call("init", addrVal(coordinator.publicKey()), addrVal(tokenSacId)));
  console.log(`escrow ${contractId} token ${tokenSacId}`);
  return { contract, contractId, tx: { uploadWasm: upload.hash, deploy: deploy.hash, init: init.hash } };
}

// ---------- Proof 1: partial release, then close refunds the rest (XLM) ----------
async function closeRefundProof() {
  const payer = sdk.Keypair.random();
  const coordinator = sdk.Keypair.random();
  const supplier = sdk.Keypair.random(); // wave 0
  const baker = sdk.Keypair.random();    // wave 1, never attested/released
  for (const [kp, role] of [[payer, "close-payer"], [coordinator, "close-coordinator"],
    [supplier, "close-supplier"], [baker, "close-baker"]]) await fund(kp, role);

  const { contract, contractId, tx } = await deployEscrow(coordinator, NATIVE_SAC);
  const nodes = [
    { recipient: supplier.publicKey(), amount: 4n * UNIT, wave: 0, deps: [] },
    { recipient: baker.publicKey(), amount: 5n * UNIT, wave: 1, deps: [0] },
  ];
  const deposit = await invoke(payer, contract.call("deposit",
    basketVal(payer.publicKey(), "rantaibayar-close-refund-proof-v1:4+5xlm", nodes)));
  const release0 = await invoke(coordinator, contract.call("release", u32(0)));
  // Wave 1 stays locked (no attestation); coordinator closes, 5 XLM back to payer.
  const close = await invoke(coordinator, contract.call("close"));
  const refund = sdk.scValToNative(close.returnValue);
  console.log(`close-refund: deposit ${deposit.hash} release0 ${release0.hash} ` +
    `close ${close.hash} refund ${refund} stroops`);
  if (refund !== 5n * UNIT) throw new Error(`expected refund ${5n * UNIT}, got ${refund}`);
  return {
    asset: "XLM (native SAC)", sacContractId: NATIVE_SAC, contractId,
    contractExplorer: `https://stellar.expert/explorer/testnet/contract/${contractId}`,
    accounts: { payer: payer.publicKey(), coordinator: coordinator.publicKey(),
      wave0Recipient: supplier.publicKey(), wave1Recipient: baker.publicKey() },
    basket: "9 XLM: wave0 supplier 4, wave1 baker 5 (dep wave0)",
    tx: { ...tx, deposit: deposit.hash, releaseWave0: release0.hash, closeRefund: close.hash },
    explorer: { deposit: explorerTx(deposit.hash), releaseWave0: explorerTx(release0.hash),
      closeRefund: explorerTx(close.hash) },
    refundStroops: String(refund), refundXlm: 5,
  };
}

// ---------- Proof 2: full wave flow settled in a test USDC SAC ----------
async function usdcSacProof() {
  const issuer = sdk.Keypair.random();
  const payer = sdk.Keypair.random();
  const coordinator = sdk.Keypair.random();
  const supplier = sdk.Keypair.random(); // wave 0: 15 USDC
  const baker = sdk.Keypair.random();    // wave 1: 25 USDC, attests wave 0
  for (const [kp, role] of [[issuer, "usdc-issuer"], [payer, "usdc-payer"],
    [coordinator, "usdc-coordinator"], [supplier, "usdc-supplier"],
    [baker, "usdc-baker"]]) await fund(kp, role);

  // Fresh testnet USDC asset (our own issuer; not Circle USDC, labelled as such).
  const usdc = new sdk.Asset("USDC", issuer.publicKey());
  const sacId = usdc.contractId(sdk.Networks.TESTNET);
  const trustTx = {};
  for (const [kp, role] of [[payer, "payer"], [supplier, "supplier"], [baker, "baker"]]) {
    trustTx[role] = await classic(kp, [sdk.Operation.changeTrust({ asset: usdc })]);
  }
  const mint = await classic(issuer, [sdk.Operation.payment({
    destination: payer.publicKey(), asset: usdc, amount: "100.0000000",
  })]);
  // Deploy the Stellar Asset Contract so escrow can transfer via SAC interface.
  const sacDeploy = await invoke(coordinator,
    sdk.Operation.createStellarAssetContract({ asset: usdc }));
  console.log(`usdc SAC ${sacId} mint ${mint} sacDeploy ${sacDeploy.hash}`);

  const { contract, contractId, tx } = await deployEscrow(coordinator, sacId);
  const nodes = [
    { recipient: supplier.publicKey(), amount: 15n * UNIT, wave: 0, deps: [] },
    { recipient: baker.publicKey(), amount: 25n * UNIT, wave: 1, deps: [0] },
  ];
  const deposit = await invoke(payer, contract.call("deposit",
    basketVal(payer.publicKey(), "rantaibayar-usdc-sac-proof-v1:15+25usdc", nodes)));
  const release0 = await invoke(coordinator, contract.call("release", u32(0)));
  const attest = await invoke(baker, contract.call("attest", u32(0), u32(1)));
  const release1 = await invoke(coordinator, contract.call("release", u32(1)));
  const close = await invoke(coordinator, contract.call("close"));
  const refund = sdk.scValToNative(close.returnValue);
  console.log(`usdc: deposit ${deposit.hash} release0 ${release0.hash} attest ${attest.hash} ` +
    `release1 ${release1.hash} close ${close.hash} refund ${refund}`);
  if (refund !== 0n) throw new Error(`expected refund 0, got ${refund}`);
  return {
    asset: "USDC (testnet SAC, self-issued test asset, not Circle USDC)",
    issuer: issuer.publicKey(), sacContractId: sacId,
    sacExplorer: `https://stellar.expert/explorer/testnet/contract/${sacId}`,
    contractId,
    contractExplorer: `https://stellar.expert/explorer/testnet/contract/${contractId}`,
    accounts: { payer: payer.publicKey(), coordinator: coordinator.publicKey(),
      wave0Recipient: supplier.publicKey(), wave1Recipient: baker.publicKey() },
    basket: "40 USDC: wave0 supplier 15, wave1 baker 25 (dep wave0)",
    tx: { trustlines: trustTx, mintToPayer: mint, sacDeploy: sacDeploy.hash, ...tx,
      deposit: deposit.hash, releaseWave0: release0.hash, attestWave0ByBaker: attest.hash,
      releaseWave1: release1.hash, close: close.hash },
    explorer: { deposit: explorerTx(deposit.hash), releaseWave0: explorerTx(release0.hash),
      attest: explorerTx(attest.hash), releaseWave1: explorerTx(release1.hash),
      close: explorerTx(close.hash) },
    refundBaseUnits: String(refund),
  };
}

const record = {
  date: "2026-12-14", network: "testnet",
  note: "Throwaway Friendbot accounts; public keys + hashes only, no secrets.",
  closeRefundProof: await closeRefundProof(),
  usdcSacProof: await usdcSacProof(),
};
writeFileSync(new URL("../proof/PROOF-CLOSE-USDC-2026-12-14.json", import.meta.url),
  JSON.stringify(record, null, 2) + "\n");
console.log("wrote proof/PROOF-CLOSE-USDC-2026-12-14.json");
