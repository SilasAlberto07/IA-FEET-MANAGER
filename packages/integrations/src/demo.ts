import type { Customer, FinanceDay, ISODate, MaintenanceOrder, Reservation, Telemetry, Vehicle } from '@fleet/shared';
import { addDays } from '@fleet/shared';
import type { FleetDataProvider } from './provider.ts';

const FLEET: [make: string, model: string, year: number, category: string, miles: number, rateUsd: number][] = [
  ['Toyota', 'Corolla', 2024, 'Sedan', 18420, 58], ['Honda', 'Civic', 2023, 'Sedan', 24110, 61],
  ['Nissan', 'Versa', 2024, 'Economy', 15890, 46], ['Hyundai', 'Elantra', 2023, 'Sedan', 27350, 55],
  ['Toyota', 'RAV4', 2024, 'SUV', 20180, 79], ['Honda', 'CR-V', 2023, 'SUV', 31240, 82],
  ['Ford', 'Explorer', 2023, 'SUV', 29870, 104], ['Jeep', 'Wrangler', 2024, 'SUV', 12660, 118],
  ['Kia', 'Rio', 2022, 'Economy', 38900, 42], ['Chevrolet', 'Malibu', 2023, 'Sedan', 26040, 63],
  ['Chrysler', 'Pacifica', 2024, 'Minivan', 17530, 112], ['Ford', 'Transit', 2023, 'Van', 33710, 126],
];
// [veículo, serviço, início e fim em dias a partir de hoje, custo em dólares]
const SERVICE: [vehicle: number, service: string, from: number, to: number, costUsd: number][] = [
  [8, 'Troca de freios', -1, 2, 420], [3, 'Revisão elétrica', -2, 1, 310],
  [5, 'Troca de óleo e filtros', 4, 4, 95], [11, 'Troca de pneus', 8, 9, 680],
  [0, 'Troca de óleo e filtros', -5, -5, 90], [6, 'Alinhamento e balanceamento', -10, -9, 140],
];
// Trajetos inventados sobre um mapa que não representa nenhuma cidade. O último ponto é onde o carro está.
const ROUTES: { speedMph: number; points: [x: number, y: number][] }[] = [
  { speedMph: 34, points: [[24, 68], [27, 60], [25, 54], [30, 46], [28, 40], [34, 34], [36, 28]] },
  { speedMph: 41, points: [[72, 74], [64, 80], [58, 76], [60, 66], [68, 58], [78, 52], [84, 46]] },
  { speedMph: 27, points: [[38, 46], [34, 54], [37, 60], [33, 68], [29, 74], [21, 80]] },
  { speedMph: 55, points: [[84, 34], [74, 36], [66, 30], [58, 26], [52, 20]] },
  { speedMph: 0, points: [[52, 84], [46, 82], [38, 76], [42, 66]] },
  { speedMph: 22, points: [[38, 40], [32, 48], [26, 46], [22, 52], [20, 60]] },
];
const CUSTOMER_COUNT = 18;
const PAST_DAYS = 16;
const FUTURE_DAYS = 14;

const id = (prefix: string, n: number) => `${prefix}-${String(n + 1).padStart(3, '0')}`;
const label = (v: number) => `${FLEET[v]![0]} ${FLEET[v]![1]}`;
const customerName = (n: number) => `Demo Customer ${String(n + 1).padStart(2, '0')}`;

interface Booking { vehicle: number; customer: number; from: number; to: number }

/** Agenda fictícia, sempre igual em relação a "hoje". Nunca põe um carro em dois lugares ao mesmo tempo. */
const BOOKINGS: Booking[] = (() => {
  let state = 20260101;
  const random = (max: number) => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return (state >>> 12) % max;
  };
  const out: Booking[] = [];
  FLEET.forEach((_, vehicle) => {
    const service = SERVICE.filter((s) => s[0] === vehicle);
    let day = -PAST_DAYS + random(3);
    while (day <= FUTURE_DAYS) {
      const to = day + 1 + random(5);
      const clash = service.find((s) => day <= s[3] && to >= s[2]);
      if (clash) { day = clash[3] + 1; continue; }
      out.push({ vehicle, customer: random(CUSTOMER_COUNT), from: day, to });
      day = to + 1 + random(4);
    }
  });
  return out;
})();

