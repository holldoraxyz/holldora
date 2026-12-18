import Link from "next/link";
import { BRAND, hasGithub } from "@/config/brand";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { explorerAddress } from "@/config/brand";
import { Mark } from "@/components/site/Mark";
import { CaPill } from "@/components/site/CaPill";
import { GithubIcon, XIcon } from "@/components/site/Icons";

export function SiteFooter() {
  const cols: { title: string; links: { href: string; label: string; ext?: boolean }[] }[] = [
    {
      title: "Product",
      links: [
        { href: "/board", label: "Census board" },
        { href: "/stock/UBER", label: "Stock pages" },
        { href: "/day", label: "Day ledger" },
        { href: "/#check", label: "Check 5 holders" },
      ],
    },
    {
      title: "Data",
      links: [
        { href: "/method", label: "How we count" },
        { href: "/api/census", label: "Census JSON" },
        { href: "/llms.txt", label: "llms.txt" },
        { href: "/api/proof", label: "Project proof JSON" },
      ],
    },
    {
      title: "Contract",
      links: ledgerLive()
        ? [
            { href: explorerAddress(CONTRACTS.ledger), label: "HolldoraLedger", ext: true },
            { href: "/evidence", label: "Evidence" },
          ]
        : [{ href: "/evidence", label: "HolldoraLedger (not deployed yet)" }, { href: "/evidence", label: "Evidence" }],
    },
    {
      title: "Project",
      links: [
        { href: "/token", label: `${BRAND.symbol} token` },
        { href: "/roadmap", label: "Roadmap" },
        { href: "/method#limits", label: "Limits" },
      ],
    },
  ];
  return (
    <footer className="hd-footer">
      <div className="hd-wrap grid grid-cols-1 gap-10 lg:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div className="min-w-0">
          <Link href="/" className="hd-brand" aria-label="HOLLDORA home">
            <Mark size={30} />
            <span className="word text-[19px]">holldora</span>
          </Link>
          <p className="hd-label mt-3 max-w-[360px] leading-relaxed">Holder census of Robinhood Chain stock tokens</p>
          <div className="mt-4 flex items-center gap-2">
            {BRAND.hasX ? (
              <a className="hd-iconbtn" href={BRAND.x} target="_blank" rel="noreferrer" aria-label="X">
                <XIcon size={15} />
              </a>
            ) : null}
            {hasGithub ? (
              <a className="hd-iconbtn" href={BRAND.github} target="_blank" rel="noreferrer" aria-label="Source code">
                <GithubIcon size={15} />
              </a>
            ) : null}
          </div>
          <div className="mt-4 max-w-[360px]">
            <CaPill testid="footer-ca" stacked />
          </div>
          <p className="mt-4 text-[11.5px] leading-relaxed text-faint">
            Data, not advice. A holder is an address with a balance: one person can control many addresses, and one address
            (a pool, a custodian) can stand for many people. A good-looking count is not a safety guarantee.
          </p>
          <p className="mt-2 text-[11px] text-faint">© 2026 {BRAND.name}</p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <h2>{c.title}</h2>
            <ul>
              {c.links.map((l) => (
                <li key={l.label}>
                  {l.ext ? (
                    <a href={l.href} target="_blank" rel="noreferrer">
                      {l.label}
                    </a>
                  ) : (
                    <Link href={l.href}>{l.label}</Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </footer>
  );
}
