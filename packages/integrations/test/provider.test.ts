import { addDays, demoMiles, todayIn } from '@fleet/shared';
import { expect, it } from 'vitest';
import { createProvider, IntegrationNotConfiguredError } from '../src/index.ts';

const TODAY = '2026-03-01';

it('RentalPlatformProvider recusa tudo até ser definido', async () => {
  const p = createProvider('rental_platform', { query: async () => [], exec: async () => {} }, 'empresa');
  const calls = [() => p.listVehicles(TODAY), () => p.listReservations(TODAY), () => p.listCustomers(TODAY), () => p.listMaintenance(TODAY), () => p.listPayments(TODAY), () => p.listCases(TODAY), () => p.listInvestors(TODAY), () => p.listPayouts(TODAY), () => p.listFinance(TODAY), () => p.getTelemetry(TODAY)];
  for (const call of calls) await expect(call()).rejects.toBeInstanceOf(IntegrationNotConfiguredError);
});

it('datas atravessam mês e respeitam o fuso', () => {
  expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  expect(todayIn('America/New_York', new Date('2026-03-01T03:00:00Z'))).toBe('2026-02-28');
});

it('milhas simuladas são sempre as mesmas para o mesmo carro e dia', () => {
  expect(demoMiles('VEH-001', TODAY)).toBe(demoMiles('VEH-001', TODAY));
  expect(demoMiles('VEH-001', TODAY)).toBeGreaterThan(0);
});
