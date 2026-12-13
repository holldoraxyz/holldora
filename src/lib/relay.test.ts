import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_CALL_DATA, MAX_FOREIGN_GAS, checkBatch, checkLogQuery, isPlainRead, readTargets, runRelay } from "./relay";
import { TRANSFER_TOPIC } from "@/config/chainfacts";

const STOCK = "0x322f0929c4625ed5bad873c95208d54e1c003b2d";
const HOLDER = "0x" + "0".repeat(24) + "1111111111111111111111111111111111111111";
const STOCKS = new Set([STOCK]);

test("holder-check log queries: one stock token, Transfer topic, one holder, bounded range", () => {
  const q = (topics: unknown[], from = "0x1", to = "0x989680") => checkLogQuery({ address: STOCK, topics, fromBlock: from, toBlock: to }, STOCKS);
  assert.equal(q([TRANSFER_TOPIC, HOLDER, null]), null);
  assert.equal(q([TRANSFER_TOPIC, null, HOLDER]), null);
  assert.ok(q([TRANSFER_TOPIC, null, null]));
  assert.ok(q([TRANSFER_TOPIC, HOLDER, HOLDER]));
  assert.ok(q(["0x" + "1".repeat(64), HOLDER, null]));
  assert.ok(q([TRANSFER_TOPIC, HOLDER, null], "0x1", "0x989681"));
  assert.ok(q([TRANSFER_TOPIC, HOLDER, null], "latest", "latest"));
  assert.ok(checkLogQuery({ address: "0x000000000000000000000000000000000000dead", topics: [TRANSFER_TOPIC, HOLDER, null], fromBlock: "0x1", toBlock: "0x2" }, STOCKS));
  assert.ok(checkLogQuery({ address: STOCK, topics: [TRANSFER_TOPIC, HOLDER, null], fromBlock: "0x1", toBlock: "0x2", blockHash: "0x1" }, STOCKS));
});
// The relay knows HolldoraLedger (once deployed) and the ETH / USD feed; tests pass their own known target too (a ledger stand-in).
const LEDGER = { address: "0x5fbdb2315678afecb367f032d93f642f64180aa3" };
const USDG = LEDGER;
const KNOWN = new Set([...readTargets(), LEDGER.address]);

const call = (to: string, data = "0x", extra: Record<string, unknown> = {}) => ({ method: "eth_call", params: [{ to, data, ...extra }, "latest"] });
const STRANGER = "0x000000000000000000000000000000000000dead";

test("reads of known contracts are priced", () => {
  const out = checkBatch([call(USDG.address, "0x18160ddd")], KNOWN);
  assert.ok("units" in out && out.units === 2);
});

test("log queries, unknown calls and signed transactions are refused", () => {
  assert.ok("error" in checkBatch([call(STRANGER)]));
  assert.ok("error" in checkBatch([call(STRANGER, "0xa9059cbb" + "0".repeat(128))]));
  assert.ok("error" in checkBatch([{ method: "eth_sendRawTransaction", params: ["0x02f8"] }]));
  assert.ok("error" in checkBatch([{ method: "eth_getLogs", params: [{ address: USDG.address, fromBlock: "0x1", toBlock: "0x2" }] }]));
  assert.ok("error" in checkBatch([{ method: "eth_getLogs", params: [{ address: STRANGER, topics: [TRANSFER_TOPIC, HOLDER, null], fromBlock: "0x1", toBlock: "0x2" }] }]));
});

test("a plain read of any address is allowed, with a low gas cap", () => {
  const tx = { to: STRANGER, data: "0x06fdde03" } as Record<string, unknown>;
  assert.ok("units" in checkBatch([{ method: "eth_call", params: [tx, "latest"] }]));
  assert.equal(Number(BigInt(tx.gas as string)), MAX_FOREIGN_GAS);
  assert.ok("error" in checkBatch([call(STRANGER, "0x06fdde03", { gas: "0xffffff" })]));
  assert.equal(isPlainRead("0x70a08231" + "0".repeat(64)), true);
  assert.equal(isPlainRead("0x70a08231" + "0".repeat(66)), false);
});

test("no state overrides, odd fields, value or input tricks", () => {
  assert.ok("error" in checkBatch([{ method: "eth_call", params: [{ to: USDG.address, data: "0x" }, "latest", {}] }], KNOWN));
  assert.ok("error" in checkBatch([call(USDG.address, "0x", { TO: STRANGER })], KNOWN));
  assert.ok("error" in checkBatch([call(USDG.address, "0x", { value: "0x1" })], KNOWN));
  assert.ok("error" in checkBatch([call(USDG.address, "0x00", { input: "0x01" })], KNOWN));
  assert.ok("error" in checkBatch([call(USDG.address, `0x${"0".repeat(MAX_CALL_DATA)}`)], KNOWN));
  assert.ok("error" in checkBatch([{ method: "eth_call", params: [{ to: STRANGER, input: "0xa9059cbb" }, "latest"] }]));
});

