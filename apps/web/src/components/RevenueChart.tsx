import type { FinanceDay } from '@fleet/shared';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../lib/i18n.ts';

const HEIGHT = 220;
const PAD = { top: 12, right: 22, bottom: 26, left: 66 };

/** Gráfico de colunas simples. Os mesmos números ficam em tabela na página Financeiro. */
export function RevenueChart({ days }: { days: FinanceDay[] }) {
  const { t, day, money, moneyShort } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const step = [100, 200, 250, 500, 1000, 2000, 5000, 10000].map((d) => d * 100).find((s) => Math.max(...days.map((d) => d.revenueCents)) <= s * 4) ?? 2_000_000;
  const top = step * 4;
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const slot = plotW / days.length;
  const barW = Math.min(24, slot * 0.68);
  const y = (cents: number) => PAD.top + plotH * (1 - cents / top);
  const every = slot < 24 ? 4 : slot < 46 ? 2 : 1;
  const active = hover === null ? undefined : days[hover];
  const total = days.reduce((s, d) => s + d.revenueCents, 0);
  return (
    <div className="chart" ref={box} onPointerLeave={() => setHover(null)}>
      {width > 0 && (
        <svg width={width} height={HEIGHT} role="img" aria-label={`${t('dash.revenue')}. ${t('col.total')}: ${money(total)}`}>
          {[0, 1, 2, 3, 4].map((n) => (
            <g key={n}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(n * step)} y2={y(n * step)} className={n ? 'grid' : 'axis'} />
              <text x={PAD.left - 8} y={y(n * step) + 4} textAnchor="end">{moneyShort(n * step)}</text>
            </g>
          ))}
          {days.map((d, i) => {
            const x = PAD.left + slot * i + (slot - barW) / 2;
            const h = Math.max(0, y(0) - y(d.revenueCents));
            const r = Math.min(4, h);
            return (
              <g key={d.date} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
                <rect x={PAD.left + slot * i} y={PAD.top} width={slot} height={plotH} fill="transparent" />
                <path className={hover === i ? 'bar is-hover' : 'bar'} d={`M${x},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${barW - 2 * r}q${r},0 ${r},${r}v${h - r}z`} />
                {(days.length - 1 - i) % every === 0 && <text x={x + barW / 2} y={HEIGHT - 8} textAnchor="middle">{every > 1 || slot > 60 ? day(d.date) : d.date.slice(8)}</text>}
              </g>
            );
          })}
        </svg>
      )}
      {active && hover !== null && (
        <div className="tooltip" style={{ left: Math.min(Math.max(PAD.left + slot * (hover + 0.5), 70), width - 70), top: y(active.revenueCents) - 8 }}>
          <b>{money(active.revenueCents)}</b> {day(active.date)}
        </div>
      )}
    </div>
  );
}
