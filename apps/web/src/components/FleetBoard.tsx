import { addDays, daysBetween, type BoardBlock, type Vehicle } from '@fleet/shared';
import { useMediaQuery } from '../lib/useMediaQuery.ts';
import { useI18n } from '../lib/i18n.ts';

const KINDS: BoardBlock['kind'][] = ['active', 'late', 'upcoming', 'completed', 'conflict', 'maintenance'];

export function FleetBoard({ vehicles, blocks, today }: { vehicles: Vehicle[]; blocks: BoardBlock[]; today: string }) {
  const { t, tv, day, locale } = useI18n();
  const compact = useMediaQuery('(max-width: 760px)');
  const start = addDays(today, compact ? -1 : -3);
  const count = compact ? 7 : 14;
  const days = Array.from({ length: count }, (_, i) => addDays(start, i));
  const weekday = new Intl.DateTimeFormat(locale, { weekday: compact ? 'narrow' : 'short', timeZone: 'UTC' });
  const nowColumn = daysBetween(start, today) + 2;
  return (
    <div className="board-wrap">
      <ul className="legend">{KINDS.filter((k) => blocks.some((b) => b.kind === k)).map((k) => <li key={k}><i className={`swatch block-${k}`} />{tv('status', k)}</li>)}</ul>
      <div className="board" style={{ '--days': count } as React.CSSProperties}>
        <div className="board-row board-days" aria-hidden="true">
          <span className="board-name">{t('dash.vehicle')}</span>
          {days.map((d) => <span key={d} className={d === today ? 'day is-today' : 'day'}><small>{weekday.format(new Date(`${d}T00:00:00Z`))}</small>{d.slice(8)}</span>)}
        </div>
        {vehicles.map((v) => (
          <div className="board-row" key={v.id} role="group" aria-label={`${v.make} ${v.model}, ${v.plate}`}>
            <span className="board-name"><b>{v.plate}</b><small>{v.model} {v.category}</small></span>
            <span className="now" style={{ gridColumn: nowColumn }} />
            {blocks.filter((b) => b.vehicleId === v.id).map((b) => {
              const from = Math.max(0, daysBetween(start, b.startDate));
              const to = Math.min(count - 1, daysBetween(start, b.endDate));
              if (to < from) return null;
              const text = `${tv('status', b.kind)}: ${b.label}, ${day(b.startDate)} – ${day(b.endDate)}`;
              return <span key={b.id} className={`block block-${b.kind} ${b.kind === 'conflict' && blocks.some((o) => o.vehicleId === b.vehicleId && o.kind === 'conflict' && o.id < b.id) ? 'is-second' : ''}`} role="img" aria-label={text} title={text} style={{ gridColumn: `${from + 2} / ${to + 3}` }}>{b.label}</span>;
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