test("estimates: our contract or a plain ETH transfer only; value only on estimates", () => {
  assert.ok("units" in checkBatch([{ method: "eth_estimateGas", params: [{ to: LEDGER.address, data: "0x12345678" }] }], KNOWN));
  assert.ok("units" in checkBatch([{ method: "eth_estimateGas", params: [{ to: STRANGER, value: "0x5" }] }]));
  assert.ok("error" in checkBatch([{ method: "eth_estimateGas", params: [{ to: STRANGER, data: "0x095ea7b3" + "0".repeat(128) }] }]));
  assert.ok("error" in checkBatch([{ method: "eth_estimateGas", params: [{ to: STRANGER, data: "0xa9059cbb" + "0".repeat(128) }] }]));
  assert.ok("error" in checkBatch([{ method: "eth_estimateGas", params: [{ to: STRANGER, data: "0xdeadbeef" }] }]));
  assert.ok("error" in checkBatch([{ method: "eth_estimateGas", params: [{ to: STRANGER, value: "5" }] }]));
});

test("lookups the weighting and evidence check need are relayed", () => {
  const h = `0x${"ab".repeat(32)}`;
  assert.ok("units" in checkBatch([{ method: "eth_getTransactionByHash", params: [h] }, { method: "eth_getTransactionReceipt", params: [h] }, { method: "eth_getTransactionCount", params: [STRANGER, "latest"] }, { method: "eth_getCode", params: [STRANGER, "latest"] }]));
});

test("batch size and block reads", () => {
  assert.ok("error" in checkBatch([]));
  assert.ok("error" in checkBatch(Array.from({ length: 21 }, () => call(USDG.address, "0x18160ddd")), KNOWN));
  assert.ok("error" in checkBatch([{ method: "eth_getBlockByNumber", params: ["latest", true] }]));
  assert.ok("units" in checkBatch([{ method: "eth_getBlockByNumber", params: ["latest", false] }]));
});

test("a refused budget never reaches the RPC", async () => {
  let reached = false;
  const out = await runRelay(call(USDG.address, "0x18160ddd"), {
    charge: async () => "slow down",
    one: async () => {
      reached = true;
      return { result: "0x" };
    },
    many: async () => [],
  });
  assert.equal(out.status, 429);
  assert.equal(reached, false);
});

test("a refused target costs budget and never reaches the RPC", async () => {
  let charged = 0;
  let reached = false;
  const out = await runRelay(call(STRANGER, "0xdeadbeef"), {
    charge: async (u) => {
      charged += u;
      return null;
    },
    one: async () => {
      reached = true;
      return { result: "0x" };
    },
    many: async () => [],
  });
  assert.equal(out.status, 400);
  assert.ok(charged > 0);
  assert.equal(reached, false);
});

test("a plain read of a foreign address passes the whole relay with the low gas cap (pricing pass does not leak its gas)", async () => {
  let gas = "";
  const out = await runRelay(call(STRANGER, "0x18160ddd"), { charge: async () => null, one: async (_m, p) => ((gas = (p[0] as { gas: string }).gas), { result: "0x" }), many: async () => [] });
  assert.equal(out.status, 200);
  assert.equal(Number(BigInt(gas)), MAX_FOREIGN_GAS);
});

test("a dead upstream is a 502", async () => {
  const out = await runRelay(call(USDG.address, "0x18160ddd"), { charge: async () => null, one: async () => ({ down: true }), many: async () => [] });
  assert.equal(out.status, 502);
});

test("the ETH / USD feed is readable through the relay with any call data", () => {
  const feed = "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9";
  assert.ok(readTargets().has(feed));
  // latestRoundData(): not in the plain-read list, allowed only because the feed is a known target
  assert.ok("units" in checkBatch([call(feed, "0xfeaf968c")]));
  assert.ok("error" in checkBatch([call(STRANGER, "0xfeaf968c")]));
});

test("Multicall3 is not a known target: an aggregate3 call is refused, only plain reads pass with the foreign cap", () => {
  const MC3 = "0xca11bde05977b3631167028862be2a173976ca11";
  assert.ok(!readTargets().has(MC3));
  // aggregate3((address,bool,bytes)[]) selector 0x82ad56cb with any payload
  assert.ok("error" in checkBatch([call(MC3, "0x82ad56cb" + "0".repeat(256))]));
  assert.ok("error" in checkBatch([{ method: "eth_estimateGas", params: [{ to: MC3, data: "0x82ad56cb" + "0".repeat(256) }, "latest"] }]));
});
