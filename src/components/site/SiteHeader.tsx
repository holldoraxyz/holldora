"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { NAV } from "@/config/nav";
import { Mark } from "@/components/site/Mark";
import { MenuIcon, CloseIcon } from "@/components/site/Icons";
import { NavWallet } from "@/components/wallet/WalletButton";

/* Fixed 64 px bar, transparent over the hero and solid once the page scrolls; drawer from the left under 1100 px. */
export function SiteHeader() {
  const path = usePathname();
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setSolid(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);
  const current = (href: string, match?: string) => (match ? path.startsWith(match) : path === href) || undefined;
  return (
    <header className="hd-header" data-solid={solid || path !== "/"}>
      <div className="hd-wrap in">
        <div className="flex items-center gap-3">
          <button type="button" className="hd-iconbtn hd-burger" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)} data-testid="burger">
            <MenuIcon size={18} />
          </button>
          <Link href="/" className="hd-brand" aria-label="HOLLDORA home">
            <Mark size={34} />
            <span className="word">holldora</span>
          </Link>
        </div>
        <nav className="hd-navlinks" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={current(n.href, "match" in n ? n.match : undefined) ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/board" className="hd-btn hd-btn-sm hidden sm:inline-flex">
            Open board
          </Link>
          <NavWallet />
        </div>
      </div>
      {open
        ? createPortal(
            <>
              <div className="hd-drawer-scrim" onClick={() => setOpen(false)} />
              <nav className="hd-drawer" aria-label="Menu" data-testid="drawer">
                <div className="mb-3 flex items-center justify-between px-2">
                  <span className="hd-brand">
                    <Mark size={28} />
                    <span className="word text-[18px]">holldora</span>
                  </span>
                  <button type="button" className="hd-iconbtn" aria-label="Close menu" onClick={() => setOpen(false)}>
                    <CloseIcon size={16} />
                  </button>
                </div>
                <Link href="/" aria-current={path === "/" ? "page" : undefined}>
                  Home
                </Link>
                {NAV.map((n) => (
                  <Link key={n.href} href={n.href} aria-current={current(n.href, "match" in n ? n.match : undefined) ? "page" : undefined}>
                    {n.label}
                  </Link>
                ))}
              </nav>
            </>,
            document.body,
          )
        : null}
    </header>
  );
}
