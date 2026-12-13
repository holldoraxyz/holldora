// Local end-to-end run in a real Chrome with injected EIP-6963 wallets (MetaMask stand-in forwarding to anvil, Phantom
// stand-in that must show as unsupported). Usage:
//   node scripts/e2e-setup.mjs http://127.0.0.1:7261 <work> > <work>/e2e.json
//   build + start the site against that node (internal notes), then
//   node scripts/e2e-browser.mjs <work>/e2e.json [playwright module path]
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { encodeFunctionData } from "viem";

const E = JSON.parse(readFileSync(process.argv[2], "utf8"));
const { chromium } = createRequire(import.meta.url)(process.argv[3] ?? "playwright");
const BASE = process.env.E2E_BASE ?? "http://localhost:7260";
const ANVIL = process.env.E2E_RPC ?? "http://127.0.0.1:7261";
const results = [];
const ok = (name, cond, detail = "") => {
  results.push([cond ? "PASS" : "FAIL", name, detail]);
  console.log(cond ? "PASS" : "FAIL", name, detail);
};
const rpc = async (method, params = []) => (await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json())).result;
const WALLET = E.accounts[5];

const wallet = (acct) => `(() => {
  const ANVIL = ${JSON.stringify(ANVIL)}; const acct = ${JSON.stringify(acct)};
  const fwd = async (method, params) => { const r = await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json()); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, data: r.error.data }); return r.result; };
  let added = false;
  const mm = { isMetaMask: true, on() {}, removeListener() {}, async request({ method, params }) {
    window.__log = window.__log || []; window.__log.push(method);
    if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct];
    if (method === "eth_chainId") return added ? "0x1237" : "0x1";
    if (method === "wallet_switchEthereumChain") { if (!added) throw Object.assign(new Error("Unrecognized chain"), { code: 4902 }); return null; }
    if (method === "wallet_addEthereumChain") { added = true; window.__added = params; return null; }
    if (method === "wallet_revokePermissions") return null;
    if (method === "wallet_getCapabilities") throw Object.assign(new Error("not supported"), { code: 4200 });
    if (method === "eth_sendTransaction") { window.__sent = (window.__sent || 0) + 1; return fwd(method, [{ ...params[0], from: acct }]); }
    return fwd(method, params || []);
  } };
  const ph = { isPhantom: true, on() {}, removeListener() {}, async request() { throw new Error("no"); } };
  const announce = () => {
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "1", name: "MetaMask", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "io.metamask" }, provider: mm }) }));
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "2", name: "Phantom", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "app.phantom" }, provider: ph }) }));
  };
  window.addEventListener("eip6963:requestProvider", announce); announce();
})();`;

const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
async function actor(width = 1280) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, bypassCSP: true });
  await ctx.addInitScript(wallet(WALLET));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  return { ctx, page };
}
async function connect(page) {
  await page.locator("[data-testid=nav-connect]").first().click();
  await page.waitForSelector("[data-testid=wallet-dialog]");
  const phantomDisabled = await page.locator("[data-testid='wallet-app.phantom']").evaluate((el) => el.disabled || el.getAttribute("aria-disabled") === "true");
  await page.locator("[data-testid='wallet-io.metamask']").click();
  await page.waitForSelector("[data-testid=account-chip]", { timeout: 15000 });
  return phantomDisabled;
}
const fits = async (page) => page.evaluate(() => {
  const h = document.querySelector("header");
  return h.scrollWidth <= h.clientWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1;
});
const WIDTHS = [360, 390, 768, 1024, 1440];
const firstDay = E.days[0];

