/*
 * The HOLLDORA mark: the owner's artwork in its own gradient (public/brand/holldora-mark.webp, written by
 * scripts/make-assets.mjs --from). A plain <img>, because next/image can render small icons blank.
 */
export function Mark({ size = 30 }: { size?: number }) {
  return <img src="/brand/holldora-mark.webp" width={size} height={size} alt="" aria-hidden="true" draggable={false} className="shrink-0" />;
}

export function Wordmark({ size = 30 }: { size?: number }) {
  return (
    <span className="hd-brand">
      <Mark size={size} />
      <span className="word">holldora</span>
    </span>
  );
}
