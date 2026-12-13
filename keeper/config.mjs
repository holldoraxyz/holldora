// Fixed Robinhood Chain (4663) facts the keeper relies on. Every value was read from the chain by this project's own scripts
// (referensi/REVIEW.txt cites the reads). Mirrored for the site in src/config/chainfacts.ts.
import { fileURLToPath } from "node:url";

/** Robinhood's stock-token factory: deploy(uid, name, symbol) is role-gated; tokenAddress(uid) names the token it deployed. */
export const STOCK_FACTORY = "0x4783c67b63de2b358ac5951a7d41f47a38f3c046";
/** Factory event emitted by deploy(): topic1 = uid, data = (address token, string name, string symbol). */
export const FACTORY_DEPLOYED_TOPIC = "0xd9b0c6a1c0de228715ad0fa09f3259686ee84f8cc675e03ef7e47a9cdafa76d6";
/** Runtime code hash of every official stock token (283-byte beacon proxy). */
export const STOCK_PROXY_CODEHASH = "0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630";
export const STOCK_BEACON = "0xe10b6f6b275de231345c20d14ab812db62151b00";
/** ERC-20 Transfer(address indexed from, address indexed to, uint256 value). */
export const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

/** Holders that are infrastructure, labelled by address (each read on chain, see REVIEW.txt). */
export const KNOWN = {
  "0x8366a39cc670b4001a1121b8f6a443a643e40951": { kind: "pool", label: "Uniswap v4 PoolManager" },
  "0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010": { kind: "lending", label: "Morpho Blue" },
};
/** Uniswap factories: a contract whose factory() answers one of these is a pool. */
export const POOL_FACTORIES = {
  "0x8bceaa40b9acdfaedf85adf4ff01f5ad6517937f": "Uniswap v2 pair",
  "0x1f7d7550b1b028f7571e69a784071f0205fd2efa": "Uniswap v3 pool",
};

export const CACHE_DIR = process.env.INDEX_CACHE_DIR
  ? process.env.INDEX_CACHE_DIR.replace(/\/?$/, "/")
  : fileURLToPath(new URL("./cache/", import.meta.url));
