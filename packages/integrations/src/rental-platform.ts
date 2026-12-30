import type { Customer, FinanceDay, MaintenanceOrder, Reservation, Telemetry, Vehicle } from '@fleet/shared';
import { IntegrationNotConfiguredError, type FleetDataProvider } from './provider.ts';

/**
 * Lugar reservado para o sistema de locação real, que ainda é desconhecido (TBD).
 * Recusa toda chamada de propósito: nenhuma API foi inventada e nada cai de volta para dados demo.
 */
export class RentalPlatformProvider implements FleetDataProvider {
  readonly source = 'rental_platform' as const;
  async listVehicles(): Promise<Vehicle[]> { throw new IntegrationNotConfiguredError(); }
  async listReservations(): Promise<Reservation[]> { throw new IntegrationNotConfiguredError(); }
  async listCustomers(): Promise<Customer[]> { throw new IntegrationNotConfiguredError(); }
  async listMaintenance(): Promise<MaintenanceOrder[]> { throw new IntegrationNotConfiguredError(); }
  async getTelemetry(): Promise<Telemetry | null> { throw new IntegrationNotConfiguredError(); }
  async listFinance(): Promise<FinanceDay[]> { throw new IntegrationNotConfiguredError(); }
}
