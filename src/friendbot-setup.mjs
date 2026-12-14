// One-click testnet setup: throwaway keypairs + Friendbot funding.
// TESTNET ONLY, zero real funds. Secrets are written ONLY to the --out env
// file (mode 600, gitignored), never printed, never committed.
// Usage:
//   npm run setup:testnet -- --dry-run          # show roles, no keys, no network
//   npm run setup:testnet                       # payer + one account per payout id
//   npm run setup:testnet -- --out .env.local --plan examples/donut-supply-chain.json
// Requires optional dep: npm install @stellar/stellar-sdk
import { readFileSync, writeFileSync } from "node:fs";
import { FRIENDBOT_URL, stellarExpertAccountLink } from "./atomic-wave.js";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const outIdx = args.indexOf("--out");
const outFile = outIdx >= 0 ? args[outIdx + 1] : ".env.local";
const planIdx = args.indexOf("--plan");
const planFile = planIdx >= 0 ? args[planIdx + 1]
  : new URL("../examples/donut-supply-chain.json", import.meta.url);
const plan = JSON.parse(readFileSync(planFile, "utf8"));
const roles = ["payer", ...plan.payouts.map((p) => p.id)];

if (dryRun) {
  console.log(`Dry run: would create + Friendbot-fund ${roles.length} throwaway testnet accounts: ${roles.join(", ")}`);
  console.log(`Secrets would go to ${outFile} (mode 600, gitignored), public keys + explorer links printed.`);
  process.exit(0);
}

let sdk;
try { sdk = await import("@stellar/stellar-sdk"); }
catch { console.error("Missing optional dep. Run: npm install @stellar/stellar-sdk"); process.exit(2); }

const lines = ["# Throwaway Friendbot TESTNET secrets. Never mainnet, never commit."];
for (const role of roles) {
  const kp = sdk.Keypair.random();
  const res = await fetch(`${FRIENDBOT_URL}/?addr=${encodeURIComponent(kp.publicKey())}`);
  if (!res.ok) { console.error(`Friendbot failed for ${role}: HTTP ${res.status}`); process.exit(1); }
  const envName = `RB_${role.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;
  lines.push(`${envName}_PUBLIC=${kp.publicKey()}`, `${envName}_SECRET=${kp.secret()}`);
  console.log(`${role}: ${kp.publicKey()}  ${stellarExpertAccountLink(kp.publicKey())}`);
}
writeFileSync(outFile, lines.join("\n") + "\n", { mode: 0o600 });
console.log(`Secrets written to ${outFile} (mode 600). Next: build wave tx plan with these destinations, sign with payer, submit to Horizon testnet.`);
