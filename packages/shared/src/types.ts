import type { AgentMode, AgentPermission } from './agents.ts';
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
  color: string; odometerMiles: number; weeklyRateCents: number; status: VehicleStatus;
  /** null = carro da empresa, ou usuário que não pode ver investidores */
  investorName: string | null;
  nextServiceMiles: number; nextServiceDate: ISODate;
}
export type ReservationStatus = 'completed' | 'active' | 'late' | 'upcoming' | 'cancelled';
export interface Reservation {
  id: string; vehicleId: string; vehicleLabel: string; customerId: string;
  /** null quando o usuário não pode ver clientes */
  customerName: string | null;
  startDate: ISODate; endDate: ISODate; totalCents: number; status: ReservationStatus;
}
export type PaymentStatus = 'paid' | 'pending' | 'overdue';
export interface Payment { id: string; reservationId: string; amountCents: number; dueDate: ISODate; paidOn: ISODate | null; status: PaymentStatus }
export interface CustomerCase { id: string; customerId: string; customerName: string; subject: string; openedOn: ISODate; resolvedOn: ISODate | null; status: 'waiting' | 'resolved' }
export interface Investor { id: string; name: string; email: string; joinedOn: ISODate; vehicles: number; monthRevenueCents: number }
export interface Payout { id: string; investorId: string; investorName: string; month: string; amountCents: number; dueDate: ISODate; paidOn: ISODate | null; status: PaymentStatus }
export interface Customer { segment: 'rideshare' | 'delivery' | 'au_pair' | 'other'; id: string; name: string; email: string; phone: string; reservations: number }
export type MaintenanceStatus = 'scheduled' | 'in_progress' | 'completed';
export interface MaintenanceOrder {
  id: string; vehicleId: string; vehicleLabel: string; service: string;
  startDate: ISODate; endDate: ISODate; costCents: number; status: MaintenanceStatus;
}
export interface FinanceDay { date: ISODate; revenueCents: number; expenseCents: number }

/** Ponto no mapa ilustrativo da demo (0 a 100). Um rastreador real usará latitude e longitude: ver docs/INTEGRATIONS.md. */
export interface MapPoint { x: number; y: number }
export interface TrackedVehicle {
  vehicleId: string; label: string; plate: string; status: VehicleStatus; speedMph: number; position: MapPoint;
  /** Caminho percorrido até agora. Vazio para carro parado no pátio ou na oficina. */
  route: MapPoint[];
  reservationId: string | null; returnDate: ISODate | null;
}
export interface Telemetry { vehicles: TrackedVehicle[] }
/** Quantos veículos estavam em cada situação no dia. */
export interface UtilizationDay { date: ISODate; rented: number; available: number; maintenance: number }
export interface CategoryOccupancy { category: string; percent: number }

export interface Me {
  user: { id: string; name: string; email: string | null; locale: Locale };
  /** true = entrou por aparelho ativado, sem senha */
  viaDevice: boolean;
  organization: { id: string; name: string };
  role: string; permissions: Permission[]; source: DataSource;
}
export type AgentStatus = 'planned' | 'in_development' | 'active' | 'paused';
export interface AgentReadiness { instructions: boolean; permissions: boolean; tools: boolean; functionality: boolean; tests: boolean }
export interface Agent {
  id: string; key: string; name: string; department: string; title: string; status: AgentStatus;
  responsibilities: Record<Locale, string[]>;
  /** null = responde direto ao Silas */
  reportsTo: string | null;
  permissions: { key: AgentPermission; mode: AgentMode }[];
  readiness: AgentReadiness;
  openTasks: number;
}
export interface Message { id: string; sender: 'user' | 'agent' | 'system'; body: string; createdAt: string }
export interface Conversation { agent: Agent; messages: Message[]; repliesEnabled: boolean }
export type Severity = 'info' | 'warning' | 'critical';
export interface Notification {
  id: string; severity: Severity; title: string; body: string; createdAt: string; readAt: string | null; isDemo: boolean;
}
export interface Task {
  id: string; title: string; status: 'open' | 'in_progress' | 'done' | 'cancelled';
  priority: 'low' | 'normal' | 'high'; dueAt: string | null; assignee: string | null; isDemo: boolean; createdAt: string;
  /** Presente quando a tarefa nasceu da vigilância automática. */
  finding: { id: string; rule: string; severity: Severity; detail: string; canSimulateFix: boolean } | null;
}
export interface Approval { id: string; title: string; description: string; requestedBy: string | null; createdAt: string; isDemo: boolean }
export interface AuditEntry {
  id: string; actorType: 'user' | 'agent' | 'system'; actorName: string | null; action: string;
  entityType: string | null; entityId: string | null; createdAt: string;
}
export interface BoardBlock { id: string; vehicleId: string; kind: ReservationStatus | 'maintenance' | 'conflict'; startDate: ISODate; endDate: ISODate; label: string }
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
  lastCheckAt: string | null;
  /** false = nenhum sistema ligado: nem demonstração, nem o sistema da empresa */
  connected: boolean;
  overdue: { cents: number; rentals: number } | null;
  payouts: { cents: number; pending: number } | null;
}
export interface DailyReport {
  date: ISODate; summary: OperationsSummary; finance: FinanceDay | null; openMaintenance: number;
  alerts: Record<Severity, number>;
}
export interface OwnerDevice { id: string; name: string; activatedAt: string; lastUsedAt: string; current: boolean }
export interface Settings {
  organization: { name: string; timezone: string | null; currency: string };
  environment: string;
  integration: { provider: string; status: string };
  owner: { name: string | null; devices: OwnerDevice[] };
}
export interface ApiError { error: { code: string; message: string; requestId: string } }
