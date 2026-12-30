import type { Reservation, Vehicle } from '@fleet/shared';
import { describe, expect, it } from 'vitest';
import { detect, type Snapshot } from '../src/services/detection.ts';

const TODAY = '2026-03-10';
const empty: Snapshot = { vehicles: [], reservations: [], maintenance: [], payments: [], payouts: [], cases: [], finance: [] };
const car = (over: Partial<Vehicle> = {}): Vehicle => ({ id: 'V1', plate: 'DEMO-001', make: 'Toyota', model: 'Corolla', year: 2024, category: 'LE', color: 'Prata', odometerMiles: 10_000, weeklyRateCents: 35_000, investorName: null, status: 'rented', nextServiceMiles: 15_000, nextServiceDate: '2026-08-01', ...over });
const booking = (over: Partial<Reservation> = {}): Reservation => ({ id: 'R1', vehicleId: 'V1', vehicleLabel: 'Corolla DEMO-001', customerId: 'C1', customerName: 'X', startDate: '2026-03-01', endDate: '2026-03-21', totalCents: 25_000, status: 'active', ...over });
const paid = (reservationId: string, amountCents = 25_000) => ({ id: `P-${reservationId}`, reservationId, amountCents, dueDate: '2026-03-08', paidOn: '2026-03-08', status: 'paid' as const });
const run = (over: Partial<Snapshot>) => detect({ ...empty, ...over }, TODAY).map((f) => [f.rule, f.agent, f.severity]);

describe('regras da vigilância', () => {
  it('operação em ordem não gera alerta', () => expect(run({ vehicles: [car()], reservations: [booking()], payments: [paid('R1')] })).toEqual([]));

  it('James: revisão próxima, vencida e já marcada', () => {
    expect(run({ vehicles: [car({ nextServiceMiles: 10_501 })] })).toEqual([]);
    expect(run({ vehicles: [car({ nextServiceMiles: 10_500 })] })).toEqual([['maintenance_due', 'maintenance', 'warning']]);
    expect(run({ vehicles: [car({ nextServiceMiles: 10_000 })] })).toEqual([['maintenance_due', 'maintenance', 'critical']]);
    expect(run({ vehicles: [car({ nextServiceDate: '2026-03-09' })] })).toEqual([['maintenance_due', 'maintenance', 'critical']]);
    const order = { id: 'M1', vehicleId: 'V1', vehicleLabel: '', service: 'x', startDate: '2026-03-20', endDate: '2026-03-20', costCents: 1, status: 'scheduled' as const };
    expect(run({ vehicles: [car({ nextServiceMiles: 9000 })], maintenance: [order] })).toEqual([]);
  });
  it('Michael: conflito só quando os dias se cruzam e nenhuma foi cancelada', () => {
    const next = booking({ id: 'R2', startDate: '2026-03-21', endDate: '2026-04-03', status: 'upcoming' });
    const both = [paid('R1'), paid('R2')];
    expect(run({ reservations: [booking(), next], payments: both })).toEqual([['reservation_conflict', 'reservations', 'critical']]);
    expect(run({ reservations: [booking(), { ...next, startDate: '2026-03-22' }], payments: both })).toEqual([]);
    expect(run({ reservations: [booking(), { ...next, status: 'cancelled' }], payments: both })).toEqual([]);
    expect(run({ reservations: [booking(), { ...next, vehicleId: 'V2' }], payments: both })).toEqual([]);
  });
  it('Michael: devolução atrasada', () => expect(run({ reservations: [booking({ endDate: '2026-03-09', status: 'late' })], payments: [paid('R1')] })).toEqual([['late_return', 'reservations', 'critical']]));
  it('David: oficina atrasada e carro parado', () => {
    const order = { id: 'M1', vehicleId: 'V1', vehicleLabel: '', service: 'x', startDate: '2026-03-05', endDate: '2026-03-09', costCents: 1, status: 'in_progress' as const };
    expect(run({ maintenance: [order] })).toEqual([['vehicle_down', 'fleet', 'warning']]);
    expect(run({ maintenance: [{ ...order, endDate: TODAY }] })).toEqual([]);
    expect(run({ vehicles: [car({ status: 'available' })], reservations: [booking({ startDate: '2026-03-01', endDate: '2026-03-05', status: 'completed' })], payments: [paid('R1')] })).toEqual([['vehicle_idle', 'fleet', 'info']]);
  });
  it('Michael: contrato perto do fim', () => {
    expect(run({ reservations: [booking({ endDate: '2026-03-17' })], payments: [paid('R1')] })).toEqual([['contract_ending', 'reservations', 'info']]);
    expect(run({ reservations: [booking({ endDate: '2026-03-18' })], payments: [paid('R1')] })).toEqual([]);
  });
  it('Emily: um alerta por motorista; duas semanas ou 7 dias ficam críticos', () => {
    const week = (id: string, dueDate: string) => ({ ...paid('R9'), id, dueDate, paidOn: null, status: 'overdue' as const });
    expect(run({ payments: [week('a', '2026-03-09')] })).toEqual([['payment_overdue', 'finance', 'warning']]);
    expect(run({ payments: [week('a', '2026-03-03')] })).toEqual([['payment_overdue', 'finance', 'critical']]);
    expect(run({ payments: [week('a', '2026-03-09'), week('b', '2026-03-08')] })).toEqual([['payment_overdue', 'finance', 'critical']]);
  });
  it('Olivia: repasse próximo, atrasado e pago', () => {
    const one = (dueDate: string, status: 'pending' | 'overdue' | 'paid') => run({ payouts: [{ id: 'O1', investorId: 'I1', investorName: 'X', month: '2026-02', amountCents: 1, dueDate, paidOn: null, status }] });
    expect(one('2026-03-14', 'pending')).toEqual([]);
    expect(one('2026-03-13', 'pending')).toEqual([['payout_due', 'investors', 'warning']]);
    expect(one('2026-03-09', 'overdue')).toEqual([['payout_overdue', 'investors', 'critical']]);
    expect(one('2026-03-09', 'paid')).toEqual([]);
  });
  it('Sarah: reclamação só depois de um dia sem solução', () => {
    const one = (openedOn: string) => run({ cases: [{ id: 'K1', customerId: 'C1', customerName: 'X', subject: 's', openedOn, resolvedOn: null, status: 'waiting' }] });
    expect(one(TODAY)).toEqual([]);
    expect(one('2026-03-09')).toEqual([['complaint_waiting', 'customer_service', 'warning']]);
    expect(one('2026-03-07')).toEqual([['complaint_waiting', 'customer_service', 'critical']]);
  });
  it('Daniel: cobrança diferente da reserva', () => expect(run({ reservations: [booking()], payments: [paid('R1', 24_000)] })).toEqual([['inconsistency', 'auditor', 'warning']]));
  it('Alexandra: receita muda 20% ou mais', () => {
    const weeks = (a: number, b: number) => run({ finance: Array.from({ length: 14 }, (_, i) => ({ date: `d${i}`, revenueCents: i < 7 ? a : b, expenseCents: 0 })) });
    expect(weeks(100, 81)).toEqual([]);
    expect(weeks(100, 80)).toEqual([['revenue_change', 'business_intelligence', 'warning']]);
    expect(weeks(100, 120)).toEqual([['revenue_change', 'business_intelligence', 'info']]);
    expect(weeks(0, 100)).toEqual([]);
  });
});
