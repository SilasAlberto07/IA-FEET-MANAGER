import type { Permission } from './permissions.ts';

export type Locale = 'pt-BR' | 'en-US';
export type DataSource = 'demo' | 'rental_platform';
/** Todo dado operacional viaja com a origem, para a tela nunca confundir demo com real. */
export interface Sourced<T> { source: DataSource; data: T }

/** Datas de negócio são texto "AAAA-MM-DD". Dinheiro é sempre inteiro em centavos de dólar. */
export type ISODate = string;

export type VehicleStatus = 'available' | 'rented' | 'maintenance';
export interface Vehicle {
  id: string; plate: string; make: string; model: string; year: number; category: string;
  odometerMiles: number; dailyRateCents: number; status: VehicleStatus;
}
export type ReservationStatus = 'completed' | 'active' | 'upcoming';
export interface Reservation {
  id: string; vehicleId: string; vehicleLabel: string; customerId: string;
  /** null quando o usuário não pode ver clientes */
  customerName: string | null;
  startDate: ISODate; endDate: ISODate; totalCents: number; status: ReservationStatus;
}
export interface Customer { id: string; name: string; email: string; phone: string; reservations: number }
export type MaintenanceStatus = 'scheduled' | 'in_progress' | 'completed';
export interface MaintenanceOrder {
  id: string; vehicleId: string; vehicleLabel: string; service: string;
  startDate: ISODate; endDate: ISODate; costCents: number; status: MaintenanceStatus;
}
export interface FinanceDay { date: ISODate; revenueCents: number; expenseCents: number }

/** Ponto no mapa ilustrativo da demo (0 a 100). Um rastreador real usará latitude e longitude: ver docs/INTEGRATIONS.md. */
export interface MapPoint { x: number; y: number }
export interface TrackedVehicle { vehicleId: string; label: string; plate: string; speedMph: number; route: MapPoint[] }
export interface TelemetryDay { date: ISODate; miles: number; fuelGallons: number }
export interface Telemetry { vehicles: TrackedVehicle[]; days: TelemetryDay[] }
/** Quantos veículos estavam em cada situação no dia. */
export interface UtilizationDay { date: ISODate; rented: number; available: number; maintenance: number }
export interface CategoryOccupancy { category: string; percent: number }

export interface Me {
  user: { id: string; name: string; email: string; locale: Locale };
  organization: { id: string; name: string };
  role: string; permissions: Permission[]; source: DataSource;
}
export interface Agent {
  id: string; name: string; title: string; description: string;
  status: 'inactive' | 'active' | 'paused';
}
export interface Message { id: string; sender: 'user' | 'agent' | 'system'; body: string; createdAt: string }
export interface Conversation { agent: Agent; messages: Message[]; repliesEnabled: boolean }
export type Severity = 'info' | 'warning' | 'critical';
export interface Notification {
  id: string; severity: Severity; title: string; body: string; createdAt: string; readAt: string | null; isDemo: boolean;
}
export interface Task {
  id: string; title: string; status: 'open' | 'in_progress' | 'done' | 'cancelled';
  priority: 'low' | 'normal' | 'high'; dueAt: string | null; assignee: string | null; isDemo: boolean;
}
export interface Approval { id: string; title: string; description: string; requestedBy: string | null; createdAt: string; isDemo: boolean }
export interface AuditEntry {
  id: string; actorType: 'user' | 'agent' | 'system'; actorName: string | null; action: string;
  entityType: string | null; entityId: string | null; createdAt: string;
}
export interface BoardBlock { id: string; vehicleId: string; kind: ReservationStatus | 'maintenance'; startDate: ISODate; endDate: ISODate; label: string }
export interface OperationsSummary {
  vehicles: number; rented: number; available: number; maintenance: number; pickupsToday: number; returnsToday: number;
}
/** Blocos que o usuário não pode ver chegam como null. O corte é feito no servidor. */
export interface Dashboard {
  today: ISODate;
  summary: OperationsSummary | null;
  board: { vehicles: Vehicle[]; blocks: BoardBlock[] } | null;
  /** Últimos 14 dias, do mais antigo para hoje. */
  utilization: UtilizationDay[] | null;
  occupancy: CategoryOccupancy[] | null;
  telemetry: Telemetry | null;
  finance: FinanceDay[] | null;
  approvals: Approval[] | null;
  tasks: Task[] | null;
}
export interface DailyReport {
  date: ISODate; summary: OperationsSummary; finance: FinanceDay | null; openMaintenance: number;
}
export interface Settings {
  organization: { name: string; timezone: string | null; currency: string };
  environment: string;
  integration: { provider: string; status: string };
  members: { name: string; email: string; role: string; active: boolean }[];
  roles: { name: string; permissions: Permission[] }[];
}
export interface ApiError { error: { code: string; message: string; requestId: string } }
