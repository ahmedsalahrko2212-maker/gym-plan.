/** Circular progress (0-100) with a centred value and label. */
export default function ProgressRing({ value, label, text, size = 140 }: { value: number; label: string; text: string; size?: number }) {
  const r = (size - 16) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="ring" style={{ inlineSize: size, blockSize: size }} role="img" aria-label={`${label}: ${text}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" />
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-value" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div className="ring-text"><strong>{text}</strong><small>{label}</small></div>
    </div>
  );
}
