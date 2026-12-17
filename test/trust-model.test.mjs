import test from "node:test"; import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {graphHash,EscrowEnforcer} from "../src/rantaibayar.js";
const plan=JSON.parse(readFileSync(new URL("../examples/donut-supply-chain.json",import.meta.url),"utf8"));
// JS enforcer mirrors the contract invariant; actor-auth enforcement itself
// lives in the Soroban contract (cargo trust tests), not in this simulation.
test("partial attestation never unlocks a multi-dep wave",()=>{
 const e=new EscrowEnforcer(plan);e.deposit(127);
 e.release("flour");e.attest("flour","baker");
 // Sugar not even released: baker stays locked, no funds move for baker.
 assert.throws(()=>e.release("baker"),x=>x.code==="WAVE_LOCKED"&&x.waitingOn.includes("sugar"));
 assert.equal(e.state().escrowBalance,127-40);});
test("attestation alone moves no money; release conserves escrow",()=>{
 const e=new EscrowEnforcer(plan);e.deposit(127);
 e.release("flour");e.release("sugar");
 const before=e.state().escrowBalance;
 e.attest("flour","baker");e.attest("sugar","baker");
 assert.equal(e.state().escrowBalance,before);
 e.release("baker");
 assert.equal(e.state().escrowBalance,before-30);});
test("plan substitution is detectable: payee or amount change changes graph hash",()=>{
 const swapped=structuredClone(plan);swapped.payouts[0].payee="attacker";
 assert.notEqual(graphHash(plan),graphHash(swapped));
 const inflated=structuredClone(plan);inflated.payouts[0].amount+=1;
 assert.notEqual(graphHash(plan),graphHash(inflated));});
