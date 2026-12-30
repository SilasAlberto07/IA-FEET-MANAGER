import type { CategoryOccupancy, UtilizationDay } from '@fleet/shared';
import { useId, useState } from 'react';
import { useI18n, type Key } from '../lib/i18n.ts';
import { useWidth } from '../lib/useWidth.ts';

interface Point { label: string; value: number }

/** Curva suave que nunca passa acima ou abaixo dos valores reais (cúbica monotônica). */
function smoothPath(p: { x: number; y: number }[]): string {
  if (p.length < 2) return '';
  const slope = p.slice(1).map((b, i) => (b.y - p[i]!.y) / (b.x - p[i]!.x));
  const tangent = p.map((_, i) => {
    const a = slope[i - 1], b = slope[i];
    if (a === undefined) return b!;
    if (b === undefined) return a;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return p.slice(1).reduce((d, b, i) => {
    const a = p[i]!, h = (b.x - a.x) / 3;
    return `${d}C${a.x + h},${a.y + tangent[i]! * h} ${b.x - h},${b.y - tangent[i + 1]! * h} ${b.x},${b.y}`;
  }, `M${p[0]!.x},${p[0]!.y}`);
}

/** Linha com brilho do verde-água ao verde-limão. A cor é só estilo; o valor está na altura e na dica. */
export function GlowLine({ points, max, format, height, label, axis = true }: { points: Point[]; max: number; format: (n: number) => string; height: number; label: string; axis?: boolean }) {
  const id = useId();
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const left = axis ? 64 : 6;
  const right = 10;
  const bottom = height - 24;
  const step = (width - left - right) / (points.length - 1);
  const xy = points.map((p, i) => ({ x: left + step * i, y: bottom - (p.value / max) * (bottom - 12) }));
  const line = smoothPath(xy);
  const every = Math.max(1, Math.ceil(84 / Math.max(step, 1)));
  const shown = hover ?? points.length - 1;
  const mark = xy[shown];
  return (
    <div className="chart" ref={box} onPointerLeave={() => setHover(null)}>
      {width > 0 && mark && (
        <svg width={width} height={height} role="img" aria-label={`${label}: ${points.map((p) => `${p.label} ${format(p.value)}`).join(', ')}`}>
          <defs>
            <linearGradient id={`${id}s`} x1={left} x2={width - right} gradientUnits="userSpaceOnUse"><stop stopColor="#b5ec4d" /><stop offset=".45" stopColor="#45d3bb" /><stop offset="1" stopColor="#5fe3a1" /></linearGradient>
            <linearGradient id={`${id}f`} x1="0" x2="0" y1="0" y2="1"><stop stopColor="#45d3bb" stopOpacity=".34" /><stop offset="1" stopColor="#45d3bb" stopOpacity="0" /></linearGradient>
          </defs>
          {axis && [0, 0.5, 1].map((n) => <g key={n}><line className="grid" x1={left} x2={width - right} y1={bottom - n * (bottom - 12)} y2={bottom - n * (bottom - 12)} /><text x={left - 8} y={bottom - n * (bottom - 12) + 4} textAnchor="end">{format(max * n)}</text></g>)}
          <path d={`${line}L${xy.at(-1)!.x},${bottom}L${left},${bottom}Z`} fill={`url(#${id}f)`} />
          <path d={line} fill="none" stroke={`url(#${id}s)`} strokeWidth="6" opacity=".18" />
          <path d={line} fill="none" stroke={`url(#${id}s)`} strokeWidth="2" strokeLinecap="round" />
          <line x1={mark.x} x2={mark.x} y1={mark.y} y2={bottom} className="marker-line" />
          <circle cx={mark.x} cy={mark.y} r="5" className="marker" />
          {points.map((p, i) => (points.length - 1 - i) % every === 0 && <text key={p.label} x={xy[i]!.x} y={height - 6} textAnchor={i === points.length - 1 ? 'end' : i === 0 ? 'start' : 'middle'}>{p.label}</text>)}
          {points.map((p, i) => <rect key={p.label} x={xy[i]!.x - step / 2} y="0" width={step} height={height} fill="transparent" onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)} />)}
        </svg>
      )}
      {hover !== null && mark && <div className="tooltip" style={{ left: Math.min(Math.max(mark.x, 64), width - 64), top: Math.max(mark.y - 10, 30) }}><b>{format(points[hover]!.value)}</b> {points[hover]!.label}</div>}
    </div>
  );
}

