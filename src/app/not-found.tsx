import Link from "next/link";

export default function NotFound() {
  return (
    <section className="hd-hero !min-h-[70vh]">
      <div className="hd-hero-glow" aria-hidden="true" />
      <div className="hd-wrap flex flex-1 flex-col items-center justify-center text-center">
        <p className="hd-chip">404</p>
        <h1 className="hd-h1 mt-4">Nothing is held at this address</h1>
        <p className="hd-lead mt-3">The page does not exist.</p>
        <div className="mt-6 flex gap-3">
          <Link className="hd-btn" href="/board">
            Open the board
          </Link>
          <Link className="hd-btn-out" href="/">
            Home
          </Link>
        </div>
      </div>
    </section>
  );
}
