# HOLLDORA

HOLLDORA is a holder census of official stock tokens on Robinhood Chain. Explorers show a holder count for one
token at the current block, mixed with look-alike tokens and without saying who those holders are. For each official stock token whose full
Transfer history it has read, HOLLDORA rebuilds the balances, counts the addresses holding it at the last block of a UTC
day, splits the supply between wallets, pools, lending and other contracts, and hashes the day into one Merkle root. The
`HolldoraLedger` contract takes those roots; no day has been published on it yet.

How many wallets actually hold each stock token on Robinhood Chain, and how concentrated are they? HOLLDORA counts them from Transfer events, and the board says how many of the official tokens are covered.

## Read this before anything else

This repository is the working code behind https://holldora.xyz.

- **What runs today:** the census board, one page per stock token (bubble map of the largest holders, holder kinds, holders
  per day), the day ledger with a CSV per day, an address lookup, and a one-click check that picks five random holders and
  checks them in your browser against the day root and against the chain. All of it reads day files built by the open
  keeper scripts in `keeper/`.
- **Coverage is stated, not assumed:** a token whose full Transfer history has not been read yet is left out of a day
  instead of being counted partly; the board says how many of the official tokens are in.
- **The contract is deployed; no day is published on it yet.** `HolldoraLedger` stores one root per day with the snapshot block
  and the file hash, judges four structure faults on chain and records balance, missing-holder and missing-token claims.
  Until a day is published there, its root is checked against the day file only.
- **Planned, not built:** the keeper publishing every day on chain from a server; every official token in every day.
  **Concept:** paid holder exports and an API in $HOLLDORA.
- **What nothing here claims:** a holder is an address, not a person; a count, a low concentration or a matching check is
  not a safety guarantee; nothing here says anything about the value of a stock token or of $HOLLDORA. Data, not advice.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages and API routes (Next.js App Router): board, stock, day ledger, evidence, method, roadmap, token, and `/api/*`. |
| `src/components/` | Interface: header, footer, wallet dialog, bubble map (canvas), board table, check and challenge panels. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `contracts.ts` (deployed address), `chainfacts.ts`, `stocks.generated.ts`. |
| `src/lib/` | Merkle proofs, the holder check, the RPC relay rules, rate limits, the census loader; the logic the tests cover. |
| `contracts/` | `HolldoraLedger.sol`, two read-only helpers used by the keeper (`src/offchain/`), Foundry tests (`test/`). |
| `keeper/` | The census pipeline: `scan.mjs` (reads the chain), `build.mjs` (day files), `publish.mjs` and `list-stocks.mjs` (dry run by default), `verify-day.mjs`. |
| `scripts/` | `verify-deployment`, the contract artifact builder, the local end-to-end setup and browser run, brand art. |
| `data/census/` | Day files shipped with the site (`index.json`, `day-<day>.json.gz`) once built. |
| `public/` | Static images, wallet logos and icons. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test
```

The fork tests run against the real chain when `FORK_RPC` points at a Robinhood Chain RPC
(`node scripts/rpc-relay.mjs` gives a local one): `FORK_RPC=http://127.0.0.1:49411 forge test --match-contract HolldoraFork`.

### What was checked for this snapshot

Checked on 14 December 2026 on this snapshot:

- `npm run typecheck`: clean. `npm test`: 46 tests, 46 passed (including self-transfer, mint, burn and rebase cases).
- `forge test` (18 December 2026): 36 unit and hostile tests plus 4 invariants passed (512 fuzz runs per fuzz test, 64 invariant
  runs); the 3 fork tests are skipped without `FORK_RPC`. On 14 December, with `FORK_RPC` set (forked from the current Robinhood Chain head): 3 of 3 passed; the real TSLA and AAPL
  tokens list, a look-alike with TSLA's uid is refused, and listing with too little gas reverts instead of recording
  "not official" at every gas limit from 30,000 to 200,000.
- Local end-to-end run (anvil, chain id 4663, injected test wallets, real browser): 58 of 58 checks passed, including a
  day file with one altered balance found by the five-holder check and recorded once as a claim on chain.
- Block numbers: snapshots and listings use Robinhood Chain's own block number, read from the ArbSys precompile, because
  `block.number` there answers Ethereum's. On 18 December a deploy, a listing of TSLA and a publication with a current block
  were simulated on the chain's own node (`eth_simulateV1`, nothing sent): all three succeeded.
- Measured gas: deploying HolldoraLedger 2,166,246; `listStock` 160,245 for the first real token (simulated);
  `publishDay` about 135,000 to 148,000 and a balance claim 86,999 (local chain).
- Census data in `data/census/`: seven UTC days (6 to 12 December 2026) built from the chain for the 8 of 211 official
  stock tokens whose full Transfer history had been read (769 holder positions on 12 December). The other tokens are
  left out, not counted in part. Two runs of the five-holder check against the real chain: 10 of 10 balances matched.