// 1. wallet dialog, add chain, chip, widths before and after, menu, disconnect
{
  const { ctx, page } = await actor();
  for (const p of ["/", "/board", `/day/${firstDay}`]) for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.goto(BASE + p);
    ok(`no overflow before connect ${p} @${w}`, await fits(page));
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(BASE + "/");
  ok("Phantom shown disabled", await connect(page));
  ok("chain added on connect (4902 path)", await page.evaluate(() => Boolean(window.__added) && window.__added[0].chainId === "0x1237"));
  ok("address chip shows", (await page.locator("[data-testid=account-chip]").textContent()).toLowerCase().includes(WALLET.slice(2, 5).toLowerCase()));
  for (const p of ["/", "/board", `/day/${firstDay}`]) for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.goto(BASE + p);
    await page.waitForSelector("[data-testid=account-chip]");
    ok(`no overflow after connect ${p} @${w}`, await fits(page));
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator("[data-testid=account-chip]").click();
  ok("menu shows ETH balance", (await page.locator("[data-testid=account-balance]").textContent()).includes("ETH"));
  await page.locator(".hd-menu-item", { hasText: "Disconnect" }).click();
  ok("disconnect brings back Connect", await page.locator("[data-testid=nav-connect]").first().isVisible());
  await ctx.close();
}

// 2. home: hero map, strip, tour, cases, FAQ, check five
{
  const { ctx, page } = await actor();
  await page.goto(BASE + "/");
  ok("hero map has bubbles", Number(await page.locator("[data-testid=hero-map]").getAttribute("data-count")) > 0);
  ok("strip lists the local tokens", (await page.locator("[data-testid=strip]").textContent()).includes("LSA"));
  await page.locator(".hd-steps button").nth(4).click();
  ok("tour jumps to the root step", (await page.locator("[data-testid=tour-frame]").textContent()).includes("0x"));
  await page.locator("[data-testid=case-next]").click();
  ok("case carousel moves", (await page.locator("[data-testid=cases]").textContent()).includes("2 /"));
  await page.locator(".hd-faq summary").first().click();
  ok("FAQ opens", await page.locator(".hd-faq details").first().evaluate((d) => d.open));
  let sawTampered = false;
  let allProofs = true;
  let consistent = true;
  for (let run = 0; run < 4; run++) {
    await page.locator("[data-testid=check-five-run]").first().click();
    await page.waitForSelector("[data-testid=check-five-result]", { timeout: 60000 });
    const rows = await page.locator("[data-testid=check-five-rows] tbody tr").evaluateAll((trs) => trs.map((tr) => tr.textContent));
    allProofs &&= rows.every((t) => t.includes("in the root"));
    consistent &&= rows.every((t) => t.includes("matches") || t.includes("differs"));
    const notes = await page.locator("[data-testid=check-five-notes]").textContent();
    consistent &&= notes.includes("the same root is on chain");
    if (rows.some((t) => t.includes("differs"))) sawTampered = true;
  }
  ok("check five: every proof checks in the browser", allProofs);
  ok("check five: every balance read from the chain, root on chain", consistent);
  ok("check five on the latest (honest) day never reports a difference", !sawTampered);
  // the address lookup
  await page.fill("#lookup-address", E.accounts[1]);
  await page.locator("[data-testid=lookup] button").click();
  await page.waitForSelector("[data-testid=lookup-result]");
  ok("address lookup proofs check", (await page.locator("[data-testid=lookup-result]").textContent()).includes("proof checks"));
  await ctx.close();
}

