#!/usr/bin/env node
// Checks a HolldoraLedger deployment against this repository, using only the chain:
//   node scripts/verify-deployment.mjs --ledger 0x… --tx 0x…
// 1. chain id is 4663; 2. the creation transaction carries exactly this repository's compiled HolldoraLedger bytecode followed
// by the three constructor arguments, and created that address; 3. the arguments read back: factory is Robinhood's stock
// factory, proxyCodehash is the official stock proxy code hash, publisher is the address in the creation input; 4. the fixed
// rules read back (DAY 86400, REVISION_WINDOW 7 days, READ_GAS 50000, MAX_DEPTH 24); 5. the contract holds no ETH; 6. when
// src/config/contracts.ts DEPLOYED is filled, it names the same address, block, transaction and publisher.
// RPC: VERIFY_RPC_URL if set (any URL), otherwise the official Robinhood Chain RPC resolved over DNS-over-HTTPS.
// Exit code 0 only when every check passes.
import { readFileSync } from "node:fs";
import { decodeAbiParameters, decodeFunctionResult, encodeFunctionData, getAddress } from "viem";
import { rpc as rhRpc } from "./rhrpc.mjs";

const STOCK_FACTORY = "0x4783c67b63de2b358ac5951a7d41f47a38f3c046";
const STOCK_PROXY_CODEHASH = "0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630";
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => (v.startsWith("--") ? [...acc, [v.slice(2), all[i + 1]]] : acc), []));
const URL_ = process.env.VERIFY_RPC_URL;
const rpc = URL_
  ? async (method, params = []) => {
      const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
      if (r.error) throw new Error("RPC refused the request");
      return r.result;
    }
  : rhRpc;
const art = JSON.parse(readFileSync(new URL("../src/lib/contracts/bytecode.json", import.meta.url)));
const abi = JSON.parse(readFileSync(new URL("../src/lib/contracts/ledger-abi.json", import.meta.url)));
const cfg = readFileSync(new URL("../src/config/contracts.ts", import.meta.url), "utf8");
const cfgDeployed = {
  ledger: (/ledger: "(0x[0-9a-fA-F]{40})"/.exec(cfg)?.[1] ?? "").toLowerCase(),
  block: Number(/deployBlock: (\d+)/.exec(cfg)?.[1] ?? 0),
  tx: (/deployTx: "(0x[0-9a-fA-F]{64})"/.exec(cfg)?.[1] ?? "").toLowerCase(),
  publisher: (/publisher: "(0x[0-9a-fA-F]{40})"/.exec(cfg)?.[1] ?? "").toLowerCase(),
};

let failed = 0;
const check = (label, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};
const ledger = args.ledger && getAddress(args.ledger);
if (!ledger || !args.tx) {
  console.log("usage: verify-deployment.mjs --ledger 0x… --tx 0x… [--local] (--local: skip the mainnet factory and code hash checks)");
  process.exit(2);
}
const local = "local" in args || process.argv.includes("--local");
const read = async (fn, a = []) => decodeFunctionResult({ abi, functionName: fn, data: await rpc("eth_call", [{ to: ledger, data: encodeFunctionData({ abi, functionName: fn, args: a }) }, "latest"]) });

const chainId = Number(BigInt(await rpc("eth_chainId")));
check("chain id 4663 (Robinhood Chain)", chainId === 4663, `got ${chainId}`);
check("HolldoraLedger has code", ((await rpc("eth_getCode", [ledger, "latest"])) ?? "0x").length > 2);
const tx = await rpc("eth_getTransactionByHash", [args.tx]);
const rc = await rpc("eth_getTransactionReceipt", [args.tx]);
check("creation tx created this address", !!rc && rc.status === "0x1" && rc.contractAddress && getAddress(rc.contractAddress) === ledger, rc?.contractAddress ?? "no receipt");
const code = art.HolldoraLedger.toLowerCase();
const input = (tx?.input ?? "").toLowerCase();
check("creation input starts with this repository's HolldoraLedger bytecode", input.startsWith(code), `${(code.length - 2) / 2} bytes compiled`);
const tail = "0x" + input.slice(code.length);
check("exactly three constructor arguments follow", tail.length === 2 + 3 * 64, `${(tail.length - 2) / 2} bytes`);
let ctor = [];
try {
  ctor = decodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "bytes32" }], tail);
} catch {
  // reported below
}
const [pubArg, factoryArg, hashArg] = ctor;
const [publisher, factory, proxyCodehash] = [await read("publisher"), await read("factory"), await read("proxyCodehash")];
check("publisher() equals the creation argument", !!pubArg && publisher.toLowerCase() === pubArg.toLowerCase(), publisher);
if (!local) {
  check("factory() is Robinhood's stock token factory", factory.toLowerCase() === STOCK_FACTORY && factoryArg?.toLowerCase() === STOCK_FACTORY, factory);
  check("proxyCodehash() is the official stock proxy code hash", proxyCodehash.toLowerCase() === STOCK_PROXY_CODEHASH && hashArg?.toLowerCase() === STOCK_PROXY_CODEHASH, proxyCodehash);
}
check(
  "DAY 86400, REVISION_WINDOW 604800, READ_GAS 50000, MAX_DEPTH 24",
  Number(await read("DAY")) === 86400 && Number(await read("REVISION_WINDOW")) === 604800 && Number(await read("READ_GAS")) === 50000 && Number(await read("MAX_DEPTH")) === 24,
);
check("contract holds no ETH", BigInt(await rpc("eth_getBalance", [ledger, "latest"])) === 0n);
if (cfgDeployed.ledger) {
  check(
    "src/config/contracts.ts DEPLOYED matches",
    cfgDeployed.ledger === ledger.toLowerCase() && cfgDeployed.tx === args.tx.toLowerCase() && cfgDeployed.block === Number(BigInt(rc?.blockNumber ?? "0x0")) && cfgDeployed.publisher === publisher.toLowerCase(),
    `${cfgDeployed.ledger} block ${cfgDeployed.block}`,
  );
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
