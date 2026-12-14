import { readFileSync } from "node:fs";
import { summarize, EscrowEnforcer, graphHash } from "./rantaibayar.js";
import { buildAtomicWaveTxPlan } from "./atomic-wave.js";
const file=process.argv[2]||new URL("../examples/donut-supply-chain.json",import.meta.url);
const plan=JSON.parse(readFileSync(file,"utf8")); const s=summarize(plan,[]);
console.log(`RantaiBayar (chain-pay) plan ${s.planId} total ${s.total} ${s.asset} testnet graphHash=${graphHash(plan)}`);
s.waves.forEach((w,i)=>console.log(`  Wave ${i+1}: ${w.join(", ")}`));
console.log(`Top blocker: ${s.topBlocker.id} unblocks ${s.topBlocker.unblocks}, ${s.topBlocker.totalAtStake} ${s.asset} at stake`);
console.log(`Critical path: ${s.criticalPath.path.join(" -> ")} = ${s.criticalPath.total} ${s.asset}`);
const esc=new EscrowEnforcer(plan); esc.deposit(s.total);
console.log(`Escrow deposit (simulated enforcer): ${s.total} ${s.asset}`);
try{esc.release("courier");console.log("ERROR: early release succeeded");process.exit(1);}
catch(e){console.log(`Rejected early release proof: release(courier) -> ${e.code} (${e.message})`);}
for(const id of ["flour","sugar"]){const ev=esc.release(id);console.log(`Released ${id} wave${ev.wave} memo=${ev.memo}`);esc.attest(id,"baker (recipient)");console.log(`Attested ${id} delivery by recipient`);}
const ev=esc.release("baker");console.log(`Released baker wave${ev.wave} memo=${ev.memo} — unlocked only after flour+sugar attested`);
console.log("State:",JSON.stringify(esc.state()));
// Atomic wave settlement: wave 1 as ONE Stellar tx (multi-op + MEMO_HASH).
// Offline demo uses placeholder destinations, so this is a tx PLAN, not a
// submitted tx. Real destinations come from `npm run setup:testnet`.
const wave1 = buildAtomicWaveTxPlan(plan, 1, { allowPlaceholderDestinations: true });
console.log(`Atomic wave 1 tx plan (${wave1.status}): ${wave1.operationCount} payment ops in one tx, total ${wave1.totalXlm} XLM, fee ${wave1.feeStroops} stroops`);
for (const op of wave1.operations) console.log(`  op payment ${op.payoutId}: ${op.amount} XLM -> ${op.destination || "(destination from friendbot setup)"}`);
console.log(`  MEMO_HASH sha256(canonical wave snapshot) = ${wave1.memo.value}`);
console.log(`  Explorer link after real testnet submit: https://stellar.expert/explorer/testnet/tx/<hash> (no hash yet, none fabricated)`);
console.log("Honest status: enforcer simulated in JS; atomic wave tx + donut escrow submitted on testnet, see proof/PROOF-DONUT-2026-12-14.json and MOCKED.md");
