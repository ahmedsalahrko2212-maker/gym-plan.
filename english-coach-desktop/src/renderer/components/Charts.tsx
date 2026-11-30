/**
 * Small SVG charts (no chart library): one-series score lines, skill bars with a pass line, month comparison, daily minutes.
 * 2px lines, ≥8px markers with a surface ring, ≤24px bars square at the baseline and rounded at the data end,
 * hairline grid, pass line in secondary ink, hover/focus tooltips, and a table view so nothing needs hovering.
 * Colours are tokens on .viz-root (light + dark).
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject, type PointerEvent as RPE, type FocusEvent as RFE } from 'react';

type Tip = { x: number; y: number; content: ReactNode } | null;
function useTooltip() {
  const [tip, setTip] = useState<Tip>(null);
  const box = useRef<HTMLDivElement>(null);
  const show = (e: RPE<Element> | RFE<Element>, content: ReactNode) => {
    const r = box.current?.getBoundingClientRect();
    const src = (e.currentTarget as Element).getBoundingClientRect();
    const x = 'clientX' in e ? e.clientX : src.left + src.width / 2;
    const y = 'clientY' in e ? e.clientY : src.top;
    if (r) setTip({ x: x - r.left, y: y - r.top, content });
  };
  return { tip, box, show, hide: () => setTip(null) };
}
function TipBox({ tip }: { tip: Tip }) {
  if (!tip) return null;
  return <div className="viz-tip" style={{ left: tip.x, top: tip.y }} role="status">{tip.content}</div>;
}
/** Draw SVGs at their real pixel width so text keeps its size (no viewBox scaling). */
function useWidth(ref: RefObject<HTMLDivElement | null>, fallback = 600) {
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(160, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

export function ChartTable({ head, rows, testid }: { head: string[]; rows: (string | number)[][]; testid?: string }) {
  return (
    <div className="table-scroll">
      <table className="viz-table" data-testid={testid}>
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export type Point = { label: string; short?: string; value: number | null; kind?: 'weekly' | 'monthly' };
/** One series over time (0-100). Monthly points are square, weekly round — the legend explains it when both appear. */
export function ScoreLine({ points, passValue, passLabel, height = 220, compact = false, markerLabels, ariaLabel, testid }: {
  points: Point[]; passValue?: number; passLabel?: string; height?: number; compact?: boolean; markerLabels?: Record<'weekly' | 'monthly', string>; ariaLabel: string; testid?: string;
}) {
  const { tip, box, show, hide } = useTooltip();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { l: compact ? 26 : 34, r: compact ? 8 : 14, t: compact ? 8 : 24, b: compact ? 18 : 26 };
  const W = useWidth(box); const H = height;
  const iw = W - pad.l - pad.r; const ih = H - pad.t - pad.b;
  const n = points.length;
  const xOf = (i: number) => pad.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const yOf = (v: number) => pad.t + ih - (v / 100) * ih;
  const valid = points.map((p, i) => ({ ...p, i })).filter((p): p is Point & { i: number; value: number } => p.value != null);
  const path = valid.map((p, k) => `${k ? 'L' : 'M'}${xOf(p.i).toFixed(1)},${yOf(p.value).toFixed(1)}`).join(' ');
  const ticks = compact ? [0, 50, 100] : [0, 25, 50, 75, 100];
  const kinds = new Set(points.map((p) => p.kind));
  const tipFor = (p: Point) => <><strong>{p.value == null ? '—' : `${p.value}%`}</strong><span>{p.label}</span></>;
  const onMove = (e: RPE<SVGSVGElement>) => {
    const svg = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - svg.left) / svg.width) * W;
    let best = 0;
    points.forEach((_, i) => { if (Math.abs(xOf(i) - x) < Math.abs(xOf(best) - x)) best = i; });
    setHover(best);
    show(e, tipFor(points[best]));
  };
  const every = Math.max(1, Math.ceil(n / (compact ? 3 : 6)));
  return (
    <div className="viz-box" ref={box} dir="ltr" data-testid={testid}>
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
        {passValue != null && <line x1={pad.l} x2={W - pad.r} y1={yOf(passValue)} y2={yOf(passValue)} className="viz-pass" />}
        {hover != null && <line x1={xOf(hover)} x2={xOf(hover)} y1={pad.t} y2={pad.t + ih} className="viz-cross" />}
        {valid.length > 1 && <path d={path} className="viz-line" />}
        {valid.map((p) => (p.kind === 'monthly'
          ? <rect key={p.i} x={xOf(p.i) - 6} y={yOf(p.value) - 6} width="12" height="12" rx="2" className="viz-mark ringed" tabIndex={0} aria-label={`${p.label}: ${p.value}%`} onFocus={(e) => show(e, tipFor(p))} onBlur={hide} />
          : <circle key={p.i} cx={xOf(p.i)} cy={yOf(p.value)} r={compact ? 4 : 5} className="viz-mark ringed" tabIndex={0} aria-label={`${p.label}: ${p.value}%`} onFocus={(e) => show(e, tipFor(p))} onBlur={hide} />))}
        {valid.length > 0 && !compact && (() => { const p = valid[valid.length - 1]; return <text x={xOf(p.i)} y={yOf(p.value) - 11} className="viz-value" textAnchor="middle">{p.value}%</text>; })()}
        {points.map((p, i) => ((i % every === 0 || i === n - 1)
          ? <text key={i} x={xOf(i)} y={H - 6} className="viz-tick" textAnchor={n > 1 && i === 0 ? 'start' : n > 1 && i === n - 1 ? 'end' : 'middle'}>{p.short || p.label}</text> : null))}
      </svg>
      <TipBox tip={tip} />
    </div>
  );
}

/** Daily study minutes as columns (last 30 days), with a goal line. */
export function MinuteBars({ days, goal, goalLabel, ariaLabel, unit, dateLabel }: { days: { date: string; minutes: number }[]; goal: number; goalLabel: string; ariaLabel: string; unit: string; dateLabel: (d: string) => string }) {
  const { tip, box, show, hide } = useTooltip();
  const W = useWidth(box); const H = 170;
  const pad = { l: 34, r: 10, t: 12, b: 24 };
  const iw = W - pad.l - pad.r; const ih = H - pad.t - pad.b;
  const max = Math.max(goal, ...days.map((d) => d.minutes), 10);
  const top = Math.ceil(max / 30) * 30;
  const yOf = (v: number) => pad.t + ih - (v / top) * ih;
  const slot = iw / days.length; const bw = Math.min(18, slot * 0.7);
  const ticks = [0, top / 2, top];
  return (
    <div className="viz-box" ref={box} dir="ltr" data-testid="minutes-chart">
      <div className="viz-legend" dir="auto"><span><span className="pass-key" />{goalLabel}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="viz-svg" role="img" aria-label={ariaLabel}>
        {ticks.map((t) => (
          <g key={t}><line x1={pad.l} x2={W - pad.r} y1={yOf(t)} y2={yOf(t)} className={t === 0 ? 'viz-axis' : 'viz-grid'} /><text x={pad.l - 6} y={yOf(t) + 4} className="viz-tick" textAnchor="end">{t}</text></g>
        ))}
        {days.map((d, i) => {
          const x = pad.l + i * slot + (slot - bw) / 2;
          const h = Math.max(0, (d.minutes / top) * ih);
          const content = <><strong>{d.minutes} {unit}</strong><span>{dateLabel(d.date)}</span></>;
          return (
            <g key={d.date}>
              <rect x={pad.l + i * slot} y={pad.t} width={slot} height={ih} fill="transparent" onPointerMove={(e) => show(e, content)} onPointerLeave={hide} />
              {d.minutes > 0 && <path d={colPath(x, pad.t + ih, bw, Math.max(3, h), 3)} className="viz-bar" tabIndex={0} aria-label={`${dateLabel(d.date)}: ${d.minutes} ${unit}`} onFocus={(e) => show(e, content)} onBlur={hide} pointerEvents="none" />}
            </g>
          );
        })}
        <line x1={pad.l} x2={W - pad.r} y1={yOf(goal)} y2={yOf(goal)} className="viz-pass" />
        {[0, days.length - 1].map((i) => <text key={i} x={pad.l + i * slot + slot / 2} y={H - 6} className="viz-tick" textAnchor={i === 0 ? 'start' : 'end'}>{dateLabel(days[i].date)}</text>)}
      </svg>
      <TipBox tip={tip} />
    </div>
  );
}

export type BarRow = { key: string; label: string; value: number | null; status: string; statusLabel: string };
/** Horizontal bars, one per skill, 0-100 with a pass line. */
export function SkillBars({ rows, passValue, passLabel }: { rows: BarRow[]; passValue?: number; passLabel?: string }) {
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
      {passValue != null && passLabel && <div className="sb-passnote"><span className="pass-key" /> {passLabel}</div>}
      <TipBox tip={tip} />
    </div>
  );
}

/** Last month vs this month per skill: two shades of one hue. */
export function CompareBars({ rows, legend }: { rows: { key: string; label: string; before: number | null; now: number | null; delta: number | null }[]; legend: [string, string] }) {
  const { tip, box, show, hide } = useTooltip();
  return (
    <div className="viz-box" ref={box}>
      <div className="viz-legend"><span><span className="sw sw-prev" />{legend[0]}</span><span><span className="sw sw-now" />{legend[1]}</span></div>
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
      <TipBox tip={tip} />
    </div>
  );
}

/** Horizontal bar from the baseline (square) with a rounded data end. */
function barPath(x: number, y: number, w: number, h: number, rad: number) {
  const r = Math.min(rad, w / 2, h / 2);
  return `M${x},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} H${x} Z`;
}
/** Vertical column standing on the baseline with a rounded top. */
function colPath(x: number, base: number, w: number, h: number, rad: number) {
  const r = Math.min(rad, w / 2, h);
  const top = base - h;
  return `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${base} Z`;
}
export const statusIcon = (s: string) => ({ strong: '★', ok: '✓', weak: '✗', not_assessed: '–' }[s] || '');
