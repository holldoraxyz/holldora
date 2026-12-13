// Signing for the keeper's two write scripts. The key is read from a FILE whose path is in an environment variable
// (HOLLDORA_PUBLISHER_KEY_PATH); the key itself is never passed in the environment, on the command line or in this repo.
// The file holds one 0x-prefixed 32-byte hex private key; keep it chmod 600 on the machine that runs the keeper.
import { readFileSync, statSync } from "node:fs";
import { createPublicClient, createWalletClient, custom } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { rpc } from "./rh.mjs";

export function loadAccount(envName = "HOLLDORA_PUBLISHER_KEY_PATH") {
  const path = process.env[envName];
  if (!path) return null;
  const st = statSync(path);
  if ((st.mode & 0o077) !== 0) throw new Error(`${envName}: the key file must not be readable by group or others (chmod 600)`);
  const key = readFileSync(path, "utf8").trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error(`${envName}: the file must hold one 0x-prefixed 32-byte hex key`);
  return privateKeyToAccount(key);
}

const transport = custom({ request: ({ method, params }) => rpc(method, params ?? []) });
export const chain = { id: 4663, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } } };
export const publicClient = createPublicClient({ chain, transport });
export const walletClient = (account) => createWalletClient({ chain, transport, account });