- 18 Dec 2026 (UTC), from a clean copy of this repository after `npm ci`: `npm run typecheck` exit 0; `npm test` 46 pass / 0 fail; `npm run build` exit 0; `forge test --no-match-contract Fork` 40 passed; `verify-deployment` passed every check against the deployed contract on Robinhood Chain. Not run for this
  snapshot: a publication of a day there.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:7260. With no configuration the pages read the day files in `data/census/` and the chain through the
official RPC. Without `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (32 hex characters) the wallet dialog shows WalletConnect as not
configured; browser wallets still work. If no day file has been built, every data section says so instead of showing numbers.

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| HolldoraLedger | `0xaa38827dc06af73306bb008fd23ae26ea6c2f42b` | [Blockscout](https://robinhoodchain.blockscout.com/address/0xaa38827dc06af73306bb008fd23ae26ea6c2f42b) |

`HolldoraLedger` records, per UTC day, the Merkle root of the sorted list `(token, holder, balance)`, the snapshot block, the
counts and the sha256 of the day file. One publisher address, fixed at deploy, can publish a day once the day is over and
revise it for seven days; every version stays readable. Anyone can list an official stock (the contract checks the proxy
code hash and asks Robinhood's factory; a check that ran out of gas reverts instead of being recorded as "not official"),
prove a structure fault, or record a claim with Merkle proofs. It has no owner, no admin, no fee, no pause, no upgrade and
holds no funds.

## Verify a deployment

```
npm run verify-deployment -- --ledger 0x… --tx 0x…
```

The script checks that the creation transaction carries exactly this repository's compiled bytecode followed by the three
constructor arguments, that `factory()` and `proxyCodehash()` are Robinhood's stock factory and the official proxy code hash,
the fixed rules, and that the contract holds no ETH. It prints PASS or FAIL per check.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- **Robinhood Chain RPC:** factory events, Transfer logs, code and calls. The official RPC keeps old state for only about
  6,000 blocks, so the browser check starts from the current balance and walks back through the Transfer logs since the
  snapshot.
- **Official tokens:** deploy events of the stock factory `0x4783c67b63de2b358ac5951a7d41f47a38f3c046`, each token checked by
  runtime code hash and the factory's `tokenAddress(uid)` answer. Tickers are never used to recognise a token.
- **Holder kinds:** code size and a `factory()` call answered by a known Uniswap factory, plus two addresses labelled by hand
  (Uniswap v4 PoolManager, Morpho Blue). An account with delegated code counts as a contract.
- **No prices.** The census counts tokens.
- **Rate limits:** the RPC limits log queries; the keeper reads one request at a time, so a full history takes hours.
  Chain reads that fail in the browser show "not read" instead of a guess.

## Token

$HOLLDORA is the HOLLDORA token on Robinhood Chain. Contract address: `0xdB5EC4216233cE48AdcC3B108bb3353C83c17961` (also on https://holldora.xyz/token). Any other address is not ours. It has no
promised value. Token features (historical holder exports and an API paid in $HOLLDORA, the board staying free) are a
Concept and are not built.

## Deploy your own

1. Import the repository into a Next.js host (preset Next.js, root `./`), or build the `Dockerfile` (it serves on port 3000
   and has a health check on `/api/health`).
2. Optional environment variables:

| Variable | What it is for | Format |
|---|---|---|
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hex characters |
| `ROBINHOOD_RPC_URL` | RPC for the server relay | https URL |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | RPC the browser falls back to | https URL |
| `KV_REDIS_URL` or `REDIS_URL` | shared store for rate limits | `redis://` or `rediss://` URL |
| `TRUST_PROXY_HEADERS` | read the client IP from proxy headers | `1` |
| `HOLLDORA_DATA_DIR` | another folder of day files | absolute path |

3. Keeper (on a server, never in the site's environment): `HOLLDORA_PUBLISHER_KEY_PATH` is the PATH of a file (mode 600)
   holding the publisher key, never the key itself; `HOLLDORA_LEDGER` the contract address; `HOLLDORA_RPC_URL` an RPC;
   `INDEX_CACHE_DIR` the cache folder. Run `scan.mjs`, `build.mjs`, `list-stocks.mjs`, `publish.mjs` (add `--send` only
   after reading the dry run).
4. Contract: constructor `(publisher, 0x4783c67b63de2b358ac5951a7d41f47a38f3c046, 0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630)`;
   then the address, block, transaction and publisher into `src/config/contracts.ts` and `npm run verify-deployment`.
5. After deploying the site check `/` (200), `/api/health` (chain id 4663) and `/api/proof`.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test` in `contracts/` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. The contract, the keeper scripts, the API routes, the RPC relay and transaction building are in scope; wallets, RPC providers, explorers and launchpads are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). Montserrat and JetBrains Mono are self-hosted
under the SIL Open Font License (`src/fonts/`). Wallet logos in `public/wallets/` belong to their projects and are used only
to identify each wallet. The HOLLDORA name, logo and artwork belong to the project and are not licensed for reuse as a brand.
