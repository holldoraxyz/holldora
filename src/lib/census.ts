/* Shapes of the census files written by keeper/build.mjs (data/census/index.json and day-<day>.json.gz). */
import type { Kind } from "@/config/chainfacts";

export type TopHolder = { holder: string; value: string; kind: Kind; label: string | null };
export type TokenDay = {
  token: string;
  symbol: string;
  name: string;
  startIndex: number;
  negativeSteps: number;
  holders: number;
  total: string;
  top10Bps: number;
  bps: Record<Kind, number>;
  counts: Record<Kind, number>;
  top: TopHolder[];
};
export type DayFile = {
  day: number;
  date: string;
  snapshotBlock: number;
  snapshotTime: number;
  root: string;
  leafCount: number;
  tokenCount: number;
  holderTotal: number;
  fileSha256: string;
  tokens: TokenDay[];
  /** [token index in tokens (-1 head, -2 tail), holder, value] */
  leaves: [number, string, string][];
};
export type DaySummary = Pick<DayFile, "day" | "date" | "snapshotBlock" | "root" | "leafCount" | "tokenCount" | "holderTotal" | "fileSha256">;
export type SeriesPoint = { day: number; holders: number; top10Bps: number; poolBps: number; lendingBps: number };
export type CensusIndex = {
  builtAt: string;
  scannedTo: number;
  coveredBlock: number;
  officialTokens: number;
  tokensIncluded: number;
  days: DaySummary[];
  series: Record<string, SeriesPoint[]>;
  tokens: { token: string; symbol: string; name: string; createdBlock: number; included: boolean }[];
};

/** A board row: one token in the latest day plus its change against earlier days. */
export type BoardRow = {
  token: string;
  symbol: string;
  name: string;
  holders: number;
  change1d: number | null;
  change7d: number | null;
  top10Bps: number;
  poolBps: number;
  lendingBps: number;
  contractBps: number;
};

export const pct = (bps: number, digits = 1) => `${(bps / 100).toFixed(digits)}%`;
export const shortName = (name: string) => name.replace(/\s*•\s*Robinhood Token$/u, "").trim();

/** Token amount (18 decimals) for display, few significant digits. */
export function amount(raw: string | bigint, decimals = 18): string {
  const v = typeof raw === "bigint" ? raw : BigInt(raw);
  const whole = v / 10n ** BigInt(decimals);
  const frac = Number(v % 10n ** BigInt(decimals)) / 10 ** decimals;
  const n = Number(whole) + frac;
  if (n === 0) return "0";
  if (n < 0.0001) return "<0.0001";
  if (n < 1) return n.toFixed(4);
  if (n < 1000) return n.toFixed(2);
  return Math.round(n).toLocaleString("en-US");
}

export const dateOf = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);

/** Bubbles for the map: the largest holders of one token, area by share of the counted supply. */
export function bubblesOf(t: TokenDay, n = 100) {
  const total = BigInt(t.total);
  return t.top.slice(0, n).map((h, i) => ({
    id: h.holder,
    share: total > 0n ? Number((BigInt(h.value) * 1_000_000n) / total) / 1_000_000 : 0,
    kind: h.kind,
    label: h.label,
    rank: i + 1,
    amount: amount(h.value),
  }));
}
