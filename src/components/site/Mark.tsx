/* HOLLDORA mark: three holder bubbles of falling size, drawn in code (the owner's own mark replaces it later). */
export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={Math.round(size * 0.72)} viewBox="0 0 50 36" aria-hidden="true">
      <defs>
        <linearGradient id="hd-m1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ccff00" />
          <stop offset="1" stopColor="#5cf2a6" />
        </linearGradient>
        <linearGradient id="hd-m2" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5cf2a6" />
          <stop offset="1" stopColor="#00a57f" />
        </linearGradient>
      </defs>
      <circle cx="15" cy="20" r="14" fill="url(#hd-m1)" />
      <circle cx="35.5" cy="11" r="9" fill="url(#hd-m2)" />
      <circle cx="40" cy="28" r="5.5" fill="#ccff00" opacity="0.85" />
    </svg>
  );
}

export function Wordmark({ size = 30 }: { size?: number }) {
  return (
    <span className="hd-brand">
      <Mark size={size} />
      <span className="word">holldora</span>
    </span>
  );
}
