#!/usr/bin/env node
// Step 1 of the census: finds the official stock tokens (factory events, then code hash + factory.tokenAddress(uid) + supply
// read on chain) and appends every Transfer log of each token to <cache>/transfers/<token>.csv
// ("block,logIndex,from,to,value"), resumable per token. Read-only: needs no key.
//   node keeper/scan.mjs [--to <block>] [--only <token,...>]
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { decodeAbiParameters, decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { call, eachLogs, hex, rpc, rpcBatch } from "./rh.mjs";
import { CACHE_DIR, FACTORY_DEPLOYED_TOPIC, STOCK_FACTORY, STOCK_PROXY_CODEHASH, TRANSFER_TOPIC } from "./config.mjs";

const args = process.argv.slice(2);
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
mkdirSync(`${CACHE_DIR}transfers`, { recursive: true });
const abi = parseAbi([
  "function tokenAddress(bytes32) view returns (address)",
  "function uid() view returns (bytes32)",
  "function totalSupply() view returns (uint256)",
]);

const head = Number(opt("--to") ?? parseInt(await rpc("eth_blockNumber"), 16));
const officialsFile = `${CACHE_DIR}officials.json`;
let officials = existsSync(officialsFile) ? JSON.parse(readFileSync(officialsFile, "utf8")) : { scannedTo: -1, tokens: [] };

// 1. Factory events since the last read (all windows in one batch), then each token checked in batches: code hash,
//    factory.tokenAddress(uid) == token, supply > 0.
async function batched(calls, size = Number(process.env.SCAN_BATCH ?? 4)) {
  const out = [];
  for (let i = 0; i < calls.length; i += size) {
    const part = calls.slice(i, i + size);
    let answers = await rpcBatch(part);
    // entries refused by a rate limit are asked again (alone) until answered
    for (let k = 0; k < answers.length; k++) {
      while (answers[k].error && /429|rate limit/i.test(JSON.stringify(answers[k].error))) {
        if (process.env.RH_DEBUG) process.stderr.write(`  retry entry ${i + k}\n`);
        await new Promise((r) => setTimeout(r, 5_000));
        answers[k] = (await rpcBatch([part[k]]))[0];
      }
    }
    out.push(...answers);
  }
  return out;
}
// --seed <file> --seed-to <block>: start from a list of factory events read earlier (same event, same factory), so only the
// blocks after it are read again. Every token is still checked on chain below; nothing from the seed is trusted beyond the
// event itself (token, uid, name, symbol, block, tx).
let seeded = [];
if (opt("--seed") && officials.scannedTo < 0) {
  const seed = JSON.parse(readFileSync(opt("--seed"), "utf8"));
  seeded = (seed.deployed ?? seed.tokens).map(({ address, uid, name, symbol, block, tx }) => ({ address, uid, name, symbol, block, tx }));
  officials.scannedTo = Number(opt("--seed-to") ?? seed.head);
  console.log(`seeded ${seeded.length} factory events to block ${officials.scannedTo}`);
}
if (officials.scannedTo < head || seeded.length) {
  const wins = [];
  // windows of 100,000 blocks: the node answers those without a cost refusal
  for (let lo = officials.scannedTo + 1; lo <= head; lo += 100_000) wins.push([lo, Math.min(head, lo + 99_999)]);
  const answers = await batched(wins.map(([lo, hi]) => ({ method: "eth_getLogs", params: [{ address: STOCK_FACTORY, topics: [FACTORY_DEPLOYED_TOPIC], fromBlock: hex(lo), toBlock: hex(hi) }] })));
  const found = [...seeded];
  for (const a of answers) {
    if (a.error) throw new Error(`factory logs: ${JSON.stringify(a.error)}`);
    for (const l of a.result) {
      const [token, name, symbol] = decodeAbiParameters([{ type: "address" }, { type: "string" }, { type: "string" }], l.data);
      found.push({ address: token.toLowerCase(), uid: l.topics[1], name, symbol, block: parseInt(l.blockNumber, 16), tx: l.transactionHash });
    }
  }
  // One eth_call (OfficialCheck by state override) answers code hash, factory.tokenAddress(uid) and totalSupply for every token.
  const helper = JSON.parse(readFileSync(new URL("../src/lib/contracts/officialcheck.json", import.meta.url), "utf8"));
  const VIRTUAL = "0x00000000000000000000000000000000000c0de6";
  for (let i = 0; i < found.length; i += 100) {
    const part = found.slice(i, i + 100);
    const data = encodeFunctionData({ abi: helper.abi, functionName: "check", args: [STOCK_FACTORY, part.map((f) => f.address), part.map((f) => f.uid)] });
    const ret = await rpc("eth_call", [{ to: VIRTUAL, data, gas: hex(200_000_000) }, "latest", { [VIRTUAL]: { code: helper.deployedBytecode } }]);
    const [hashes, named, supplies] = decodeFunctionResult({ abi: helper.abi, functionName: "check", data: ret });
    part.forEach((f, k) => {
      f.codeOk = hashes[k].toLowerCase() === STOCK_PROXY_CODEHASH;
      f.factoryOk = named[k].toLowerCase() === f.address;
      f.supply = supplies[k].toString();
      f.official = f.codeOk && f.factoryOk && supplies[k] > 0n;
      officials.tokens.push(f);
    });
  }
  officials.scannedTo = head;
  writeFileSync(officialsFile, JSON.stringify(officials, null, 1));
  console.log(`factory events read to ${head}: ${officials.tokens.length} tokens, ${officials.tokens.filter((t) => t.official).length} pass`);
}

// 2. Transfer logs per official token, several tokens per JSON-RPC batch. Each token keeps its own window size: halved
// when the node says a window holds more than 10,000 logs, doubled again (up to 10,000,000 blocks) after quiet windows.
const only = opt("--only")?.toLowerCase().split(",");
const cursorsFile = `${CACHE_DIR}cursors.json`;
const cursors = existsSync(cursorsFile) ? JSON.parse(readFileSync(cursorsFile, "utf8")) : {};
const spansFile = `${CACHE_DIR}spans.json`;
const spans = existsSync(spansFile) ? JSON.parse(readFileSync(spansFile, "utf8")) : {};
// Order: most-held names first (so a run cut short still covers the tokens people look up), then the rest by address.
const FIRST = (process.env.SCAN_FIRST ?? "TSLA,NVDA,AAPL,AMZN,MSFT,GOOGL,META,SPY,QQQ,AMD,PLTR,COIN,HOOD,NFLX,MSTR,SGOV,GLD,AVGO,ORCL,UBER").split(",");
const rank = (t) => (FIRST.includes(t.symbol) ? FIRST.indexOf(t.symbol) : FIRST.length);
const tokens = officials.tokens
  .filter((t) => t.official && (!only || only.includes(t.address)))
  .sort((x, y) => rank(x) - rank(y) || (x.address < y.address ? -1 : 1));
const BATCH = Number(process.env.SCAN_BATCH ?? 4);
const MAX_SPAN = 10_000_000;
const TOO_MANY = /exceeds limit|too many|too large|query returned more/i;
const cursorOf = (t) => cursors[t.address] ?? t.block - 1;
let rows = 0;
const started = Date.now();
// Round robin over unfinished tokens, so quiet tokens finish in a few windows while busy ones advance window by window.
let turn = 0;
let backoff = 15_000;
for (;;) {
  const pending = tokens.filter((t) => cursorOf(t) < head);
  if (!pending.length) break;
  const part = [];
  for (let k = 0; k < Math.min(BATCH, pending.length); k++) part.push(pending[(turn + k) % pending.length]);
  turn = (turn + part.length) % Math.max(1, pending.length);
  const reqs = part.map((t) => {
    const lo = cursorOf(t) + 1;
    const span = spans[t.address] ?? MAX_SPAN;
    const hi = Math.min(head, lo + span - 1);
    return { t, lo, hi, call: { method: "eth_getLogs", params: [{ address: t.address, topics: [TRANSFER_TOPIC], fromBlock: hex(lo), toBlock: hex(hi) }] } };
  });
  const answers = await rpcBatch(reqs.map((r) => r.call));
  let limited = 0;
  answers.forEach((a, i) => {
    const { t, lo, hi } = reqs[i];
    if (a.error) {
      const msg = JSON.stringify(a.error);
      if (TOO_MANY.test(msg)) spans[t.address] = Math.max(1_000, Math.floor((hi - lo + 1) / 2));
      else if (/429|rate limit/i.test(msg)) {
        limited++;
        // cost refusal: try a narrower window next time (not below 50,000 blocks)
        spans[t.address] = Math.max(50_000, Math.floor((hi - lo + 1) / 2));
      }
      else process.stderr.write(`  ${t.symbol} ${lo}-${hi}: ${msg.slice(0, 160)}\n`);
      return;
    }
    const logs = a.result;
    if (logs.length) {
      appendFileSync(`${CACHE_DIR}transfers/${t.address}.csv`, logs.map((l) => `${parseInt(l.blockNumber, 16)},${parseInt(l.logIndex, 16)},0x${l.topics[1].slice(26)},0x${l.topics[2].slice(26)},${BigInt(l.data)}`).join("\n") + "\n");
    }
    rows += logs.length;
    cursors[t.address] = hi;
    if (logs.length < 4_000) spans[t.address] = Math.min(MAX_SPAN, (spans[t.address] ?? MAX_SPAN) * 2);
    if (hi >= head) console.log(`${t.symbol} ${t.address} complete to ${head}`);
  });
  writeFileSync(cursorsFile, JSON.stringify(cursors));
  writeFileSync(spansFile, JSON.stringify(spans));
  const done = tokens.filter((t) => cursorOf(t) >= head).length;
  process.stderr.write(`  ${new Date().toISOString().slice(11, 19)} rows +${rows} done ${done}/${tokens.length}${limited ? ` (${limited} limited)` : ""}\n`);
  // The node rate-limits by query cost: wait and ask again, waiting longer while it keeps refusing.
  if (limited === answers.length) {
    turn = (turn - part.length + pending.length) % pending.length; // same tokens again
    await new Promise((r) => setTimeout(r, backoff));
    backoff = Math.min(120_000, backoff * 1.5);
  } else backoff = 15_000;
}
console.log(`done in ${Math.round((Date.now() - started) / 1000)} s, ${rows} rows`);
