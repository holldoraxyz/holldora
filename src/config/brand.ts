// Single place to change project identity. Everything on the site reads from here.
// To publish the real token contract address, replace the value of CA below. The header pill, the footer, the token page
// and every explorer link derive from it. Anything that is not a 0x + 40 hex address is treated as "not launched yet".

/** Contract address of $HOLLDORA on Robinhood Chain. "TBA" until the token exists: anything that is not 0x + 40 hex reads as not launched. */
const CA: string = "TBA";

/**
 * True once the domain serves this site. While false, pages carry noindex and a production *.vercel.app host is served as is
 * instead of redirecting to a domain that does not serve the site.
 * 14 Dec 2026: holldora.xyz answers NXDOMAIN (not registered yet), so false. The lead flips it once the host serves the site.
 */
export const DOMAIN_LIVE = true;

export const isAddress = (v: string): v is `0x${string}` => /^0x[0-9a-fA-F]{40}$/.test(v);

const NAME = "HOLLDORA";
/** Short name for the nav and tight spaces. */
const SHORT = "HOLLDORA";
const SLUG = "holldora";
/** Shown upper case everywhere. The only place the ticker is written. */
const TICKER = "HOLLDORA";
const DOMAIN = "holldora.xyz";
/** X account of the project. Empty (the order gave only https://x.com/ on 14 Dec 2026) hides X links, twitter:site and sameAs. */
const X_HANDLE: string = "holldora_xyz";

export const BRAND = {
  name: NAME,
  short: SHORT,
  slug: SLUG,
  ticker: TICKER,
  symbol: `$${TICKER}`,
  domain: DOMAIN,
  url: `https://${DOMAIN}`,
  /** Token name as the owner wrote it ("holldora"), shown with the brand spelling. */
  tokenName: "HOLLDORA",
  slogan:
    "How many wallets actually hold each stock token on Robinhood Chain, and how concentrated are they?",
  tagline: "HOLLDORA counts them from Transfer events, for the tokens whose full history has been read.",
  category: "Holder census of stock tokens",
  chainName: "Robinhood Chain",
  description: `${NAME} is a holder census of official stock tokens on Robinhood Chain. For each token whose full history has been read, it rebuilds every balance from Transfer events, counts holders (addresses with a balance), shows how much the 10 largest hold and how much sits in pools, lending contracts or other contracts, and how that changes day to day. Each counted day hashes to one Merkle root; once it is published in the HolldoraLedger contract, anyone can prove a fault or record a challenge there. Data, not advice; one person can control many addresses.`,
  x: X_HANDLE ? `https://x.com/${X_HANDLE}` : "",
  hasX: X_HANDLE.length > 0,
  xHandle: X_HANDLE ? `@${X_HANDLE}` : "",
  /** Public source repository (footer link, sameAs, llms.txt source line). An empty value hides all of them. */
  github: "https://github.com/holldoraxyz/holldora" as string,
  /** Fallback address for private security reports. */
  securityEmail: `security@${DOMAIN}`,
  ca: CA,
} as const;

/** True once BRAND.github points at an actual repository (owner/name), not empty or the bare host. */
export const hasGithub = /^https:\/\/github\.com\/[^/]+\/[^/]+/.test(BRAND.github);

// Public endpoints are the default. An operator can point the site at a private RPC with ROBINHOOD_RPC_URL
// (server) / NEXT_PUBLIC_ROBINHOOD_RPC_URL (browser). Both are optional.
const PUBLIC_RPC = "https://rpc.mainnet.chain.robinhood.com";

export const CHAIN = {
  id: 4663,
  hex: "0x1237",
  name: "Robinhood Chain",
  nativeSymbol: "ETH",
  decimals: 18,
  publicRpc: PUBLIC_RPC,
  rpc: process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL || PUBLIC_RPC,
  /** Second public endpoint, used for reads only when the first one fails. */
  fallbackRpc: "https://robinhood-rpc.publicnode.com",
  /** Third read endpoint for server code (some networks intercept the official host). */
  spareRpc: "https://robinhood.drpc.org",
  explorer: "https://robinhoodchain.blockscout.com",
} as const;

/** wallet_addEthereumChain parameters, used when the wallet does not know the chain yet (error 4902). */
export function addChainParams() {
  return {
    chainId: CHAIN.hex,
    chainName: CHAIN.name,
    rpcUrls: [CHAIN.publicRpc],
    blockExplorerUrls: [CHAIN.explorer],
    nativeCurrency: { name: "Ether", symbol: CHAIN.nativeSymbol, decimals: CHAIN.decimals },
  };
}

/** RPC for server code: the private endpoint when set, else the public one. */
export function serverRpc() {
  return process.env.ROBINHOOD_RPC_URL || process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL || PUBLIC_RPC;
}

export const TOKEN = {
  get isLive() {
    return isAddress(BRAND.ca);
  },
  get explorerUrl() {
    return isAddress(BRAND.ca) ? explorerToken(BRAND.ca) : null;
  },
};

export function explorerAddress(address: string) {
  return `${CHAIN.explorer}/address/${address}`;
}
export function explorerToken(address: string) {
  return `${CHAIN.explorer}/token/${address}`;
}
export function explorerTx(hash: string) {
  return `${CHAIN.explorer}/tx/${hash}`;
}
export function shortAddress(address: string, head = 6, tail = 4) {
  if (address.length <= head + tail + 2) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

/**
 * Chart links: DEXTools only. Robinhood Chain is listed there under the chain slug "robinhood".
 */
export const DEXTOOLS_CHAIN = "robinhood";
export function chartUrl(address: string): string | null {
  return isAddress(address) ? `https://www.dextools.io/app/en/${DEXTOOLS_CHAIN}/pair-explorer/${address.toLowerCase()}` : null;
}

/**
 * Where $HOLLDORA launches: TBA in public copy (statements say "launchpad TBA"). Internal note: Pons on Robinhood Chain is the
 * likely launchpad, as for the owner's other launches. Before the CA is real, the buy button opens the launchpad home and says "At launch".
 * HOLLDORA never needs the token: the board, every day file and every proof are free to read (only gas to write).
 */
export const LAUNCHPAD = {
  name: "Pons",
  home: "https://ponsfamily.com/launchpad",
  tokenUrl: (address: string) => `https://ponsfamily.com/launchpad/${address.toLowerCase()}`,
} as const;

export function buyUrl(): string {
  return isAddress(BRAND.ca) ? LAUNCHPAD.tokenUrl(BRAND.ca) : LAUNCHPAD.home;
}
