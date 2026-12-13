"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/*
 * Site motion as measured on the UI reference: scroll reveals (opacity + 28 px rise, 0.8 s, Material standard easing) and a
 * ripple on button press. Reveals only run when the boot script set html.js-motion; anything already on screen, or the whole
 * page when the tab is hidden, is shown at once.
 */
export function Motion() {
  const path = usePathname();
  useEffect(() => {
    const root = document.documentElement;
    const items = [...document.querySelectorAll<HTMLElement>(".hd-reveal:not(.is-in)")];
    if (!root.classList.contains("js-motion") || !("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("is-in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    items.forEach((el, i) => {
      el.style.transitionDelay = `${Math.min(i % 4, 3) * 80}ms`;
      io.observe(el);
    });
    const showAll = () => document.visibilityState === "hidden" && items.forEach((el) => el.classList.add("is-in"));
    document.addEventListener("visibilitychange", showAll);
    // safety: nothing stays hidden longer than 2.5 s
    const t = setTimeout(() => items.forEach((el) => el.classList.add("is-in")), 2500);
    return () => {
      io.disconnect();
      clearTimeout(t);
      document.removeEventListener("visibilitychange", showAll);
    };
  }, [path]);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const down = (e: PointerEvent) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>(".hd-btn, .hd-btn-out");
      if (!btn || btn.hasAttribute("disabled")) return;
      const r = btn.getBoundingClientRect();
      const d = Math.max(r.width, r.height) * 2;
      const s = document.createElement("span");
      s.className = "hd-ripple";
      s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
      btn.appendChild(s);
      setTimeout(() => s.remove(), 500);
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, []);
  return null;
}
