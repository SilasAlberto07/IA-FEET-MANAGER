import type { Customer, CustomerCase, DataSource, FinanceDay, Investor, ISODate, MaintenanceOrder, Payment, Payout, Reservation, Telemetry, Vehicle } from '@fleet/shared';

/**
 * Única porta para os dados operacionais da locadora.
 * Telas, serviços e agentes conhecem só este contrato, nunca o sistema que está por trás.
 * Nesta fase o contrato é somente leitura.
 */
export interface FleetDataProvider {
  readonly source: DataSource;
  listVehicles(today: ISODate): Promise<Vehicle[]>;
  listReservations(today: ISODate): Promise<Reservation[]>;
  listCustomers(today: ISODate): Promise<Customer[]>;
  listMaintenance(today: ISODate): Promise<MaintenanceOrder[]>;
  listPayments(today: ISODate): Promise<Payment[]>;
  listInvestors(today: ISODate): Promise<Investor[]>;
  listPayouts(today: ISODate): Promise<Payout[]>;
  listCases(today: ISODate): Promise<CustomerCase[]>;
  /** Últimos 14 dias, do mais antigo para hoje. */
  listFinance(today: ISODate): Promise<FinanceDay[]>;
  /** Posição e velocidade. null = a fonte não tem rastreamento. */
  getTelemetry(today: ISODate): Promise<Telemetry | null>;
}

export class IntegrationNotConfiguredError extends Error {
  constructor() {
    super('A integração com o sistema de locação ainda não foi definida.');
    this.name = 'IntegrationNotConfiguredError';
  }
}
