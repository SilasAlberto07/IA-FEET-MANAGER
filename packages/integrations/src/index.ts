import type { Queryable } from '@fleet/database';
import type { DataSource } from '@fleet/shared';
import { DemoDataProvider } from './demo.ts';
import type { FleetDataProvider } from './provider.ts';
import { RentalPlatformProvider } from './rental-platform.ts';

export * from './provider.ts';
export { DemoDataProvider, RentalPlatformProvider };

export function createProvider(source: DataSource, db: Queryable, organizationId: string): FleetDataProvider {
  return source === 'demo' ? new DemoDataProvider(db, organizationId) : new RentalPlatformProvider();
}
