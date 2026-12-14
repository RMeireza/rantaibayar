// Horizon read-back verify: re-derive RantaiBayar state from chain memos only, no DB.
// Usage: node src/verify-horizon.mjs <txHash> [moreHashes...]   (testnet Horizon)
// Offline-testable parser exported for tests.
export function parseMemo(memo){
 const m=/^RB:([0-9a-f]{8}):w(\d+):(.+)$/.exec(memo||"");
 return m?{graphHash8:m[1],wave:Number(m[2]),payoutId:m[3]}:null;
}
export function deriveState(txs){
 const releases=txs.map(t=>({hash:t.hash,...parseMemo(t.memo)})).filter(x=>x.payoutId);
 const hashes=[...new Set(releases.map(r=>r.graphHash8))];
 return {graphHash8:hashes.length===1?hashes[0]:hashes,consistent:hashes.length<=1,
  released:releases.map(r=>r.payoutId).sort(),releases};
}
if(import.meta.url===`file://${process.argv[1]}`){
 const hashes=process.argv.slice(2);
 if(!hashes.length){console.error("pass testnet tx hashes");process.exit(2);}
 const txs=[];
 for(const h of hashes){const r=await fetch(`https://horizon-testnet.stellar.org/transactions/${h}`);
  if(!r.ok)throw new Error(`Horizon ${r.status} for ${h}`);txs.push(await r.json());}
 console.log(JSON.stringify(deriveState(txs),null,1));
}
