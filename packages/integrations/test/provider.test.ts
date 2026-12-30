import { addDays, daysBetween, todayIn } from '@fleet/shared';
import { describe, expect, it } from 'vitest';
import { createProvider, DemoDataProvider, IntegrationNotConfiguredError } from '../src/index.ts';

const TODAY = '2026-03-01';
const demo = new DemoDataProvider();

describe('DemoDataProvider', () => {
  it('nunca põe um veículo em dois lugares no mesmo dia', async () => {
    const busy = [...(await demo.listReservations(TODAY)), ...(await demo.listMaintenance(TODAY))];
    for (const vehicle of await demo.listVehicles()) {
      const days = busy.filter((b) => b.vehicleId === vehicle.id).flatMap((b) => Array.from({ length: daysBetween(b.startDate, b.endDate) + 1 }, (_, i) => addDays(b.startDate, i)));
      expect(new Set(days).size).toBe(days.length);
    }
  });
  it('status do veículo bate com reservas e manutenção de hoje', async () => {
    const vehicles = await demo.listVehicles();
    const active = (await demo.listReservations(TODAY)).filter((r) => r.status === 'active').map((r) => r.vehicleId).sort();
    const shop = (await demo.listMaintenance(TODAY)).filter((m) => m.status === 'in_progress').map((m) => m.vehicleId).sort();
    expect(vehicles.filter((v) => v.status === 'rented').map((v) => v.id)).toEqual(active);
    expect(vehicles.filter((v) => v.status === 'maintenance').map((v) => v.id)).toEqual(shop);
    expect(active.length).toBeGreaterThan(0);
  });
  it('receita de hoje é a soma das diárias dos carros alugados', async () => {
    const finance = await demo.listFinance(TODAY);
    const rented = (await demo.listVehicles()).filter((v) => v.status === 'rented').reduce((s, v) => s + v.dailyRateCents, 0);
    expect(finance).toHaveLength(14);
    expect(finance.at(-1)).toMatchObject({ date: TODAY, revenueCents: rented });
  });
  it('usa somente contatos reservados para exemplo', async () => {
    for (const c of await demo.listCustomers()) {
      expect(c.email).toMatch(/@example\.com$/);
      expect(c.phone).toMatch(/^\(555\) 555-01\d\d$/);
    }
  });
});

it('RentalPlatformProvider recusa tudo até ser definido', async () => {
  const p = createProvider('rental_platform');
  for (const call of [() => p.listVehicles(TODAY), () => p.listReservations(TODAY), () => p.listCustomers(TODAY), () => p.listMaintenance(TODAY), () => p.listFinance(TODAY), () => p.getTelemetry(TODAY)]) {
    await expect(call()).rejects.toBeInstanceOf(IntegrationNotConfiguredError);
  }
});

it('datas atravessam mês e respeitam o fuso', () => {
  expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  expect(todayIn('America/New_York', new Date('2026-03-01T03:00:00Z'))).toBe('2026-02-28');
});
