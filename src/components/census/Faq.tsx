export type QA = { q: string; a: React.ReactNode };

/* Questions as native details/summary: they open without JS, the "+" turns into "-" in CSS. */
export function Faq({ items }: { items: QA[] }) {
  return (
    <div className="hd-faq">
      {items.map((x) => (
        <details key={x.q} className="hd-reveal">
          <summary>{x.q}</summary>
          <div className="pb-4">{typeof x.a === "string" ? <p>{x.a}</p> : x.a}</div>
        </details>
      ))}
    </div>
  );
}
