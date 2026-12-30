import type { Telemetry, Vehicle, VehicleStatus } from '@fleet/shared';
import { useState } from 'react';
import { useI18n } from '../lib/i18n.ts';
import { useMediaQuery } from '../lib/useMediaQuery.ts';
import { DemoTag, Status } from './ui.tsx';

// Mapa desenhado para este projeto: ruas e rios inventados, em um quadro de 720 x 440.
const W = 720, H = 440;
const STREETS = [
  ...Array.from({ length: 17 }, (_, i) => `M${-60 + i * 30},460 L${120 + i * 30},-20`),
  ...Array.from({ length: 15 }, (_, i) => `M${-20},${20 + i * 34} L${430},${190 + i * 34 - 100}`),
  ...Array.from({ length: 12 }, (_, i) => `M${430 + i * 30},-20 L${470 + i * 34},460`),
  ...Array.from({ length: 13 }, (_, i) => `M400,${i * 38} L740,${i * 38 - 46}`),
].join('');
const AVENUES = 'M-20,330 C120,300 210,330 300,250 S520,190 740,210 M150,460 C200,320 250,210 330,-20 M560,-20 C540,120 640,260 620,460 M380,460 C430,380 560,360 740,330';
const RIVERS = ['M60,-20 C90,90 30,180 70,270 S40,400 20,470 L-40,470 L-40,-20 Z', 'M400,-20 C380,60 440,110 400,190 S330,300 372,370 S350,430 340,470 L392,470 C400,420 430,400 420,350 S400,280 444,205 S440,60 446,-20 Z'];

const STATUSES: VehicleStatus[] = ['rented', 'available', 'maintenance'];
const px = (p: { x: number; y: number }) => ({ x: (p.x * W) / 100, y: (p.y * H) / 100 });

export function FleetMap({ telemetry, vehicles }: { telemetry: Telemetry; vehicles: Vehicle[] }) {
  const { t, tv, day, number } = useI18n();
  const compact = useMediaQuery('(max-width: 760px)');
  const [shown, setShown] = useState<VehicleStatus[]>(STATUSES);
  const [selected, setSelected] = useState(telemetry.vehicles.find((v) => v.status === 'rented')?.vehicleId ?? telemetry.vehicles[0]?.vehicleId);
  const visible = telemetry.vehicles.filter((v) => shown.includes(v.status));
  const current = visible.find((v) => v.vehicleId === selected) ?? visible[0];
  const details = vehicles.find((v) => v.id === current?.vehicleId);
  const size = compact ? 1.3 : 1; // marcadores maiores no celular, onde o desenho encolhe
  const toggle = (s: VehicleStatus) => setShown(shown.includes(s) ? shown.filter((x) => x !== s) : [...shown, s]);
  // O escolhido vem por último, para ficar por cima dos outros.
  const pins = [...visible].sort((a, b) => Number(a === current) - Number(b === current));
  return (
    <section className="panel map" aria-label={t('fleet.map')}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
        <defs>{visible.filter((v) => v.route.length > 1).map((v) => {
          const [a, b] = [px(v.route[0]!), px(v.position)];
          return <linearGradient key={v.vehicleId} id={`route-${v.vehicleId}`} gradientUnits="userSpaceOnUse" x1={a.x} y1={a.y} x2={b.x + 0.1} y2={b.y + 0.1}><stop stopColor="#b5ec4d" /><stop offset=".6" stopColor="#45d3bb" /></linearGradient>;
        })}</defs>
        <rect width={W} height={H} className="land" />
        <path d={STREETS} className="street" /><path d={AVENUES} className="avenue" />
        {RIVERS.map((d) => <path key={d} d={d} className="water" />)}
        <rect className="area" x="414" y="268" width="86" height="130" rx="8" /><text className="area-name" x="422" y="390">{t('map.shop')}</text>
        <rect className="area" x="524" y="268" width="160" height="130" rx="8" /><text className="area-name" x="532" y="390">{t('map.lot')}</text>
        {visible.filter((v) => v.route.length > 1).map((v) => {
          const points = v.route.map((p) => `${px(p).x},${px(p).y}`).join(' ');
          return <g key={v.vehicleId} stroke={`url(#route-${v.vehicleId})`} className={v === current ? 'route is-on' : 'route'}><polyline points={points} className="halo" /><polyline points={points} /></g>;
        })}
        {pins.map((v) => {
          const { x, y } = px(v.position);
          const choose = () => setSelected(v.vehicleId);
          return (
            <g key={v.vehicleId} className={`pin is-${v.status} ${v === current ? 'is-on' : ''}`} transform={`translate(${x} ${y}) scale(${size})`} role="button" tabIndex={0} aria-pressed={v === current}
              aria-label={`${v.plate}, ${tv('status', v.status)}`} onClick={choose} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } }}>
              <circle className="hit" r="17" cy="-7" />{v.speedMph > 0 && <circle r="10" className="pulse" />}<circle r="4.5" />
              <rect x="-14" y="-25" width="28" height="16" rx="4" /><text y="-13" textAnchor="middle">V{Number(v.plate.slice(-3))}</text>
            </g>
          );
        })}
      </svg>
      <div className="map-title"><h2>{t('fleet.map')}</h2><DemoTag /></div>
      <div className="map-tools" role="group" aria-label={t('map.show')}>{STATUSES.map((s) => <button key={s} className={`chip ${s}`} aria-pressed={shown.includes(s)} onClick={() => toggle(s)}>{tv('status', s)} {telemetry.vehicles.filter((v) => v.status === s).length}</button>)}</div>
      <div className="map-card">
        {!current ? <p>{t('map.none')}</p> : <>
          <select aria-label={t('map.vehicle')} value={current.vehicleId} onChange={(e) => setSelected(e.target.value)}>{visible.map((v) => <option key={v.vehicleId} value={v.vehicleId}>{v.plate}</option>)}</select>
          <Status value={current.status} /><b>{current.label}</b>
          {current.status === 'rented' && <strong>{current.speedMph ? `${current.speedMph} mph` : t('fleet.stopped')}</strong>}
          {current.status === 'rented' && <i className="meter"><i style={{ width: `${Math.min(100, (current.speedMph / 80) * 100)}%` }} /></i>}
          <dl>
            {current.reservationId && <div><dt>{t('map.reservation')}</dt><dd>{current.reservationId}</dd></div>}
            {current.returnDate && <div><dt>{t('map.return')}</dt><dd>{day(current.returnDate)}</dd></div>}
            {details && <div><dt>{t('col.odometer')}</dt><dd>{number(details.odometerMiles)} mi</dd></div>}
          </dl>
        </>}
      </div>
      <p className="map-note">{t('fleet.mapNote')}</p>
    </section>
  );
}
