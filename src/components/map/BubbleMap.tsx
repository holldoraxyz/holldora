"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Kind } from "@/config/chainfacts";

/*
 * Holder bubble map on a 2D canvas. Bubble area = share of the token held; colour = holder kind. Bubbles grow in by rank,
 * then drift slightly; hover (or tap) shows address, share and kind. Paused when off screen or in a hidden tab; one still
 * frame under prefers-reduced-motion. The packing is a deterministic relaxation (same input, same picture).
 */
export type Bubble = { id: string; share: number; kind: Kind; label?: string | null; rank: number; amount?: string };

export const KIND_COLOR: Record<Kind, string> = { wallet: "#ccff00", pool: "#5cf2a6", lending: "#1fb5a0", contract: "#93a64a" };

type Placed = Bubble & { x: number; y: number; r: number; seed: number };

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

export function layout(bubbles: Bubble[], w: number, h: number): Placed[] {
  if (!bubbles.length || w <= 0 || h <= 0) return [];
  const area = w * h * 0.5;
  const sum = bubbles.reduce((a, b) => a + Math.max(b.share, 0.00005), 0);
  const placed: Placed[] = bubbles.map((b, i) => {
    const s = hash(b.id);
    const r = Math.max(3, Math.sqrt((Math.max(b.share, 0.00005) / sum) * area / Math.PI));
    const ang = s * Math.PI * 2;
    const dist = Math.min(w, h) * 0.08 * Math.sqrt(i + 1);
    return { ...b, r, seed: s, x: w / 2 + Math.cos(ang) * dist, y: h / 2 + Math.sin(ang) * dist };
  });
  // shrink if the largest cannot fit
  const maxR = Math.min(w, h) * 0.42;
  const biggest = Math.max(...placed.map((p) => p.r));
  if (biggest > maxR) placed.forEach((p) => (p.r = Math.max(3, (p.r * maxR) / biggest)));
  for (let it = 0; it < 220; it++) {
    for (let i = 0; i < placed.length; i++) {
      const a = placed[i];
      a.x += (w / 2 - a.x) * 0.012;
      a.y += (h / 2 - a.y) * 0.012;
      for (let j = i + 1; j < placed.length; j++) {
        const b = placed[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const min = a.r + b.r + 2;
        if (d < min) {
          const push = (min - d) / 2;
          const ux = dx / d;
          const uy = dy / d;
          const wa = b.r / (a.r + b.r);
          a.x -= ux * push * 2 * wa;
          a.y -= uy * push * 2 * wa;
          b.x += ux * push * 2 * (1 - wa);
          b.y += uy * push * 2 * (1 - wa);
        }
      }
      a.x = Math.min(w - a.r - 2, Math.max(a.r + 2, a.x));
      a.y = Math.min(h - a.r - 2, Math.max(a.r + 2, a.y));
    }
  }
  return placed;
}

export function BubbleMap({
  bubbles,
  height = 460,
  label,
  testid = "bubble-map",
  showRanks = true,
}: {
  bubbles: Bubble[];
  height?: number;
  label: string;
  testid?: string;
  showRanks?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: height });
  const [tip, setTip] = useState<{ x: number; y: number; b: Placed } | null>(null);
  const placed = useMemo(() => layout(bubbles, size.w, size.h), [bubbles, size.w, size.h]);
  const hover = useRef<Placed | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current;
    const el = box.current;
    if (!c || !el || !placed.length) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = size.w * dpr;
    c.height = size.h * dpr;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let visible = true;
    let raf = 0;
    const t0 = performance.now();
    const draw = (now: number) => {
      const t = (now - t0) / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.w, size.h);
      for (const p of placed) {
        const appear = reduced ? 1 : Math.min(1, Math.max(0, (t - p.rank * 0.035) / 0.6));
        if (appear <= 0) continue;
        const ease = 1 - Math.pow(1 - appear, 3);
        const drift = reduced ? 0 : Math.sin(t * 0.8 + p.seed * 12) * Math.min(3, p.r * 0.08);
        const x = p.x + drift;
        const y = p.y + (reduced ? 0 : Math.cos(t * 0.7 + p.seed * 9) * Math.min(3, p.r * 0.08));
        const r = p.r * ease;
        const col = KIND_COLOR[p.kind];
        const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
        g.addColorStop(0, col + "ee");
        g.addColorStop(1, col + "55");
        ctx.globalAlpha = hover.current && hover.current.id !== p.id ? 0.45 : 1;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.lineWidth = hover.current?.id === p.id ? 2 : 1;
        ctx.strokeStyle = col;
        ctx.stroke();
        if (showRanks && r > 15 && appear === 1) {
          ctx.fillStyle = "#031003";
          ctx.font = `700 ${Math.min(22, r * 0.5)}px Montserrat, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(`#${p.rank}`, x, y);
        }
      }
      ctx.globalAlpha = 1;
      const settling = !reduced && t < placed.length * 0.035 + 0.7;
      if (visible && document.visibilityState === "visible" && (settling || !reduced)) raf = requestAnimationFrame(draw);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
    });
    io.observe(el);
    const vis = () => document.visibilityState === "visible" && visible && start();
    document.addEventListener("visibilitychange", vis);
    if (reduced) draw(performance.now() + 1e6);
    else start();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, [placed, size.w, size.h, showRanks]);

  const pick = (clientX: number, clientY: number) => {
    const r = box.current!.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    let best: Placed | null = null;
    for (const p of placed) if (Math.hypot(p.x - x, p.y - y) <= p.r + 2 && (!best || p.r < best.r)) best = p;
    hover.current = best;
    setTip(best ? { x: best.x, y: best.y - best.r, b: best } : null);
  };

  return (
    <div
      ref={box}
      className="hd-map"
      style={{ height }}
      data-testid={testid}
      data-count={bubbles.length}
      onPointerMove={(e) => pick(e.clientX, e.clientY)}
      onPointerDown={(e) => pick(e.clientX, e.clientY)}
      onPointerLeave={() => {
        hover.current = null;
        setTip(null);
      }}
    >
      <canvas ref={canvas} role="img" aria-label={label} />
      {tip ? (
        <div className="tip" style={{ left: tip.x, top: tip.y }}>
          <span className="hd-mono">
            #{tip.b.rank} {tip.b.id.slice(0, 6)}…{tip.b.id.slice(-4)}
          </span>
          <br />
          {(tip.b.share * 100).toFixed(2)}% · {tip.b.label ?? tip.b.kind}
          {tip.b.amount ? <> · {tip.b.amount}</> : null}
        </div>
      ) : null}
      <noscript>
        <p className="p-4 text-sm text-subtle">The bubble map needs JavaScript; the table below lists the same holders.</p>
      </noscript>
    </div>
  );
}