/** Dados inventados, para demonstração. Não lê nem escreve em nenhum sistema externo. */
export class DemoDataProvider implements FleetDataProvider {
  readonly source = 'demo' as const;

  async listVehicles(): Promise<Vehicle[]> {
    return FLEET.map(([make, model, year, category, odometerMiles, rate], v) => ({
      id: id('VEH', v), plate: id('DEMO', v), make, model, year, category, odometerMiles, dailyRateCents: rate * 100,
      status: SERVICE.some((s) => s[0] === v && s[2] <= 0 && s[3] >= 0) ? 'maintenance'
        : BOOKINGS.some((b) => b.vehicle === v && b.from <= 0 && b.to >= 0) ? 'rented' : 'available',
    }));
  }

  async listReservations(today: ISODate): Promise<Reservation[]> {
    return BOOKINGS.map((b, i): Reservation => ({
      id: id('RES', i), vehicleId: id('VEH', b.vehicle), vehicleLabel: label(b.vehicle),
      customerId: id('CUS', b.customer), customerName: customerName(b.customer),
      startDate: addDays(today, b.from), endDate: addDays(today, b.to),
      totalCents: (b.to - b.from + 1) * FLEET[b.vehicle]![5] * 100,
      status: b.to < 0 ? 'completed' : b.from > 0 ? 'upcoming' : 'active',
    })).sort((a, b) => b.startDate.localeCompare(a.startDate) || a.id.localeCompare(b.id));
  }

  async listCustomers(): Promise<Customer[]> {
    return Array.from({ length: CUSTOMER_COUNT }, (_, n) => ({
      id: id('CUS', n), name: customerName(n), email: `customer${n + 1}@example.com`,
      phone: `(555) 555-01${String(n + 10)}`, reservations: BOOKINGS.filter((b) => b.customer === n).length,
    }));
  }

  async listMaintenance(today: ISODate): Promise<MaintenanceOrder[]> {
    return SERVICE.map(([vehicle, service, from, to, cost], i): MaintenanceOrder => ({
      id: id('MNT', i), vehicleId: id('VEH', vehicle), vehicleLabel: label(vehicle), service,
      startDate: addDays(today, from), endDate: addDays(today, to), costCents: cost * 100,
      status: to < 0 ? 'completed' : from > 0 ? 'scheduled' : 'in_progress',
    })).sort((a, b) => b.startDate.localeCompare(a.startDate));
  }

  async getTelemetry(today: ISODate): Promise<Telemetry> {
    const rented = (await this.listVehicles()).filter((v) => v.status === 'rented');
    return {
      vehicles: rented.slice(0, ROUTES.length).map((v, i) => ({
        vehicleId: v.id, label: `${v.make} ${v.model}`, plate: v.plate, speedMph: ROUTES[i]!.speedMph,
        route: ROUTES[i]!.points.map(([x, y]) => ({ x, y })),
      })),
      days: Array.from({ length: 14 }, (_, i) => {
        const day = i - 13;
        const miles = BOOKINGS.filter((b) => b.from <= day && b.to >= day).reduce((sum, b) => sum + 48 + ((b.vehicle * 37 + (day + 20) * 23) % 71), 0);
        return { date: addDays(today, day), miles, fuelGallons: Math.round(miles / (26 + ((day + 20) % 4))) };
      }),
    };
  }

  /** Receita = diárias dos carros alugados no dia. Despesa = manutenção, no dia em que terminou. */
  async listFinance(today: ISODate): Promise<FinanceDay[]> {
    return Array.from({ length: 14 }, (_, i) => {
      const day = i - 13;
      return {
        date: addDays(today, day),
        revenueCents: BOOKINGS.filter((b) => b.from <= day && b.to >= day).reduce((sum, b) => sum + FLEET[b.vehicle]![5] * 100, 0),
        expenseCents: SERVICE.filter((s) => s[3] === day && day < 0).reduce((sum, s) => sum + s[4] * 100, 0),
      };
    });
  }
}
