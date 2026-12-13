// JSON-RPC client for Robinhood Chain (4663) used by the keeper scripts.
// Default endpoint: the official RPC. Its host name is resolved over DNS-over-HTTPS because some networks answer it with a
// hijacked address; TLS still checks the real host name. HOLLDORA_RPC_URL points the scripts at any other https/http RPC.
import https from "node:https";
import http from "node:http";

const OFFICIAL = "rpc.mainnet.chain.robinhood.com";
const custom = process.env.HOLLDORA_RPC_URL ? new URL(process.env.HOLLDORA_RPC_URL) : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ips = null;
async function resolve() {
  if (ips) return ips;
  const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${OFFICIAL}&type=A`, { headers: { accept: "application/dns-json" } });
  const j = await r.json();
  ips = (j.Answer ?? []).filter((a) => a.type === 1).map((a) => a.data);
  if (!ips.length) throw new Error("DoH returned no A record");
  return ips;
}

function post(body) {
  return new Promise(async (res, rej) => {
    try {
      let opts;
      let mod = https;
      if (custom) {
        mod = custom.protocol === "http:" ? http : https;
        opts = { host: custom.hostname, port: custom.port || undefined, path: custom.pathname + custom.search, method: "POST" };
      } else {
        const [ip] = await resolve();
        opts = { host: ip, servername: OFFICIAL, path: "/", method: "POST", headers: { host: OFFICIAL } };
      }
      opts.headers = { ...(opts.headers ?? {}), "content-type": "application/json", "content-length": Buffer.byteLength(body) };
      opts.timeout = 60_000;
      const req = mod.request(opts, (r) => {
        const chunks = [];
        r.on("data", (c) => chunks.push(c));
        r.on("end", () => res(Buffer.concat(chunks).toString("utf8")));
      });
      req.on("error", rej);
      req.on("timeout", () => req.destroy(new Error("timeout")));
      req.end(body);
    } catch (e) {
      rej(e);
    }
  });
}

let last = 0;
export const PACE_MS = Number(process.env.PACE_MS ?? 400);

/** One paced JSON-RPC call; waits out rate limits (RATE_WAIT_MS, default 5 s, up to 40 times) and retries network errors. Throws any other RPC error. */
export async function rpc(method, params = []) {
  for (let attempt = 0; ; attempt++) {
    const wait = last + PACE_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    let j;
    try {
      j = JSON.parse(await post(JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })));
    } catch (e) {
      if (attempt > 8) throw e;
      await sleep(3000 * (attempt + 1));
      continue;
    }
    if (process.env.RH_DEBUG) process.stderr.write(`  ${new Date().toISOString().slice(11, 19)} ${method} ${j.error ? "error" : "ok"}\n`);
    if (!j.error) return j.result;
    const msg = JSON.stringify(j.error);
    if (/429|rate limit/i.test(msg) && attempt < 40) {
      const ms = Number(process.env.RATE_WAIT_MS ?? 5_000);
      if (process.env.RH_DEBUG) process.stderr.write(`  rate limited, waiting ${ms / 1000} s\n`);
      await sleep(ms);
      continue;
    }
    const err = new Error(`${method}: ${msg}`);
    err.rpc = j.error;
    throw err;
  }
}

export const call = (to, data, block = "latest") => rpc("eth_call", [{ to, data }, block]);
export const hex = (n) => "0x" + n.toString(16);

const TOO_MANY = /exceeds limit|too many|too large|query returned more|spans/i;

/**
 * Logs for one filter in block order, window by window (at most 10,000,000 blocks, halved while the node says the answer is
 * too large). onLogs(logs, lo, hi) runs before the next window is read, so callers can save a cursor after every window.
 */
export async function eachLogs(filter, from, to, onLogs, { span = 10_000_000 } = {}) {
  const stack = [];
  for (let hi = to; hi >= from; hi -= span) stack.push([Math.max(from, hi - span + 1), hi]);
  while (stack.length) {
    const [lo, hi] = stack.pop();
    let logs;
    try {
      logs = await rpc("eth_getLogs", [{ ...filter, fromBlock: hex(lo), toBlock: hex(hi) }]);
    } catch (e) {
      if (TOO_MANY.test(e.message) && hi > lo) {
        const mid = lo + Math.floor((hi - lo) / 2);
        stack.push([mid + 1, hi], [lo, mid]);
        continue;
      }
      throw e;
    }
    await onLogs(logs, lo, hi);
  }
}

/**
 * One JSON-RPC batch (several requests in one POST), paced like rpc(). Returns the answers in request order; an entry is
 * { result } or { error }. A batch refused as a whole by the rate limit comes back as one 429 error per entry.
 */
export async function rpcBatch(calls) {
  const heavy = calls.some((c) => c.method === "eth_getLogs");
  for (let attempt = 0; ; attempt++) {
    const wait = heavy ? last + PACE_MS - Date.now() : 0;
    if (wait > 0) await sleep(wait);
    last = Date.now();
    let j;
    try {
      // a batch of one goes as a plain request (the node treats array bodies more strictly)
      if (calls.length === 1) {
        const one = JSON.parse(await post(JSON.stringify({ jsonrpc: "2.0", id: 0, method: calls[0].method, params: calls[0].params })));
        if (process.env.RH_DEBUG) process.stderr.write(`  ${new Date().toISOString().slice(11, 19)} ${calls[0].method} ${one.error ? JSON.stringify(one.error).slice(0, 80) : "ok"}\n`);
        j = one.error && /429|rate limit/i.test(JSON.stringify(one.error)) && one.id === undefined ? one : [one];
      } else j = JSON.parse(await post(JSON.stringify(calls.map((c, id) => ({ jsonrpc: "2.0", id, method: c.method, params: c.params })))));
    } catch (e) {
      if (attempt > 8) throw e;
      await sleep(3000 * (attempt + 1));
      continue;
    }
    if (!Array.isArray(j)) {
      const msg = JSON.stringify(j.error ?? j);
      // A refusal of the whole batch is handed back entry by entry, so the caller decides how long to wait.
      if (/429|rate limit/i.test(msg)) return calls.map(() => ({ error: { code: 429, message: "Too Many Requests" } }));
      throw new Error(`batch: ${msg.slice(0, 200)}`);
    }
    const out = calls.map(() => ({ error: { message: "missing answer" } }));
    for (const e of j) if (typeof e.id === "number" && e.id < calls.length) out[e.id] = e.error ? { error: e.error } : { result: e.result };
    return out;
  }
}
