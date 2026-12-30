import type { Customer, DataSource, FinanceDay, ISODate, MaintenanceOrder, Reservation, Telemetry, Vehicle } from '@fleet/shared';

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
  /** Últimos 14 dias, do mais antigo para hoje. */
  listFinance(today: ISODate): Promise<FinanceDay[]>;
  /** Posição, velocidade e consumo. null = a fonte não tem rastreamento. */
  getTelemetry(today: ISODate): Promise<Telemetry | null>;
}

export class IntegrationNotConfiguredError extends Error {
  constructor() {
    super('A integração com o sistema de locação ainda não foi definida.');
    this.name = 'IntegrationNotConfiguredError';
  }
}
