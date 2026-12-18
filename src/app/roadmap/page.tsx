import { pageMeta } from "@/lib/seo";
import { PageHead } from "@/components/site/PageHead";

export const metadata = pageMeta({
  path: "/roadmap",
  title: "Roadmap: what runs, what is planned | HOLLDORA",
  description: "What the HOLLDORA holder census does today, what is planned next, and what is only a concept.",
});

const STAGES: { tag: string; chip: string; title: string; items: string[] }[] = [
  {
    tag: "Runs now",
    chip: "mint",
    title: "Stage 1: the census",
    items: [
      "Daily day files for the official stock tokens whose Transfer history has been read completely, built by the open keeper scripts",
      "Board, stock pages with bubble maps, day ledger, address lookup",
      "One-click check of five random holders in the browser, against the root and the chain",
      "HolldoraLedger tested (unit, hostile, fuzz, invariant, fork), deployed on Robinhood Chain and verified on the explorer",
    ],
  },
  {
    tag: "Planned",
    chip: "amber",
    title: "Stage 2: on chain every day",
    items: [
      "List every official stock, publish at least seven daily roots, record one test challenge",
      "The keeper runs on a server after each UTC midnight and publishes the root",
      "Every official stock token in every day (full history read)",
    ],
  },
  {
    tag: "Concept",
    chip: "grey",
    title: "Stage 3: exports and API",
    items: ["Historical holder exports and an API, paid in the $HOLLDORA token; the board stays free", "Alerts when a token's top-10 share or pool share moves"],
  },
];

export default function RoadmapPage() {
  return (
    <>
      <PageHead kicker="Roadmap" title="What runs, what is planned">
        Planned means planned. Concept means an idea that is not built.
      </PageHead>
      <section className="hd-section">
        <div className="hd-wrap grid max-w-[1000px] grid-cols-1 gap-6">
          {STAGES.map((s) => (
            <article key={s.title} className="hd-card hd-reveal">
              <span className={`hd-chip ${s.chip}`}>{s.tag}</span>
              <h2 className="hd-h3 mt-3">{s.title}</h2>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[15px] text-soft">
                {s.items.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
