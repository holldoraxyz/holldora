import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { buildLayers, MAX_ADDR, proofOf, ZERO_ADDR, type Leaf } from "@/lib/merkle";
import type { BoardRow, CensusIndex, DayFile } from "@/lib/census";
import type { Hex } from "viem";

/*
 * Reads the census files written by keeper/build.mjs from data/census/ (shipped with the site). One copy per process on
 * globalThis; day files are parsed on first use and the tree for proofs is built once per day.
 */
// HOLLDORA_DATA_DIR: another folder of day files (local end-to-end builds); default data/census in the app.
const DIR = process.env.HOLLDORA_DATA_DIR || join(process.cwd(), "data", "census");
type Cache = { index?: CensusIndex | null; days: Map<number, DayFile>; layers: Map<number, Hex[][]> };
const g = globalThis as unknown as { __holldoraCensus?: Cache };
const cache: Cache = (g.__holldoraCensus ??= { days: new Map(), layers: new Map() });

export function getIndex(): CensusIndex | null {
  if (cache.index !== undefined) return cache.index;
  const file = join(DIR, "index.json");
  cache.index = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as CensusIndex) : null;
  return cache.index;
}

export function getDay(day: number): DayFile | null {
  if (cache.days.has(day)) return cache.days.get(day)!;
  const idx = getIndex();
  if (!idx?.days.some((d) => d.day === day)) return null;
  const file = join(DIR, `day-${day}.json.gz`);
  if (!existsSync(file)) return null;
  const parsed = JSON.parse(gunzipSync(readFileSync(file)).toString("utf8")) as DayFile;
  if (cache.days.size >= 4) cache.days.delete(cache.days.keys().next().value!);
  cache.days.set(day, parsed);
  return parsed;
}

export function latestDay(): DayFile | null {
  const idx = getIndex();
  const last = idx?.days.at(-1);
  return last ? getDay(last.day) : null;
}

export function leafAt(file: DayFile, index: number): Leaf {
  const [ti, holder, value] = file.leaves[index];
  const token = ti === -1 ? ZERO_ADDR : ti === -2 ? MAX_ADDR : file.tokens[ti].token;
  return { token, holder, value: BigInt(value) };
}

export function layersOf(file: DayFile): Hex[][] {
  if (!cache.layers.has(file.day)) {
    const leaves = file.leaves.map((_, i) => leafAt(file, i));
    if (cache.layers.size >= 2) cache.layers.delete(cache.layers.keys().next().value!);
    cache.layers.set(file.day, buildLayers(leaves));
  }
  return cache.layers.get(file.day)!;
}

export function proveLeaf(file: DayFile, index: number) {
  const leaf = leafAt(file, index);
  return { index, leaf: { token: leaf.token, holder: leaf.holder, value: leaf.value.toString() }, proof: proofOf(layersOf(file), index) };
}

/** Holder leaf indices only (sentinels excluded). */
export function isHolderIndex(file: DayFile, index: number) {
  const [ti, holder] = file.leaves[index] ?? [];
  return typeof ti === "number" && ti >= 0 && holder !== ZERO_ADDR && holder !== MAX_ADDR;
}

export function findToken(symbolOrAddress: string) {
  const idx = getIndex();
  if (!idx) return null;
  const q = symbolOrAddress.toLowerCase();
  return idx.tokens.find((t) => t.token === q) ?? idx.tokens.find((t) => t.symbol.toLowerCase() === q) ?? null;
}

export function board(): { day: DayFile | null; rows: BoardRow[] } {
  const idx = getIndex();
  const day = latestDay();
  if (!idx || !day) return { day: null, rows: [] };
  const rows = day.tokens.map((t) => {
    const s = idx.series[t.token] ?? [];
    const at = (d: number) => s.find((p) => p.day === d)?.holders;
    const ch = (back: number) => {
      const prev = at(day.day - back);
      return prev === undefined || prev === 0 ? null : (t.holders - prev) / prev;
    };
    return { token: t.token, symbol: t.symbol, name: t.name, holders: t.holders, change1d: ch(1), change7d: ch(7), top10Bps: t.top10Bps, poolBps: t.bps.pool, lendingBps: t.bps.lending, contractBps: t.bps.contract };
  });
  rows.sort((a, b) => b.holders - a.holders);
  return { day, rows };
}

/** Every position of one address in a day file (binary search inside each token run). */
export function positionsOf(file: DayFile, address: string) {
  const a = address.toLowerCase();
  const out: { token: string; symbol: string; index: number; value: string }[] = [];
  file.tokens.forEach((t, ti) => {
    let lo = t.startIndex + 1;
    let hi = t.startIndex + t.holders; // inclusive
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const h = file.leaves[mid][1];
      if (h === a) {
        out.push({ token: t.token, symbol: t.symbol, index: mid, value: file.leaves[mid][2] });
        break;
      }
      if (h < a) lo = mid + 1;
      else hi = mid - 1;
    }
    void ti;
  });
  return out;
}

/**
 * The two adjacent leaves around a (token, holder) pair that is not in the list: index of the left one. For a token that
 * has no run at all, pass holder = null: the left leaf is the last leaf of the previous token (or the head).
 */
export function bracketOf(file: DayFile, token: string, holder: string | null): number | null {
  const t = token.toLowerCase();
  const h = holder?.toLowerCase() ?? null;
  const key = (i: number) => {
    const l = leafAt(file, i);
    return [l.token.toLowerCase(), l.holder.toLowerCase()] as const;
  };
  const less = (a: readonly [string, string], b: readonly [string, string]) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  // largest i with key(i) < target
  const target = [t, h ?? "0x0000000000000000000000000000000000000000"] as const;
  let lo = 0;
  let hi = file.leaves.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (less(key(mid), target)) lo = mid;
    else hi = mid - 1;
  }
  if (lo + 1 >= file.leaves.length) return null;
  const [rt, rh] = key(lo + 1);
  if (h === null) {
    // the token must be absent: the right leaf belongs to a later token
    return rt > t ? lo : null;
  }
  // the holder must be absent inside the token's run
  if (rt === t && rh === h) return null;
  return lo;
}
