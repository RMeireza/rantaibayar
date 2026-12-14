// RantaiBayar core: deterministic dependency-aware payout planning.
// No network, no keys, no funds. Pure functions, fully testable offline.

export function validatePlan(plan) {
  const errors = [];
  if (!plan || !Array.isArray(plan.payouts) || plan.payouts.length === 0) {
    return ["plan.payouts must be a non-empty array"];
  }
  const ids = new Set();
  for (const p of plan.payouts) {
    if (!p.id || typeof p.id !== "string") errors.push("payout missing string id");
    else if (ids.has(p.id)) errors.push(`duplicate payout id: ${p.id}`);
    else ids.add(p.id);
    if (!p.payee) errors.push(`${p.id}: missing payee`);
    if (!(Number(p.amount) > 0)) errors.push(`${p.id}: amount must be > 0`);
    if (!Array.isArray(p.dependsOn)) errors.push(`${p.id}: dependsOn must be an array`);
  }
  for (const p of plan.payouts) {
    for (const d of p.dependsOn || []) {
      if (!ids.has(d)) errors.push(`${p.id}: unknown dependency ${d}`);
      if (d === p.id) errors.push(`${p.id}: self-dependency`);
    }
  }
  return errors;
}

// Topological waves (Kahn). Wave 1 = no dependencies. Throws on cycle.
export function payoutWaves(plan) {
  const errors = validatePlan(plan);
  if (errors.length) throw new Error(errors.join("; "));
  const byId = new Map(plan.payouts.map((p) => [p.id, p]));
  const indeg = new Map(plan.payouts.map((p) => [p.id, p.dependsOn.length]));
  const children = new Map(plan.payouts.map((p) => [p.id, []]));
  for (const p of plan.payouts) for (const d of p.dependsOn) children.get(d).push(p.id);
  const waves = [];
  let ready = plan.payouts.filter((p) => indeg.get(p.id) === 0).map((p) => p.id).sort();
  let seen = 0;
  while (ready.length) {
    waves.push(ready.map((id) => byId.get(id)));
    seen += ready.length;
    const next = [];
    for (const id of ready) for (const c of children.get(id)) {
      indeg.set(c, indeg.get(c) - 1);
      if (indeg.get(c) === 0) next.push(c);
    }
    ready = next.sort();
  }
  if (seen !== plan.payouts.length) throw new Error("cycle detected in payout dependencies");
  return waves;
}

// Downstream impact: how many payouts (and how much money) each payout unblocks.
export function impact(plan) {
  const children = new Map(plan.payouts.map((p) => [p.id, []]));
  for (const p of plan.payouts) for (const d of p.dependsOn) children.get(d).push(p.id);
  const byId = new Map(plan.payouts.map((p) => [p.id, p]));
  const memo = new Map();
  const walk = (id) => {
    if (memo.has(id)) return memo.get(id);
    const set = new Set();
    for (const c of children.get(id)) { set.add(c); for (const x of walk(c)) set.add(x); }
    memo.set(id, set);
    return set;
  };
  return plan.payouts.map((p) => {
    const down = walk(p.id);
    const downstreamAmount = [...down].reduce((s, id) => s + Number(byId.get(id).amount), 0);
    return { id: p.id, payee: p.payee, amount: Number(p.amount),
             unblocks: down.size, downstreamAmount,
             totalAtStake: Number(p.amount) + downstreamAmount };
  }).sort((a, b) => b.unblocks - a.unblocks || b.totalAtStake - a.totalAtStake);
}

// Critical path by amount-weighted longest chain (deterministic tie-break by id).
export function criticalPath(plan) {
  const waves = payoutWaves(plan);
  const best = new Map();
  for (const wave of waves) for (const p of wave) {
    let chosen = null;
    for (const d of [...p.dependsOn].sort()) {
      const cand = best.get(d);
      if (!chosen || cand.total > chosen.total) chosen = cand;
    }
    best.set(p.id, { path: [...(chosen?.path || []), p.id],
                     total: (chosen?.total || 0) + Number(p.amount) });
  }
  return [...best.values()].sort((a, b) => b.total - a.total || a.path.join().localeCompare(b.path.join()))[0];
}

// Given completed ids, which payouts are releasable now, which are blocked and by whom.
export function releaseState(plan, completedIds = []) {
  const done = new Set(completedIds);
  const releasable = [], blocked = [], completed = [];
  for (const p of plan.payouts) {
    if (done.has(p.id)) { completed.push(p.id); continue; }
    const waitingOn = p.dependsOn.filter((d) => !done.has(d));
    if (waitingOn.length === 0) releasable.push(p.id);
    else blocked.push({ id: p.id, waitingOn });
  }
  return { completed: completed.sort(), releasable: releasable.sort(), blocked };
}

// Stellar memo guard: text memo max 28 bytes. Deterministic short memo per payout.
export function memoFor(planId, payoutId, wave=1, graphHash="") {
  const memo = graphHash ? `RB:${graphHash.slice(0,8)}:w${wave}:${payoutId}` : `RB:${planId}:${payoutId}`;
  if (new TextEncoder().encode(memo).length > 28) throw new Error(`memo too long (>28 bytes): ${memo}`);
  return memo;
}

