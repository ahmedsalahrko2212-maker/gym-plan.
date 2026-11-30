/**
 * Small SVG charts for exam progress (no chart library).
 * Specs: 2px lines, ≥8px markers with a 2px surface ring, ≤24px bars with 4px rounded ends square at the baseline,
 * hairline solid grid, pass line in secondary ink, text in text tokens, hover/focus tooltips, a table view.
 * Colours are tokens defined on .viz-root (light + dark), validated with the dataviz palette script.
 */
import { useEffect, useRef, useState } from 'react';

const VB_W = 600;

function useTooltip() {
  const [tip, setTip] = useState(null);
  const box = useRef(null);
  const show = (e, content) => {
    const r = box.current?.getBoundingClientRect();
    const src = e.currentTarget.getBoundingClientRect?.();
    const x = e.clientX ?? (src ? src.left + src.width / 2 : 0);
    const y = e.clientY ?? (src ? src.top : 0);
    if (r) setTip({ x: x - r.left, y: y - r.top, content });
  };
  return { tip, box, show, hide: () => setTip(null) };
}

function Tip({ tip }) {
  if (!tip) return null;
  return (
    <div className="viz-tip" style={{ left: tip.x, top: tip.y }} role="status">
      {tip.content}
    </div>
  );
}

/** Render SVGs at their real pixel width so text stays at its intended size (no viewBox scaling). */
function useWidth(ref, fallback = VB_W) {
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(160, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

/** Table view: every value in the chart is reachable without hovering. */
export function ChartTable({ head, rows, caption }) {
  return (
    <table className="viz-table">
      {caption && <caption>{caption}</caption>}
      <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}

/**
 * One series over time (0-100). `points`: [{ label, value, kind: 'weekly'|'monthly' }].
 * Monthly points are square, weekly round — explained by the legend when both kinds appear.
 */
export function ScoreLine({ points, passValue, passLabel, height = 220, compact = false, markerLabels, ariaLabel, valueLabel = (v) => `${v}%` }) {
  const { tip, box, show, hide } = useTooltip();
  const [hover, setHover] = useState(null);
  const pad = { l: compact ? 26 : 34, r: compact ? 8 : 14, t: compact ? 8 : 24, b: compact ? 18 : 26 };
  const W = useWidth(box); const H = height;
  const iw = W - pad.l - pad.r; const ih = H - pad.t - pad.b;
  const n = points.length;
  const xOf = (i) => pad.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const yOf = (v) => pad.t + ih - (v / 100) * ih;
  const valid = points.map((p, i) => ({ ...p, i })).filter((p) => p.value != null);
  const path = valid.map((p, k) => `${k ? 'L' : 'M'}${xOf(p.i).toFixed(1)},${yOf(p.value).toFixed(1)}`).join(' ');
  const ticks = compact ? [0, 50, 100] : [0, 25, 50, 75, 100];
  const kinds = new Set(points.map((p) => p.kind));
  const tipFor = (p) => (
    <><strong>{p.value == null ? '—' : valueLabel(p.value)}</strong><span>{p.label}{p.kind && markerLabels ? ` · ${markerLabels[p.kind]}` : ''}</span></>
  );
  const onMove = (e) => {
    const svg = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - svg.left) / svg.width) * W;
    let best = 0;
    points.forEach((_, i) => { if (Math.abs(xOf(i) - x) < Math.abs(xOf(best) - x)) best = i; });
    setHover(best);
    show(e, tipFor(points[best]));
  };
  const labelEvery = Math.max(1, Math.ceil(n / (compact ? 3 : 6)));

  return (
    <div className="viz-box" ref={box} dir="ltr">
      {!compact && (
        <div className="viz-legend" dir="auto">
          {kinds.size > 1 && markerLabels && (<>
            <span><svg width="14" height="14"><circle cx="7" cy="7" r="4" className="viz-mark" /></svg>{markerLabels.weekly}</span>
            <span><svg width="14" height="14"><rect x="2" y="2" width="10" height="10" rx="2" className="viz-mark" /></svg>{markerLabels.monthly}</span>
          </>)}
          {passValue != null && passLabel && <span><span className="pass-key" />{passLabel}</span>}
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="viz-svg" role="img" aria-label={ariaLabel} onPointerMove={onMove} onPointerLeave={() => { hide(); setHover(null); }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={yOf(t)} y2={yOf(t)} className={t === 0 ? 'viz-axis' : 'viz-grid'} />
            <text x={pad.l - 6} y={yOf(t) + 4} className="viz-tick" textAnchor="end">{t}</text>
          </g>
        ))}
        {passValue != null && (
          <line x1={pad.l} x2={W - pad.r} y1={yOf(passValue)} y2={yOf(passValue)} className="viz-pass" />
        )}
        {hover != null && <line x1={xOf(hover)} x2={xOf(hover)} y1={pad.t} y2={pad.t + ih} className="viz-cross" />}
        {valid.length > 1 && <path d={path} className="viz-line" />}
        {valid.map((p) => (p.kind === 'monthly'
          ? <rect key={p.i} x={xOf(p.i) - 6} y={yOf(p.value) - 6} width="12" height="12" rx="2" className="viz-mark ringed" tabIndex={0} aria-label={`${p.label}: ${valueLabel(p.value)}`} onFocus={(e) => show(e, tipFor(p))} onBlur={hide} />
          : <circle key={p.i} cx={xOf(p.i)} cy={yOf(p.value)} r={compact ? 4 : 5} className="viz-mark ringed" tabIndex={0} aria-label={`${p.label}: ${valueLabel(p.value)}`} onFocus={(e) => show(e, tipFor(p))} onBlur={hide} />))}
        {/* direct label on the latest point only */}
        {valid.length > 0 && !compact && (() => { const p = valid[valid.length - 1]; return <text x={xOf(p.i)} y={yOf(p.value) - 11} className="viz-value" textAnchor="middle">{valueLabel(p.value)}</text>; })()}
        {points.map((p, i) => ((i % labelEvery === 0 || i === n - 1)
          // edge labels anchor inward so they are never clipped
          ? <text key={i} x={xOf(i)} y={H - 6} className="viz-tick" textAnchor={n > 1 && i === 0 ? 'start' : n > 1 && i === n - 1 ? 'end' : 'middle'}>{p.short || p.label}</text> : null))}
      </svg>
      <Tip tip={tip} />
    </div>
  );
}

/** Horizontal bars, one per skill, 0-100 with a pass line. `rows`: [{ key, label, value, status, statusLabel }] */
export function SkillBars({ rows, passValue, passLabel, ariaLabel }) {
  const { tip, box, show, hide } = useTooltip();
  return (
    <div className="viz-box skillbars" ref={box}>
      {rows.map((r) => (
        <div key={r.key} className="sb-row" data-testid={`bar-${r.key}`}>
          <span className="sb-label">{r.label}</span>
          <div className="sb-track" dir="ltr">
            <svg viewBox="0 0 300 24" preserveAspectRatio="none" className="sb-svg" role="img" aria-label={`${r.label}: ${r.value == null ? '—' : `${r.value}%`}`}
              onPointerMove={(e) => show(e, <><strong>{r.value == null ? '—' : `${r.value}%`}</strong><span>{r.label} · {r.statusLabel}</span></>)} onPointerLeave={hide}>
              <line x1="0" x2="300" y1="23.5" y2="23.5" className="viz-grid" />
              {r.value != null && r.value > 0 && <path d={barPath(0, 5, Math.max(4, (r.value / 100) * 300), 14, 4)} className="viz-bar" />}
              {passValue != null && <line x1={(passValue / 100) * 300} x2={(passValue / 100) * 300} y1="0" y2="24" className="viz-pass" vectorEffect="non-scaling-stroke" />}
            </svg>
          </div>
          <span className="sb-value" dir="ltr">{r.value == null ? '—' : `${r.value}%`}</span>
          <span className={`sb-status st-${r.status}`}>{statusIcon(r.status)} {r.statusLabel}</span>
        </div>
      ))}
      {passValue != null && <div className="sb-passnote"><span className="pass-key" /> {passLabel}</div>}
      <Tip tip={tip} />
      <span className="sr-only">{ariaLabel}</span>
    </div>
  );
}

/** Last month vs this month per skill: two shades of one hue (validated ordinal ramp). */
export function CompareBars({ rows, legend }) {
  const { tip, box, show, hide } = useTooltip();
  return (
    <div className="viz-box" ref={box}>
      <div className="viz-legend">
        <span><span className="sw sw-prev" />{legend[0]}</span>
        <span><span className="sw sw-now" />{legend[1]}</span>
      </div>
      {rows.map((r) => (
        <div key={r.key} className="sb-row cmp" data-testid={`cmp-${r.key}`}>
          <span className="sb-label">{r.label}</span>
          <div className="sb-track" dir="ltr">
            <svg viewBox="0 0 300 30" preserveAspectRatio="none" className="sb-svg tall" role="img" aria-label={`${r.label}: ${r.before ?? '—'} → ${r.now ?? '—'}`}
              onPointerMove={(e) => show(e, <><strong>{r.before ?? '—'} → {r.now ?? '—'}</strong><span>{r.label}</span></>)} onPointerLeave={hide}>
              {r.before != null && r.before > 0 && <path d={barPath(0, 2, Math.max(4, (r.before / 100) * 300), 12, 4)} className="viz-bar prev" />}
              {r.now != null && r.now > 0 && <path d={barPath(0, 16, Math.max(4, (r.now / 100) * 300), 12, 4)} className="viz-bar" />}
            </svg>
          </div>
          <span className="sb-value" dir="ltr">{r.delta == null ? '—' : `${r.delta > 0 ? '+' : ''}${r.delta}`}</span>
        </div>
      ))}
      <Tip tip={tip} />
    </div>
  );
}

/** Bar from the baseline (square) with a rounded data end. */
function barPath(x, y, w, h, rad) {
  const r = Math.min(rad, w / 2, h / 2);
  return `M${x},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} H${x} Z`;
}

export const statusIcon = (s) => ({ strong: '★', ok: '✓', weak: '✗', not_assessed: '–' }[s] || '');
