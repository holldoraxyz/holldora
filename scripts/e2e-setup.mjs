#!/usr/bin/env node
// Local end-to-end only. Prepares an anvil node (--chain-id 4663) and a census for the browser run, with the same keeper code
// that runs on mainnet:
//   1. scripts/deploy-anvil.mjs: factory stand-in, three LocalStock tokens, HolldoraLedger, three days of transfers;
//   2. writes a keeper cache (officials, cursors, transfers.csv) from the node's own Transfer logs;
//   3. keeper/build.mjs builds the day files; then ONE leaf of the first day is changed on purpose (holder = dev account 2,
//      LSA) and that day's root and file hash recomputed, so the browser run has a real disagreement to claim;
//   4. keeper/list-stocks.mjs --send (dev account 1) and keeper/publish.mjs --send (dev account 0, the publisher).
// Writes everything under <work>; prints JSON. Refuses any RPC that is not on localhost.
//   node scripts/e2e-setup.mjs http://127.0.0.1:7261 <work dir>
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { MAX, ZERO, buildTree, rootOf } from "../keeper/census.mjs";

const url = process.argv[2] ?? "http://127.0.0.1:7261";
const work = process.argv[3];
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error("local RPC only");
if (!work) throw new Error("usage: e2e-setup.mjs <rpc> <work dir>");
const here = (x) => fileURLToPath(new URL(x, import.meta.url));
const cache = join(work, "cache/");
const data = join(work, "data/");
const keys = join(work, "keys/");
for (const d of [cache, join(cache, "transfers"), data, keys]) mkdirSync(d, { recursive: true });

const dep = JSON.parse(execFileSync("node", [here("./deploy-anvil.mjs"), url], { encoding: "utf8" }).trim().split("\n").pop());
const raw = async (method, params = []) => (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json())).result;
const T = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const head = Number(BigInt(await raw("eth_blockNumber")));
const officials = { scannedTo: head, tokens: [] };
const cursors = {};
for (const s of dep.stocks) {
  officials.tokens.push({ address: s.address, uid: null, name: `${s.symbol} local test token`, symbol: s.symbol, block: s.block, official: true });
  const logs = await raw("eth_getLogs", [{ address: s.address, topics: [T], fromBlock: "0x0", toBlock: `0x${head.toString(16)}` }]);
  const rows = logs.map((l) => `${Number(BigInt(l.blockNumber))},${Number(BigInt(l.logIndex))},0x${l.topics[1].slice(26)},0x${l.topics[2].slice(26)},${BigInt(l.data)}`);
  writeFileSync(join(cache, "transfers", `${s.address}.csv`), rows.join("\n") + "\n");
  cursors[s.address] = head;
}
writeFileSync(join(cache, "officials.json"), JSON.stringify(officials));
writeFileSync(join(cache, "cursors.json"), JSON.stringify(cursors));

const env = { ...process.env, HOLLDORA_RPC_URL: url, INDEX_CACHE_DIR: cache, PACE_MS: "0" };
const out = (cmd, args, extra = {}) => execFileSync("node", [here(cmd), ...args], { encoding: "utf8", env: { ...env, ...extra } });
process.stderr.write(out("../keeper/build.mjs", ["--days", "3", "--out", data]));

// the deliberate disagreement (local test only)
const index = JSON.parse(readFileSync(join(data, "index.json"), "utf8"));
const first = index.days[0];
const file = JSON.parse(gunzipSync(readFileSync(join(data, `day-${first.day}.json.gz`))).toString("utf8"));
const lsa = file.tokens.findIndex((t) => t.symbol === "LSA");
const victim = dep.accounts[2].toLowerCase();
const at = file.leaves.findIndex(([ti, h]) => ti === lsa && h === victim);
const realValue = file.leaves[at][2];
file.leaves[at][2] = (BigInt(realValue) - 10n ** 18n).toString();
const leaves = file.leaves.map(([ti, h, v]) => ({ token: ti === -1 ? ZERO : ti === -2 ? MAX : file.tokens[ti].token, holder: h, value: BigInt(v) }));
file.root = rootOf(buildTree(leaves));
file.fileSha256 = "0x" + createHash("sha256").update(leaves.map((l) => `${l.token},${l.holder},${l.value}`).join("\n") + "\n").digest("hex");
writeFileSync(join(data, `day-${first.day}.json.gz`), gzipSync(JSON.stringify(file)));
Object.assign(first, { root: file.root, fileSha256: file.fileSha256 });
writeFileSync(join(data, "index.json"), JSON.stringify(index));

// keys: anvil's public dev keys 0 (publisher) and 1 (lister)
writeFileSync(join(keys, "publisher.key"), "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80\n");
writeFileSync(join(keys, "lister.key"), "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d\n");
chmodSync(join(keys, "publisher.key"), 0o600);
chmodSync(join(keys, "lister.key"), 0o600);
const keyEnv = { HOLLDORA_PUBLISHER_KEY_PATH: join(keys, "publisher.key"), HOLLDORA_LISTER_KEY_PATH: join(keys, "lister.key") };
process.stderr.write(out("../keeper/list-stocks.mjs", ["--ledger", dep.ledger, "--send"], keyEnv));
process.stderr.write(out("../keeper/publish.mjs", ["--ledger", dep.ledger, "--data", data, "--send"], keyEnv));
console.log(JSON.stringify({ ...dep, data, cache, tampered: { day: first.day, token: file.tokens[lsa].token, holder: victim, census: file.leaves[at][2], chain: realValue }, days: index.days.map((d) => d.day) }));