// Build unsigned payment intents for the releasable wave. Signing/submitting is
// a separate, explicit step (see src/stellar-testnet.mjs) and never implicit.
export function paymentIntents(plan, completedIds = []) {
  const { releasable } = releaseState(plan, completedIds);
  const byId = new Map(plan.payouts.map((p) => [p.id, p]));
  return releasable.map((id) => {
    const p = byId.get(id);
    return { payoutId: id, destination: p.destination || null, payee: p.payee,
             amount: Number(p.amount).toFixed(7), asset: plan.asset || "XLM",
             memo: memoFor(plan.id, id, waveOf(plan,id), graphHash(plan)) };
  });
}

export function summarize(plan, completedIds = []) {
  const waves = payoutWaves(plan);
  const total = plan.payouts.reduce((s, p) => s + Number(p.amount), 0);
  return { planId: plan.id, asset: plan.asset || "XLM", total,
           waves: waves.map((w) => w.map((p) => p.id)),
           topBlocker: impact(plan)[0],
           criticalPath: criticalPath(plan),
           state: releaseState(plan, completedIds),
           intents: paymentIntents(plan, completedIds) };
}

// --- v2: graph hash, attestation, enforcer (Venice-filtered upgrade Dec14) ---
import { createHash } from "node:crypto";
// Canonical graph hash: sorted payouts, only id/amount/dependsOn/payee. Same plan => same hash.
export function graphHash(plan){
 const canon=plan.payouts.map(p=>({id:p.id,payee:p.payee,amount:Number(p.amount),dependsOn:[...p.dependsOn].sort()}))
  .sort((a,b)=>a.id.localeCompare(b.id));
 return createHash("sha256").update(JSON.stringify({spec:1,id:plan.id,asset:plan.asset||"XLM",payouts:canon})).digest("hex");
}
export function waveOf(plan,id){const ws=payoutWaves(plan);for(let i=0;i<ws.length;i++)if(ws[i].some(p=>p.id===id))return i+1;throw new Error("unknown payout "+id);}
// Attestation model: a payout is releasable iff every dependency is ATTESTED
// (the recipient of that dependency's delivery confirmed receipt), not merely paid.
// Wave-1 nodes (no deps) are releasable after deposit. This closes pay-before-delivery.
export function attestationState(plan, attestedIds=[]){
 const att=new Set(attestedIds); const releasable=[],blocked=[];
 for(const p of plan.payouts){ if(att.has(p.id))continue;
  const waitingOn=p.dependsOn.filter(d=>!att.has(d));
  if(!waitingOn.length)releasable.push(p.id); else blocked.push({id:p.id,waitingOn}); }
 return {attested:[...att].sort(),releasable:releasable.sort(),blocked};
}
// JS simulation of the Soroban escrow enforcer (see contracts/INTERFACE.md).
// NOT on-chain enforcement; honest mock until Soroban deploy. Invariant identical:
// release(id) succeeds iff deposit made AND all deps attested AND not already released.
export class EscrowEnforcer{
 constructor(plan){this.plan=plan;this.hash=graphHash(plan);this.deposited=0;this.released=new Set();this.attested=new Set();this.events=[];}
 deposit(amount){this.deposited+=Number(amount);this.events.push({type:"deposit",amount:Number(amount),graphHash:this.hash});return this.deposited;}
 release(id){
  const p=this.plan.payouts.find(x=>x.id===id); if(!p)throw Object.assign(new Error("unknown payout "+id),{code:"UNKNOWN_PAYOUT"});
  if(this.released.has(id))throw Object.assign(new Error("already released "+id),{code:"ALREADY_RELEASED"});
  const waitingOn=p.dependsOn.filter(d=>!this.attested.has(d));
  if(waitingOn.length)throw Object.assign(new Error(`release rejected: ${id} locked, waiting attestation: ${waitingOn.join(",")}`),{code:"WAVE_LOCKED",waitingOn});
  if(this.deposited<Number(p.amount))throw Object.assign(new Error("insufficient escrow balance"),{code:"INSUFFICIENT_ESCROW"});
  this.deposited-=Number(p.amount);this.released.add(id);
  const ev={type:"release",id,amount:Number(p.amount),wave:waveOf(this.plan,id),memo:memoFor(this.plan.id,id,waveOf(this.plan,id),this.hash)};
  this.events.push(ev);return ev;}
 // Only the recipient side attests: caller names who received the delivery.
 attest(id,attestedBy){ if(!this.released.has(id))throw Object.assign(new Error("cannot attest unreleased "+id),{code:"NOT_RELEASED"});
  this.attested.add(id);const ev={type:"attest",id,attestedBy};this.events.push(ev);return ev;}
 state(){return {graphHash:this.hash,escrowBalance:this.deposited,released:[...this.released].sort(),attested:[...this.attested].sort(),
  releasable:attestationState(this.plan,[...this.attested]).releasable.filter(id=>!this.released.has(id)),blocked:attestationState(this.plan,[...this.attested]).blocked};}
}
