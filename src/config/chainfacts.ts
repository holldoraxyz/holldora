/*
 * Fixed Robinhood Chain (4663) facts the site uses. Every address and number was read from the chain by this project's own
 * scripts on 14 Dec 2026 (eth_getCode, factory events, eth_getBlockByNumber); see referensi/REVIEW.txt. Mirrored for the keeper
 * in keeper/config.mjs.
 */

/** Chainlink ETH / USD proxy on Robinhood Chain, 8 decimals. Used for the USD cost of gas on /evidence. */
export const ETH_USD_FEED = "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9" as const;
/** Robinhood's stock-token factory: tokenAddress(uid) names each official token it deployed. */
export const STOCK_FACTORY = "0x4783c67b63de2b358ac5951a7d41f47a38f3c046" as const;
/** Runtime code hash shared by every official stock token (283-byte beacon proxy). */
export const STOCK_PROXY_CODEHASH = "0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630" as const;
/** ERC-20 Transfer event topic. */
export const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" as const;

/** Largest block span the official RPC accepts for one getLogs with an address filter. */
export const LOG_SPAN = 10_000_000;
/** Most logs one getLogs may return on the official RPC. */
export const LOG_LIMIT = 10_000;
/** The official RPC keeps state for roughly the last 6,000 blocks (about 11 minutes, measured 14 Dec 2026). */
export const STATE_WINDOW_BLOCKS = 6_000;

/** Blockscout instance for Robinhood Chain (explorer links). */
export const BLOCKSCOUT = "https://robinhoodchain.blockscout.com" as const;

/** Holder kinds, in the order they are shown. */
export const KINDS = {
  wallet: { label: "Wallet", note: "address without code (a key holder: a person, a desk, a custodian)" },
  pool: { label: "Pool", note: "Uniswap v2 pair, v3 pool, or the v4 PoolManager that holds every v4 pool" },
  lending: { label: "Lending", note: "Morpho Blue (collateral and supply held by the lending contract)" },
  contract: { label: "Other contract", note: "any other contract: vaults, routers, smart wallets, multisigs" },
} as const;
export type Kind = keyof typeof KINDS;

/** Holder-kind colors. Kept out of client components: a server page importing a plain value from one gets undefined. */
export const KIND_COLOR: Record<Kind, string> = { wallet: "#ccff00", pool: "#5cf2a6", lending: "#1fb5a0", contract: "#93a64a" };
