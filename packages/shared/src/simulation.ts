import type { ISODate } from './types.ts';

/** Problemas que o proprietário pode provocar na locadora simulada, para testar a vigilância. */
export const SIMULATION_EVENTS = ['late_return', 'reservation_conflict', 'payment_overdue', 'maintenance_due', 'complaint_waiting', 'payout_overdue', 'inconsistency'] as const;
export type SimulationEvent = (typeof SIMULATION_EVENTS)[number];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** Milhas simuladas de um carro alugado em um dia. O odômetro e o mapa usam a mesma conta. */
export const demoMiles = (vehicleCode: string, day: ISODate) => 35 + (hash(`${vehicleCode}${day}`) % 66);
