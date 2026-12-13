#!/usr/bin/env node
// Lists every official stock token in HolldoraLedger (listStock is permissionless; the contract itself checks the proxy code
// hash and the factory's answer). Dry run by default.
//   node keeper/list-stocks.mjs --ledger 0x… [--send]
// --send signs with the key file named by HOLLDORA_LISTER_KEY_PATH (any funded wallet; falls back to
// HOLLDORA_PUBLISHER_KEY_PATH). Tokens already listed are skipped.
import { readFileSync } from "node:fs";
import { encodeFunctionData, formatEther, getAddress } from "viem";
import { loadAccount, publicClient, walletClient } from "./signer.mjs";
import { CACHE_DIR } from "./config.mjs";

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const SEND = args.includes("--send");
const ledger = getAddress(opt("--ledger", process.env.HOLLDORA_LEDGER ?? "0x0000000000000000000000000000000000000000"));
const abi = JSON.parse(readFileSync(new URL("../src/lib/contracts/ledger-abi.json", import.meta.url), "utf8"));
const officials = JSON.parse(readFileSync(`${CACHE_DIR}officials.json`, "utf8")).tokens.filter((t) => t.official);
const account = loadAccount("HOLLDORA_LISTER_KEY_PATH") ?? loadAccount();
if (SEND && !account) throw new Error("--send needs HOLLDORA_LISTER_KEY_PATH or HOLLDORA_PUBLISHER_KEY_PATH");
const from = account?.address ?? "0x000000000000000000000000000000000000dEaD";
let spent = 0n;
let todo = 0;
for (const t of officials.sort((a, b) => a.block - b.block)) {
  if (Number(await publicClient.readContract({ address: ledger, abi, functionName: "listedAt", args: [t.address] })) !== 0) continue;
  todo++;
  const data = encodeFunctionData({ abi, functionName: "listStock", args: [t.address] });
  let gas;
  try {
    gas = await publicClient.estimateGas({ account: from, to: ledger, data });
  } catch (e) {
    console.log(`${t.symbol} ${t.address}: refused: ${(e.shortMessage ?? e.message).slice(0, 160)}`);
    continue;
  }
  console.log(`${t.symbol} ${t.address}: listStock ~${gas} gas`);
  if (!SEND) continue;
  const hash = await walletClient(account).sendTransaction({ to: ledger, data, gas: (gas * 13n) / 10n });
  const r = await publicClient.waitForTransactionReceipt({ hash });
  spent += r.gasUsed * r.effectiveGasPrice;
  console.log(`  ${r.status} ${hash} gasUsed ${r.gasUsed}`);
}
console.log(`${todo} token(s) not listed yet${SEND ? `, fees paid ${formatEther(spent)} ETH` : " (dry run)"}`);
