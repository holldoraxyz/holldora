import Link from "next/link";
import { KINDS, type Kind } from "@/config/chainfacts";
import { pageMeta } from "@/lib/seo";
import { PageHead } from "@/components/site/PageHead";

export const metadata = pageMeta({
  path: "/method",
  title: "Method: how HOLLDORA counts stock token holders | HOLLDORA",
  description: "How the daily census of Robinhood Chain stock token holders is built: official tokens, Transfer replay, snapshot block, holder kinds, the Merkle tree, faults and claims, and the limits of counting addresses.",
});

export default function MethodPage() {
  return (
    <>
      <PageHead kicker="Method" title="How a day is counted">
        Five steps, all from public chain data. The keeper script that runs them is in the source, so anyone can produce the same root.
      </PageHead>
      <section className="hd-section">
        <div className="hd-wrap hd-prose max-w-[860px]">
          <h2 id="tokens">1. Which tokens</h2>
          <p>
            Robinhood&apos;s stock factory emits one event per token it deploys. A token counts as official only when three reads agree: its runtime code is the
            official beacon proxy (one fixed code hash), the factory&apos;s <code>tokenAddress(uid)</code> answers with the token&apos;s own address, and its supply
            is above zero. Tickers are never used to recognise a token: anyone can deploy a token called TSLA.
          </p>
          <h2 id="replay">2. Balances from Transfer events</h2>
          <p>
            For each official token the keeper reads every Transfer event from the token&apos;s first block and replays them in block and log order. A mint comes
            from the zero address and a burn goes to it; the zero address is never a holder. A transfer to oneself changes nothing. The same log read twice is
            counted once. The stock tokens show prices through a display multiplier for corporate actions; balances and Transfer events stay in raw units, so the
            replay is not affected by it.
          </p>
          <h2 id="snapshot">3. One snapshot block per UTC day</h2>
          <p>
            Day <em>d</em> is the UTC day number (seconds since 1970 divided by 86,400). Its snapshot block is the last block whose timestamp is before the next
            day starts. A holder is an address whose replayed balance is above zero at that block.
          </p>
          <h2 id="kinds">4. Holder kinds</h2>
          <ul>
            {(Object.keys(KINDS) as Kind[]).map((k) => (
              <li key={k}>
                <strong>{KINDS[k].label}</strong>: {KINDS[k].note}.
              </li>
            ))}
          </ul>
          <p>
            Kinds are read once per address (code size, and a <code>factory()</code> call answered by a known Uniswap factory) when the day is built. An account
            that delegated its code (EIP-7702) has code and is counted as another contract.
          </p>
          <h2 id="tree">5. The day root</h2>
          <p>
            Every holder of every token becomes one leaf <code>(token, holder, balance)</code>, sorted by token then holder. Each token&apos;s run is framed by
            a start leaf <code>(token, 0, holder count)</code> and an end leaf <code>(token, max, sum of balances)</code>, and the whole list by a head
            <code> (0, 0, 0)</code> and a tail <code>(max, max, 0)</code>. Leaves are hashed twice (<code>keccak256(keccak256(abi.encode(…)))</code>) and paired
            in a positional tree padded with zero words to a power of two. The publisher puts the root, the snapshot block, the counts and the sha256 of the
            day file in HolldoraLedger.
          </p>
          <h2 id="faults">Faults and claims</h2>
          <p>Four mistakes are judged by the contract alone, from Merkle proofs anyone can build from the day file. Each marks that version faulty:</p>
          <ul>
            <li>two adjacent leaves not in strictly increasing order;</li>
            <li>a holder leaf with balance zero;</li>
            <li>a start leaf whose holder count differs from the length of the run up to its end leaf;</li>
            <li>a first or last leaf that is not the head or the tail.</li>
          </ul>
          <p>
            A wrong balance, a missing holder or a missing token cannot be judged on chain (the contract cannot read old balances), so these are recorded as
            claims: the proofs must hold, the claim is stored once per distinct (leaf, observed value), and the publisher answers with a revision within seven
            days or leaves the claim standing for everyone to see. Claims and proofs are checked against the latest version only; an old proof against a
            replaced version is refused, never counted.
          </p>
          <p>
            Listing is open to anyone and cannot be blocked: a check that ran out of gas reverts the whole call instead of recording &quot;not official&quot;. Once
            a stock is listed, every later day must count at least as many tokens as were listed at its snapshot block. A listing made after the snapshot never
            blocks the publication of that day.
          </p>
          <h2 id="limits">Limits</h2>
          <ul>
            <li>Holders are addresses. One person can use many addresses; one pool, exchange or custodian address can stand for many people.</li>
            <li>The publisher is the team&apos;s wallet. The contract limits what it can do, but the numbers are only as right as the keeper&apos;s run; anyone can rerun it.</li>
            <li>The public RPC keeps old state for only about 6,000 blocks. Balance checks in the browser therefore start from the current balance and walk back through the Transfer logs.</li>
            <li>A token whose history is not read completely is left out of a day instead of being counted partly; the board says how many are in.</li>
            <li>Pool and lending shares count tokens held by those contracts, not who supplied them.</li>
            <li>Data, not advice. A good count, a low concentration or a matching check is not a safety guarantee.</li>
          </ul>
          <p>
            Rebuild it yourself: the keeper scripts are <code>keeper/scan.mjs</code> (reads the chain), <code>keeper/build.mjs</code> (day files) and{" "}
            <code>keeper/verify-day.mjs</code> (checks a downloaded file). <Link href="/evidence">Evidence</Link> lists every address involved.
          </p>
        </div>
      </section>
    </>
  );
}
