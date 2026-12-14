// Testnet proof step — EXPLICIT, opt-in, testnet only. Never mainnet, never real funds.
// Requires: npm install @stellar/stellar-sdk  (not needed for core demo/tests)
// Usage: STELLAR_TESTNET_SECRET=S... node src/stellar-testnet.mjs <destination G...> <amount> <memo>
// The secret is read from env only, never printed, never committed. Use a throwaway
// Friendbot-funded testnet account created for this demo.
import * as StellarSdk from "@stellar/stellar-sdk";

const [destination, amount, memo] = process.argv.slice(2);
const secret = process.env.STELLAR_TESTNET_SECRET;
if (!secret || !destination || !amount) {
  console.error("Set STELLAR_TESTNET_SECRET (throwaway testnet only) and pass <destination> <amount> <memo>");
  process.exit(2);
}
if (!destination.startsWith("G") || destination.length !== 56) throw new Error("destination must be a Stellar G-address");

const server = new StellarSdk.Horizon.Server("https://horizon-testnet.stellar.org");
const source = StellarSdk.Keypair.fromSecret(secret);
const account = await server.loadAccount(source.publicKey());
const tx = new StellarSdk.TransactionBuilder(account, {
  fee: StellarSdk.BASE_FEE,
  networkPassphrase: StellarSdk.Networks.TESTNET,
})
  .addOperation(StellarSdk.Operation.payment({ destination, asset: StellarSdk.Asset.native(), amount }))
  .addMemo(StellarSdk.Memo.text(memo || "RB:demo"))
  .setTimeout(60)
  .build();
tx.sign(source);
const res = await server.submitTransaction(tx);
console.log(`Testnet payment submitted: hash=${res.hash}`);
console.log(`Verify: https://stellar.expert/explorer/testnet/tx/${res.hash}`);