// 3. day page: on-chain root, a holder that agrees, the altered holder, a recorded claim
{
  const { ctx, page } = await actor();
  await page.goto(`${BASE}/day/${E.tampered.day}`);
  await page.waitForSelector("[data-testid=day-chain]");
  ok("day root is on chain (version 1)", (await page.locator("[data-testid=day-chain]").first().textContent()).includes("version 1"));
  // the check on the altered day: the altered leaf, when picked, must show as differing (and only that one)
  let seen = false;
  let others = true;
  for (let run = 0; run < 8 && !seen; run++) {
    await page.locator("[data-testid=check-five-run]").first().click();
    await page.waitForSelector("[data-testid=check-five-result]", { timeout: 60000 });
    const rows = await page.locator("[data-testid=check-five-rows] tbody tr").evaluateAll((trs) => trs.map((tr) => tr.textContent));
    for (const t of rows) {
      const isVictim = t.toLowerCase().includes(E.tampered.holder.slice(0, 8)) && t.includes("LSA");
      if (isVictim && t.includes("differs")) seen = true;
      if (!isVictim && !t.includes("matches")) others = false;
    }
  }
  ok("check five on the altered day: the altered leaf shows as differing", seen);
  ok("check five on the altered day: every other leaf matches", others);
  await page.selectOption("[data-testid=challenge] select", E.tampered.token);
  await page.fill("[data-testid=challenge] input", E.accounts[1]);
  await page.locator("[data-testid=challenge] button", { hasText: "Compare" }).click();
  await page.waitForSelector("[data-testid=challenge-verdict]");
  ok("honest holder: census and chain agree", (await page.locator("[data-testid=challenge-verdict]").getAttribute("data-kind")) === "agree");
  await page.fill("[data-testid=challenge] input", E.tampered.holder);
  await page.locator("[data-testid=challenge] button", { hasText: "Compare" }).click();
  await page.waitForSelector("[data-testid=challenge-verdict][data-kind=balance]");
  ok("altered holder: disagreement found", true);
  await page.locator("[data-testid=challenge] button", { hasText: "Connect a wallet" }).click();
  await page.waitForSelector("[data-testid=wallet-dialog]");
  await page.locator("[data-testid='wallet-io.metamask']").click();
  await page.waitForSelector("[data-testid=challenge-send]");
  await page.locator("[data-testid=challenge-send]").click();
  await page.waitForSelector("[data-testid=challenge-tx]", { timeout: 60000 });
  const hash = (await page.locator("[data-testid=challenge-tx] a").getAttribute("href")).split("/tx/")[1];
  const r = await rpc("eth_getTransactionReceipt", [hash]);
  ok("claim transaction succeeded on chain", r?.status === "0x1", `gas ${Number(BigInt(r?.gasUsed ?? "0x0"))}`);
  const count = await rpc("eth_call", [{ to: E.ledger, data: encodeFunctionData({ abi: [{ type: "function", name: "claimCount", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" }], functionName: "claimCount" }) }, "latest"]);
  ok("claimCount is 1", BigInt(count) === 1n);
  // the same claim again is refused before the wallet opens
  const sentBefore = await page.evaluate(() => window.__sent || 0);
  await page.locator("[data-testid=challenge] button", { hasText: "Compare" }).click();
  await page.waitForSelector("[data-testid=challenge-send]");
  await page.locator("[data-testid=challenge-send]").click();
  await page.waitForSelector("[data-testid=challenge] .hd-alert.bad", { timeout: 30000 });
  ok("repeating the same claim is refused in plain words", (await page.locator("[data-testid=challenge] .hd-alert.bad").textContent()).includes("already recorded"));
  ok("…and no second transaction was sent", (await page.evaluate(() => window.__sent || 0)) === sentBefore);
  await ctx.close();
}

// 4. stock page, board, relay rules, deploy tool
{
  const { ctx, page } = await actor();
  await page.goto(`${BASE}/stock/LSA`);
  ok("stock page map and holder table", Number(await page.locator("[data-testid=stock-map]").getAttribute("data-count")) > 0 && (await page.locator("[data-testid=holder-table] tbody tr").count()) > 0);
  await page.goto(`${BASE}/board`);
  ok("board lists the three tokens", (await page.locator("[data-testid=board-table] tbody tr").count()) === 3);
  const refused = await page.evaluate(async () => (await fetch("/api/rpc", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getLogs", params: [{ address: "0x000000000000000000000000000000000000dead", fromBlock: "0x0", toBlock: "0x1" }] }) })).status);
  ok("relay refuses a log query outside the holder check", refused === 400);
  // the deploy tool passes Robinhood's mainnet factory address; on anvil a stand-in factory's code is placed there first
  await rpc("anvil_setCode", ["0x4783c67b63de2b358ac5951a7d41f47a38f3c046", await rpc("eth_getCode", [E.factory, "latest"])]);
  await page.goto(`${BASE}/deploy`);
  await connect(page);
  await page.fill("input[placeholder^='0x']", WALLET);
  await page.locator("[data-testid=deploy-send]").click();
  await page.waitForSelector("[data-testid=deploy-done]", { timeout: 60000 });
  ok("local deploy tool deploys HolldoraLedger", (await page.locator("[data-testid=deploy-done]").textContent()).includes("Deployed at"));
  await ctx.close();
}

await browser.close();
ok("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
