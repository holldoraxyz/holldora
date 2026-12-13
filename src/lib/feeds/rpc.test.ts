import { test } from "node:test";
import assert from "node:assert/strict";
import { REFUSED, REVERTED, RpcError, rpc } from "./rpc";

const SECRET_URL = "https://x.alchemy.com/v2/SECRETKEY123456789012345";

function answer(body: unknown) {
  globalThis.fetch = (async () => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
}
const leaks = (e: RpcError) => /alchemy|SECRET/.test(JSON.stringify({ m: e.message, d: e.data }));

test("a revert (code 3) is passed on as the fixed text with its hex data, never the upstream words", async () => {
  answer({ jsonrpc: "2.0", id: 1, error: { code: 3, message: `execution reverted: ${SECRET_URL}`, data: "0x08c379a0" } });
  await assert.rejects(rpc("eth_call", []), (e: unknown) => {
    assert.ok(e instanceof RpcError && e.revert);
    assert.equal(e.message, REVERTED);
    assert.equal(e.data, "0x08c379a0");
    assert.ok(!leaks(e));
    return true;
  });
});

test("any other upstream error becomes the fixed refusal, final for sends and estimates", async () => {
  answer({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: `failed to forward to ${SECRET_URL}`, data: "0x1234" } });
  for (const method of ["eth_call", "eth_estimateGas", "eth_sendRawTransaction"]) {
    await assert.rejects(rpc(method, []), (e: unknown) => {
      assert.ok(e instanceof RpcError);
      assert.equal(e.message, REFUSED);
      assert.equal(e.data, null);
      assert.ok(!leaks(e));
      if (method !== "eth_call") assert.ok(e.revert, "final: no fallback");
      return true;
    });
  }
});

test("revert data that is not whole-byte hex (or too long) is dropped", async () => {
  for (const data of [`0xzz ${SECRET_URL}`, "0x123", "0x" + "ab".repeat(2049), 42]) {
    answer({ jsonrpc: "2.0", id: 1, error: { code: 3, message: "execution reverted", data } });
    await assert.rejects(rpc("eth_call", []), (e: unknown) => {
      assert.ok(e instanceof RpcError);
      assert.equal(e.data, null);
      return true;
    });
  }
});
