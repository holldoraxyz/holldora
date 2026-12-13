/* Inner-page header: the hero's glow and type on a shorter band. */
export function PageHead({ kicker, title, children }: { kicker: string; title: string; children?: React.ReactNode }) {
  return (
    <section className="hd-pagehead">
      <div className="hd-hero-glow" aria-hidden="true" />
      <div className="hd-wrap relative z-[1] pt-[112px] pb-12">
        <p className="hd-chip mb-4">{kicker}</p>
        <h1 className="hd-h1 max-w-[900px]">{title}</h1>
        {children ? <div className="hd-lead mt-4 max-w-[820px]">{children}</div> : null}
      </div>
    </section>
  );
}
