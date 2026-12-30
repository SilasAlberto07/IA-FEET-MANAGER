import type { Telemetry } from '@fleet/shared';
import { useState } from 'react';
import { useI18n } from '../lib/i18n.ts';
import { useMediaQuery } from '../lib/useMediaQuery.ts';
import { DemoTag } from './ui.tsx';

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

export function FleetMap({ telemetry }: { telemetry: Telemetry }) {
  const { t } = useI18n();
  const compact = useMediaQuery('(max-width: 760px)');
  const [selected, setSelected] = useState(telemetry.vehicles[0]?.vehicleId);
  const current = telemetry.vehicles.find((v) => v.vehicleId === selected);
  const r = compact ? 1.55 : 1; // marcadores e letras maiores no celular, onde o desenho encolhe
  return (
    <section className="panel map" aria-label={t('fleet.map')}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
        <defs>{telemetry.vehicles.map((v, i) => {
          const [a, b] = [v.route[0]!, v.route.at(-1)!];
          return <linearGradient key={v.vehicleId} id={`route-${v.vehicleId}`} gradientUnits="userSpaceOnUse" x1={(a.x * W) / 100} y1={(a.y * H) / 100} x2={(b.x * W) / 100} y2={(b.y * H) / 100}><stop stopColor={i % 2 ? '#45d3bb' : '#b5ec4d'} /><stop offset=".6" stopColor={i % 2 ? '#b5ec4d' : '#45d3bb'} /></linearGradient>;
        })}</defs>
        <rect width={W} height={H} className="land" />
        <path d={STREETS} className="street" /><path d={AVENUES} className="avenue" />
        {RIVERS.map((d) => <path key={d} d={d} className="water" />)}
        {telemetry.vehicles.map((v) => {
          const points = v.route.map((p) => `${(p.x * W) / 100},${(p.y * H) / 100}`).join(' ');
          return <g key={v.vehicleId} stroke={`url(#route-${v.vehicleId})`} className={`route ${v.vehicleId === selected ? 'is-on' : ''}`}><polyline points={points} className="halo" /><polyline points={points} /></g>;
        })}
        {telemetry.vehicles.map((v, i) => {
          const end = v.route.at(-1)!;
          const choose = () => setSelected(v.vehicleId);
          return (
            <g key={v.vehicleId} className={`pin ${i % 2 ? 'lime' : 'teal'} ${v.vehicleId === selected ? 'is-on' : ''}`} transform={`translate(${(end.x * W) / 100} ${(end.y * H) / 100}) scale(${r})`}
              role="button" tabIndex={0} aria-pressed={v.vehicleId === selected} aria-label={`${v.label}, ${v.plate}, ${v.speedMph} mph`} onClick={choose}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } }}>
              <circle r="22" cy="-8" fill="transparent" /><circle r="11" className="pulse" /><circle r="5" />
              <rect x="-15" y="-32" width="30" height="18" rx="4" /><text y="-19" textAnchor="middle">V{Number(v.plate.slice(-3))}</text>
            </g>
          );
        })}
      </svg>
      <div className="map-title"><h2>{t('fleet.map')}</h2><DemoTag /></div>
      {current && (
        <div className="map-card" aria-live="polite">
          <span className={`status tone-${current.speedMph ? 'good' : 'quiet'}`}>{t(current.speedMph ? 'fleet.moving' : 'fleet.stopped')}</span>
          <b>{current.label}</b><small>{current.plate}</small><strong>{current.speedMph} mph</strong>
          <i className="meter"><i style={{ width: `${Math.min(100, (current.speedMph / 80) * 100)}%` }} /></i>
        </div>
      )}
      <p className="map-note">{t('fleet.mapNote')}</p>
    </section>
  );
}
