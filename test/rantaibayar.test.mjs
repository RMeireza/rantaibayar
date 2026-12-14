import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validatePlan, payoutWaves, impact, criticalPath, releaseState, memoFor, paymentIntents, summarize } from "../src/rantaibayar.js";

const plan = JSON.parse(readFileSync(new URL("../examples/donut-supply-chain.json", import.meta.url), "utf8"));

test("example plan is valid", () => assert.deepEqual(validatePlan(plan), []));
test("waves are topological", () => {
  assert.deepEqual(payoutWaves(plan).map(w => w.map(p => p.id)),
    [["flour", "sugar"], ["baker"], ["packer"], ["courier"], ["seller"]]);
});
test("flour is top blocker by downstream count", () => {
  const top = impact(plan)[0];
  assert.equal(top.id, "flour"); assert.equal(top.unblocks, 4); assert.equal(top.totalAtStake, 112);
});
test("critical path is flour chain, 112 XLM", () => {
  const cp = criticalPath(plan);
  assert.deepEqual(cp.path, ["flour", "baker", "packer", "courier", "seller"]);
  assert.equal(cp.total, 112);
});
test("release state gates on dependencies", () => {
  assert.deepEqual(releaseState(plan, []).releasable, ["flour", "sugar"]);
  const s = releaseState(plan, ["flour", "sugar"]);
  assert.deepEqual(s.releasable, ["baker"]);
  assert.deepEqual(s.blocked.find(b => b.id === "packer").waitingOn, ["baker"]);
});
test("cycle is rejected", () => {
  const bad = { id: "x", payouts: [
    { id: "a", payee: "A", amount: 1, dependsOn: ["b"] },
    { id: "b", payee: "B", amount: 1, dependsOn: ["a"] }] };
  assert.throws(() => payoutWaves(bad), /cycle/);
});
test("unknown dependency and duplicate ids are flagged", () => {
  const bad = { id: "x", payouts: [
    { id: "a", payee: "A", amount: 1, dependsOn: ["ghost"] },
    { id: "a", payee: "A2", amount: 1, dependsOn: [] }] };
  const errs = validatePlan(bad).join(" ");
  assert.match(errs, /unknown dependency ghost/); assert.match(errs, /duplicate payout id: a/);
});
test("memo fits Stellar 28-byte text memo", () => {
  assert.equal(memoFor("donut1", "flour"), "RB:donut1:flour");
  assert.throws(() => memoFor("a-very-long-plan-id-here", "a-very-long-payout-id"), /too long/);
});
test("payment intents only for releasable wave, 7dp amounts", () => {
  const intents = paymentIntents(plan, ["flour", "sugar"]);
  assert.equal(intents.length, 1);
  assert.equal(intents[0].payoutId, "baker");
  assert.equal(intents[0].amount, "30.0000000");
  assert.match(intents[0].memo, /^RB:[0-9a-f]{8}:w2:baker$/);
});
test("summary total is 127 XLM", () => assert.equal(summarize(plan).total, 127));
