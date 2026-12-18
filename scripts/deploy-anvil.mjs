#!/usr/bin/env node
// Local chain only: deploys a stand-in stock factory, three LocalStock tokens and HolldoraLedger (publisher = dev account 0,
// proxy code hash = LocalStock's) to an anvil node started with --chain-id 4663, then moves tokens between dev accounts over
// three UTC days (mints, transfers, a self-transfer, a burn to the zero address) so a census can be built from real logs.
// Prints addresses, tx hashes and gas as JSON. Uses anvil's well-known public dev keys; refuses any RPC not on localhost.
//   node scripts/deploy-anvil.mjs http://127.0.0.1:7261
import { createPublicClient, createWalletClient, encodePacked, http, keccak256, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync } from "node:fs";

const url = process.argv[2] ?? "http://127.0.0.1:7261";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error("local RPC only");
// anvil default accounts 0..5 (public test keys printed by anvil itself)
const KEYS = [
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
  "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba",
];
const chain = { id: 4663, name: "anvil-4663", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [url] } } };
const accounts = KEYS.map((k) => privateKeyToAccount(k));
const pub = createPublicClient({ chain, transport: http(url) });
const w = accounts.map((account) => createWalletClient({ chain, transport: http(url), account }));
const art = (file, name) => JSON.parse(readFileSync(new URL(`../contracts/out/${file}/${name}.json`, import.meta.url)));
const ledgerArt = art("HolldoraLedger.sol", "HolldoraLedger");
const stockArt = art("LocalStock.sol", "LocalStock");
const factoryArt = art("Helpers.sol", "MockFactory");
const raw = async (method, params = []) => (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json())).result;

const gas = {};
const wait = async (hash, label) => {
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${label} failed`);
  if (label) gas[label] = Number(r.gasUsed);
  return r;
};
const deploy = async (i, a, args, label) => (await wait(await w[i].deployContract({ abi: a.abi, bytecode: a.bytecode.object, args }), label)).contractAddress;
const write = async (i, address, abi, functionName, args, label) => wait(await w[i].writeContract({ address, abi, functionName, args }), label);

// anvil has no ArbSys precompile: a stand-in answers arbBlockNumber() with the local block number.
await raw("anvil_setCode", ["0x0000000000000000000000000000000000000064", art("Helpers.sol", "MockArbSys").deployedBytecode.object]);
const factory = await deploy(0, factoryArt, [], "deploy MockFactory");
const SYMS = ["LSA", "LSB", "LSC"];
const stocks = [];
for (const s of SYMS) {
  const uid = keccak256(encodePacked(["string"], [s]));
  const t = await deploy(0, stockArt, [uid, s], `deploy ${s}`);
  await write(0, factory, factoryArt.abi, "set", [uid, t]);
  stocks.push({ symbol: s, address: t.toLowerCase(), block: Number(await pub.getBlockNumber()) });
}
const code = await raw("eth_getCode", [stocks[0].address, "latest"]);
const codehash = keccak256(code);
const ledgerDeploy = await w[0].deployContract({ abi: ledgerArt.abi, bytecode: ledgerArt.bytecode.object, args: [accounts[0].address, factory, codehash] });
const lr = await wait(ledgerDeploy, "deploy HolldoraLedger");
const ledger = lr.contractAddress;

// three UTC days of activity
const A = accounts.map((a) => a.address);
const day = async (moves) => {
  for (const [i, t, fn, args] of moves) await write(i, stocks[t].address, stockArt.abi, fn, args);
};
const nextDay = async () => {
  const ts = Number((await pub.getBlock()).timestamp);
  await raw("evm_setNextBlockTimestamp", [86400 * (Math.floor(ts / 86400) + 1) + 600]);
  await raw("evm_mine");
};
const e = (n) => parseEther(String(n));
await day([
  [0, 0, "mint", [A[1], e(100)]],
  [0, 0, "mint", [A[2], e(50)]],
  [0, 0, "mint", [A[3], e(7)]],
  [0, 1, "mint", [A[1], e(30)]],
  [0, 1, "mint", [A[4], e(12)]],
  [0, 2, "mint", [A[5], e(5)]],
  [1, 0, "transfer", [A[4], e(10)]],
  [2, 0, "transfer", [A[2], e(5)]], // self-transfer
]);
const day1Block = Number(await pub.getBlockNumber());
await nextDay();
await day([
  [3, 0, "transfer", ["0x0000000000000000000000000000000000000000", e(7)]], // burn: account 3 leaves the list
  [1, 1, "transfer", [A[5], e(30)]], // account 1 leaves LSB
  [0, 2, "mint", [A[1], e(2)]],
]);
await nextDay();
await day([[4, 0, "transfer", [A[3], e(1)]]]);
await nextDay();
const head = Number(await pub.getBlockNumber());
console.log(JSON.stringify({ ledger: ledger.toLowerCase(), deployTx: ledgerDeploy, deployBlock: Number(lr.blockNumber), factory, codehash, stocks, accounts: A, day1Block, head, gas }));
