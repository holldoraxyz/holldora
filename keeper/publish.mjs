#!/usr/bin/env node
// Step 3: puts day roots on chain with HolldoraLedger.publishDay. Dry run by default: prints each call and the gas the
// node estimates for it, sends nothing.
//   node keeper/publish.mjs --ledger 0x… [--data data/census] [--days 7] [--send]
// --send signs with the publisher key from the file named by HOLLDORA_PUBLISHER_KEY_PATH. Days already on chain with the
// same root are skipped; a different root within 7 days of the first publication becomes a revision (same snapshot block).
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { encodeFunctionData, formatEther, getAddress } from "viem";
import { loadAccount, publicClient, walletClient } from "./signer.mjs";

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const SEND = args.includes("--send");
const ledger = getAddress(opt("--ledger", process.env.HOLLDORA_LEDGER ?? "0x0000000000000000000000000000000000000000"));
const DATA = opt("--data", fileURLToPath(new URL("../data/census/", import.meta.url))).replace(/\/?$/, "/");
const abi = JSON.parse(readFileSync(new URL("../src/lib/contracts/ledger-abi.json", import.meta.url), "utf8"));
const index = JSON.parse(readFileSync(`${DATA}index.json`, "utf8"));
const LAST = Number(opt("--days", index.days.length));

const read = (functionName, a = []) => publicClient.readContract({ address: ledger, abi, functionName, args: a });
const chainId = await publicClient.getChainId();
const code = await publicClient.getCode({ address: ledger });
if (!code || code === "0x") throw new Error(`no contract at ${ledger} on chain ${chainId}`);
const account = loadAccount();
const publisher = (await read("publisher")).toLowerCase();
const from = account?.address ?? publisher;
if (SEND && !account) throw new Error("--send needs HOLLDORA_PUBLISHER_KEY_PATH");
if (account && account.address.toLowerCase() !== publisher) throw new Error(`the key is ${account.address}, the ledger's publisher is ${publisher}`);
const latestDay = Number(await read("latestDay"));
const published = Number(await read("publishedDays"));
console.log(`chain ${chainId}, ledger ${ledger}, publisher ${publisher}, ${published} days on chain (latest ${latestDay}), mode ${SEND ? "SEND" : "dry run"}`);

let spent = 0n;
for (const d of index.days.slice(-LAST)) {
  const [versions] = await read("dayInfo", [d.day]);
  if (Number(versions) > 0) {
    const [, v] = await read("latest", [d.day]);
    if (v.root.toLowerCase() === d.root.toLowerCase()) {
      console.log(`day ${d.day} (${d.date}): already on chain with this root, skipped`);
      continue;
    }
    console.log(`day ${d.day} (${d.date}): on chain with a different root, sending a revision`);
  } else if (d.day <= latestDay) {
    console.log(`day ${d.day} (${d.date}): older than the latest published day ${latestDay}; days go in order, skipped`);
    continue;
  }
  const file = JSON.parse(gunzipSync(readFileSync(`${DATA}day-${d.day}.json.gz`)).toString("utf8"));
  const callArgs = [d.day, BigInt(file.snapshotBlock), file.root, file.leafCount, file.tokenCount, BigInt(file.holderTotal), file.fileSha256];
  const data = encodeFunctionData({ abi, functionName: "publishDay", args: callArgs });
  let gas;
  try {
    gas = await publicClient.estimateGas({ account: from, to: ledger, data });
  } catch (e) {
    console.log(`day ${d.day} (${d.date}): the node refuses it: ${(e.shortMessage ?? e.message).slice(0, 200)}`);
    break;
  }
  console.log(`day ${d.day} (${d.date}): publishDay(${callArgs.map(String).join(", ")}) ~${gas} gas`);
  if (!SEND) continue;
  const hash = await walletClient(account).sendTransaction({ to: ledger, data, gas: (gas * 13n) / 10n });
  const r = await publicClient.waitForTransactionReceipt({ hash });
  spent += r.gasUsed * r.effectiveGasPrice;
  console.log(`  ${r.status} tx ${hash} block ${r.blockNumber} gasUsed ${r.gasUsed}`);
  if (r.status !== "success") break;
}
if (SEND) console.log(`fees paid: ${formatEther(spent)} ETH`);
