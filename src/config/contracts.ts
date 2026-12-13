import { isAddress } from "@/config/brand";

/*
 * HolldoraLedger on Robinhood Chain. Address, deploy block and deploy transaction live here (one place); every page,
 * /api/proof and llms.txt read them. Empty until the owner deploys from the local /deploy page.
 *
 * Constructor (fixed before deploy, see the README "Contracts" section): publisher = the team's publisher wallet, factory =
 * Robinhood's stock-token factory, proxyCodehash = the official stock proxy runtime hash. No owner, no admin, no fee, no
 * pause, no upgrade, holds no funds.
 */
export const DEPLOYED = {
  ledger: "" as string,
  deployBlock: 0,
  deployTx: "" as string,
  /** The publisher wallet passed to the constructor (read back from the chain by verify-deployment). */
  publisher: "" as string,
};

const LOCAL_RPC = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL ?? "");
const localLedger = LOCAL_RPC ? (process.env.NEXT_PUBLIC_HOLLDORA_LOCAL_LEDGER ?? "") : "";

export const CONTRACTS = {
  ledger: (isAddress(localLedger) ? localLedger : DEPLOYED.ledger).toLowerCase() as `0x${string}` | "",
  deployBlock: isAddress(localLedger) ? Number(process.env.NEXT_PUBLIC_HOLLDORA_LOCAL_BLOCK ?? 0) : DEPLOYED.deployBlock,
};

export const ledgerLive = () => isAddress(CONTRACTS.ledger);

/** One sentence about the ledger state for meta descriptions and llms.txt; follows the deploy state. */
export function ledgerSentence(): string {
  return ledgerLive()
    ? "Each day's holder list is committed as a Merkle root in the HolldoraLedger contract on Robinhood Chain."
    : "The HolldoraLedger contract is written and tested but not deployed yet, so no day root is on chain yet; day files are built and checked locally.";
}

/** Team transactions shown on /evidence once they exist: hash + what it proves. Gas is read from each receipt, never typed. */
export const EVIDENCE_TXS: { hash: string; what: string }[] = [];

/** The team's wallets (publisher and any wallet that lists stocks). Marked "team" wherever they appear. */
export const TEAM_WALLETS: { address: string; note: string }[] = [];
export const TEAM_SET: ReadonlySet<string> = new Set(TEAM_WALLETS.map((w) => w.address.toLowerCase()));
