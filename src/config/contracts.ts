import { isAddress } from "@/config/brand";

/*
 * HolldoraLedger on Robinhood Chain. Address, deploy block and deploy transaction live here (one place); every page,
 * /api/proof and llms.txt read them. Deployed 18 Dec 2026.
 *
 * Constructor (fixed before deploy, see the README "Contracts" section): publisher = the team's publisher wallet, factory =
 * Robinhood's stock-token factory, proxyCodehash = the official stock proxy runtime hash. No owner, no admin, no fee, no
 * pause, no upgrade, holds no funds.
 */
export const DEPLOYED = {
  ledger: "0xaa38827dc06af73306bb008fd23ae26ea6c2f42b" as string,
  deployBlock: 141065108,
  deployTx: "0x0d4640c06f9622b841db12482c26238953bdca51002b5e224b1cbed9f50396a2" as string,
  /** The publisher wallet passed to the constructor (read back from the chain by verify-deployment). */
  publisher: "0xbd58e59e3935150c54c07994cdbb06fe8a729afc" as string,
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
    ? "The HolldoraLedger contract is deployed on Robinhood Chain: each published day is committed there as one Merkle root, and every day page shows whether its root is published."
    : "The HolldoraLedger contract is written and tested but not deployed yet, so no day root is on chain yet; day files are built and checked locally.";
}

/** Team transactions shown on /evidence once they exist: hash + what it proves. Gas is read from each receipt, never typed. */
export const EVIDENCE_TXS: { hash: string; what: string }[] = [
  { hash: "0x0d4640c06f9622b841db12482c26238953bdca51002b5e224b1cbed9f50396a2", what: "Deployed HolldoraLedger with the publisher, factory and proxy code hash listed above." },
];

/** The team's wallets (publisher and any wallet that lists stocks). Marked "team" wherever they appear. */
export const TEAM_WALLETS: { address: string; note: string }[] = [
  { address: "0xbd58e59e3935150c54c07994cdbb06fe8a729afc", note: "publisher, fixed in the contract" },
];
export const TEAM_SET: ReadonlySet<string> = new Set(TEAM_WALLETS.map((w) => w.address.toLowerCase()));