const SERIES: { key: 'rented' | 'available' | 'maintenance'; label: Key; className: string }[] = [
  { key: 'rented', label: 'status.rented', className: 's1' }, { key: 'available', label: 'status.available', className: 's2' }, { key: 'maintenance', label: 'status.maintenance', className: 's3' },
];

export function StatusBars({ days, label }: { days: UtilizationDay[]; label: string }) {
  const { t, day } = useI18n();
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const height = 172, left = 40, bottom = height - 24;
  const slot = (width - left) / days.length;
  const bar = Math.min(11, (slot - 14) / 3);
  const share = (d: UtilizationDay, key: (typeof SERIES)[number]['key']) => Math.round((d[key] / Math.max(1, d.rented + d.available + d.maintenance)) * 100);
  const describe = (d: UtilizationDay) => SERIES.map((s) => `${t(s.label)} ${share(d, s.key)}%`).join(', ');
  return (
    <>
      <ul className="legend">{SERIES.map((s) => <li key={s.key}><i className={`swatch ${s.className}`} />{t(s.label)}</li>)}</ul>
      <div className="chart" ref={box} onPointerLeave={() => setHover(null)}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={`${label}. ${days.map((d) => `${day(d.date)}: ${describe(d)}`).join('; ')}`}>
            {[0, 50, 100].map((n) => <g key={n}><line className="grid" x1={left} x2={width} y1={bottom - n * 1.36} y2={bottom - n * 1.36} /><text x={left - 7} y={bottom - n * 1.36 + 4} textAnchor="end">{n}%</text></g>)}
            {days.map((d, i) => {
              const x0 = left + slot * i + (slot - bar * 3 - 4) / 2;
              return (
                <g key={d.date} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
                  <rect className={hover === i ? 'band' : ''} x={left + slot * i} y="4" width={slot} height={bottom - 4} fill="transparent" />
                  {SERIES.map((s, n) => {
                    const h = share(d, s.key) * 1.36, r = Math.min(3, h);
                    return <path key={s.key} className={s.className} d={`M${x0 + n * (bar + 2)},${bottom}v${-(h - r)}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}v${h - r}z`} />;
                  })}
                  <text x={left + slot * (i + 0.5)} y={height - 6} textAnchor="middle">{d.date.slice(8)}</text>
                </g>
              );
            })}
          </svg>
        )}
        {hover !== null && <div className="tooltip wrap" style={{ left: '50%', top: 0 }}><b>{day(days[hover]!.date)}</b> {describe(days[hover]!)}</div>}
      </div>
    </>
  );
}

export function Rings({ items }: { items: CategoryOccupancy[] }) {
  const id = useId();
  const length = 2 * Math.PI * 30;
  return (
    <ul className="rings">{items.map((c) => (
      <li key={c.category}>
        <svg viewBox="0 0 76 76" role="img" aria-label={`${c.category}: ${c.percent}%`}>
          <defs><linearGradient id={id} x1="0" x2="1" y1="1" y2="0"><stop stopColor="#45d3bb" /><stop offset="1" stopColor="#a6ea5a" /></linearGradient></defs>
          <circle cx="38" cy="38" r="30" className="ring-track" />
          <circle cx="38" cy="38" r="30" className="ring" stroke={`url(#${id})`} strokeDasharray={`${(length * c.percent) / 100} ${length}`} transform="rotate(-90 38 38)" />
          <text x="38" y="43" textAnchor="middle">{c.percent}%</text>
        </svg>
        <span>{c.category}</span>
      </li>
    ))}</ul>
  );
}
