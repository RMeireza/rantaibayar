import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toStroops, fromStroops, canonicalWaveSnapshot, waveMemoHash,
         buildAtomicWaveTxPlan, buildAtomicWaveTransaction,
         stellarExpertTxLink } from "../src/atomic-wave.js";
import { payoutWaves, criticalPath } from "../src/rantaibayar.js";

const plan = JSON.parse(readFileSync(new URL("../examples/donut-supply-chain.json", import.meta.url), "utf8"));
// Format-valid G-addresses for offline tests (checksum checked by SDK at build time).
const G = (c) => "G" + c.repeat(55);
const dests = { flour: G("A"), sugar: G("B"), baker: G("C"), packer: G("D"), courier: G("E"), seller: G("F") };

test("stroop conversion is exact, sub-stroop rejected", () => {
  assert.equal(toStroops("0.0000001"), 1n);
  assert.equal(toStroops(40), 400_000_000n);
  assert.equal(toStroops("12.3456789"), 123_456_789n);
  assert.equal(fromStroops(123_456_789n), "12.3456789");
  assert.throws(() => toStroops("0.00000001"), /7 decimal/);
  assert.throws(() => toStroops("0"), /> 0/);
  assert.throws(() => toStroops("-5"), /invalid/);
});

test("atomic wave 1: one tx, 2 payment ops, MEMO_HASH, fee per op", () => {
  const tx = buildAtomicWaveTxPlan(plan, 1, { destinations: dests });
  assert.equal(tx.status, "plan-only");
  assert.equal(tx.atomic, true);
  assert.equal(tx.operationCount, 2);
  assert.deepEqual(tx.operations.map((o) => o.payoutId), ["flour", "sugar"]);
  assert.equal(tx.totalXlm, "55.0000000");
  assert.equal(tx.feeStroops, "200");
  assert.equal(tx.memo.type, "hash");
  assert.match(tx.memo.value, /^[0-9a-f]{64}$/);
  assert.equal(tx.explorerTxUrl, null); // never fabricate a hash
  assert.equal(tx.explorerAccountUrls.length, 2);
});

test("memo hash is deterministic and binds amount/destination", () => {
  const a = waveMemoHash(canonicalWaveSnapshot(plan, 1, dests));
  const b = waveMemoHash(canonicalWaveSnapshot(plan, 1, dests));
  assert.equal(a, b);
  const changed = structuredClone(plan);
  changed.payouts[0].amount = 41;
  assert.notEqual(waveMemoHash(canonicalWaveSnapshot(changed, 1, dests)), a);
  assert.notEqual(waveMemoHash(canonicalWaveSnapshot(plan, 1, { ...dests, flour: G("Z") })), a);
});

test("stroop conservation: sum of all wave totals = plan total", () => {
  const waves = payoutWaves(plan);
  let sum = 0n;
  waves.forEach((_, i) => { sum += BigInt(buildAtomicWaveTxPlan(plan, i + 1, { destinations: dests }).totalStroops); });
  assert.equal(sum, toStroops(127));
});

test("placeholder destinations rejected unless explicitly allowed (demo)", () => {
  assert.throws(() => buildAtomicWaveTxPlan(plan, 1, {}), /G-address/);
  const tx = buildAtomicWaveTxPlan(plan, 1, { allowPlaceholderDestinations: true });
  assert.equal(tx.operationCount, 2);
  assert.equal(tx.explorerAccountUrls.length, 0);
});

test("diamond dependency waves + critical path tie-break by id", () => {
  const diamond = { id: "d", asset: "XLM", payouts: [
    { id: "root", payee: "R", amount: 10, dependsOn: [] },
    { id: "beta", payee: "B", amount: 5, dependsOn: ["root"] },
    { id: "alpha", payee: "A", amount: 5, dependsOn: ["root"] },
    { id: "join", payee: "J", amount: 7, dependsOn: ["alpha", "beta"] }] };
  assert.deepEqual(payoutWaves(diamond).map((w) => w.map((p) => p.id)),
    [["root"], ["alpha", "beta"], ["join"]]);
  // Equal totals via alpha or beta: deterministic lexicographic winner.
  assert.deepEqual(criticalPath(diamond).path, ["root", "alpha", "join"]);
  const tx = buildAtomicWaveTxPlan(diamond, 2, { destinations: { alpha: G("A"), beta: G("B") } });
  assert.equal(tx.operationCount, 2);
  assert.equal(tx.totalStroops, toStroops(10).toString());
});

test("cycle and orphan dependency are rejected by builder path", () => {
  const cyclic = { id: "c", payouts: [
    { id: "a", payee: "A", amount: 1, dependsOn: ["b"] },
    { id: "b", payee: "B", amount: 1, dependsOn: ["a"] }] };
  assert.throws(() => buildAtomicWaveTxPlan(cyclic, 1, { allowPlaceholderDestinations: true }), /cycle/);
  const orphan = { id: "o", payouts: [{ id: "a", payee: "A", amount: 1, dependsOn: ["ghost"] }] };
  assert.throws(() => buildAtomicWaveTxPlan(orphan, 1, { allowPlaceholderDestinations: true }), /unknown dependency/);
});

test("explorer tx link only from a real hash", () => {
  assert.equal(stellarExpertTxLink(null), null);
  assert.equal(stellarExpertTxLink("abc123"), "https://stellar.expert/explorer/testnet/tx/abc123");
});

test("SDK builds real multi-op tx with MEMO_HASH (offline, unsigned)", async (t) => {
  let sdk;
  try { sdk = await import("@stellar/stellar-sdk"); }
  catch { t.skip("@stellar/stellar-sdk not installed"); return; }
  const payer = sdk.Keypair.random();
  const realDests = Object.fromEntries(plan.payouts.map((p) => [p.id, sdk.Keypair.random().publicKey()]));
  const txPlan = buildAtomicWaveTxPlan(plan, 1, { source: payer.publicKey(), destinations: realDests });
  const account = new sdk.Account(payer.publicKey(), "0");
  const tx = buildAtomicWaveTransaction(sdk, account, txPlan);
  assert.equal(tx.operations.length, 2);
  assert.ok(tx.operations.every((o) => o.type === "payment"));
  assert.equal(tx.memo.type, "hash");
  assert.equal(Buffer.from(tx.memo.value).toString("hex"), txPlan.memo.value);
  assert.equal(tx.fee, "200");
});
