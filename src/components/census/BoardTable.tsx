"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { pct, shortName, type BoardRow } from "@/lib/census";

type Key = "holders" | "change1d" | "change7d" | "top10Bps" | "poolBps" | "lendingBps" | "symbol";
const COLS: { key: Key; label: string; title?: string }[] = [
  { key: "symbol", label: "Stock" },
  { key: "holders", label: "Holders", title: "Addresses with a balance above zero at the snapshot block" },
  { key: "change1d", label: "1 day" },
  { key: "change7d", label: "7 days" },
  { key: "top10Bps", label: "Top 10", title: "Share of the counted supply held by the 10 largest addresses" },
  { key: "poolBps", label: "Pools" },
  { key: "lendingBps", label: "Lending" },
];

const change = (v: number | null) => (v === null ? <span className="text-faint">—</span> : <span className={v > 0 ? "text-mint" : v < 0 ? "text-coral" : "text-subtle"}>{`${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%`}</span>);

export function BoardTable({ rows }: { rows: BoardRow[] }) {
  const [sort, setSort] = useState<Key>("holders");
  const [dir, setDir] = useState<1 | -1>(-1);
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const f = q.trim().toLowerCase();
    const list = rows.filter((r) => !f || r.symbol.toLowerCase().includes(f) || r.name.toLowerCase().includes(f) || r.token.includes(f));
    return [...list].sort((a, b) => {
      const x = a[sort];
      const y = b[sort];
      if (typeof x === "string" || typeof y === "string") return String(x).localeCompare(String(y)) * -dir;
      return ((x ?? -Infinity) - (y ?? -Infinity)) * dir;
    });
  }, [rows, sort, dir, q]);
  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <input className="hd-input sm:max-w-[320px]" placeholder="Filter by ticker, name or address" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter stocks" />
        <span className="hd-label">
          {shown.length} of {rows.length} stock tokens
        </span>
      </div>
      <div className="overflow-x-auto rounded-[10px] border border-line2">
        <table className="hd-table min-w-[760px]" data-testid="board-table">
          <thead>
            <tr>
              <th className="w-10">#</th>
              {COLS.map((c) => (
                <th key={c.key} className={c.key === "symbol" ? "" : "text-right"} title={c.title}>
                  <button
                    type="button"
                    aria-pressed={sort === c.key}
                    onClick={() => {
                      if (sort === c.key) setDir((d) => (d === 1 ? -1 : 1));
                      else {
                        setSort(c.key);
                        setDir(c.key === "symbol" ? 1 : -1);
                      }
                    }}
                  >
                    {c.label}
                    {sort === c.key ? (dir === -1 ? " ↓" : " ↑") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={r.token}>
                <td className="text-faint">{i + 1}</td>
                <td>
                  <Link href={`/stock/${r.symbol}`} className="font-semibold hover:text-lime">
                    {r.symbol}
                  </Link>
                  <span className="ml-2 hidden text-[12px] text-subtle sm:inline">{shortName(r.name)}</span>
                </td>
                <td className="hd-num text-right">{r.holders.toLocaleString("en-US")}</td>
                <td className="hd-num text-right">{change(r.change1d)}</td>
                <td className="hd-num text-right">{change(r.change7d)}</td>
                <td className="hd-num text-right">{pct(r.top10Bps)}</td>
                <td className="hd-num text-right">{pct(r.poolBps)}</td>
                <td className="hd-num text-right">{pct(r.lendingBps)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
