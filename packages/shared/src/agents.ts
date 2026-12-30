import type { Locale } from './types.ts';

/**
 * O que cada agente poderá fazer. O diretor escolhe o modo em Configurações; vale quando o agente entrar em operação.
 * approval: always = sempre depende de Silas; routine = só sozinho depois que Silas autorizar a rotina; no = leitura e avisos.
 */
export const AGENT_PERMISSIONS = {
  'fleet.read': { approval: 'no', 'pt-BR': 'Consultar a frota e o mapa', 'en-US': 'Read fleet and map' },
  'fleet.write': { approval: 'routine', 'pt-BR': 'Atualizar situação de veículos', 'en-US': 'Update vehicle status' },
  'reservations.read': { approval: 'no', 'pt-BR': 'Consultar reservas', 'en-US': 'Read reservations' },
  'reservations.write': { approval: 'routine', 'pt-BR': 'Criar, alterar ou cancelar reservas', 'en-US': 'Create, change or cancel reservations' },
  'customers.read': { approval: 'no', 'pt-BR': 'Consultar clientes', 'en-US': 'Read customers' },
  'customers.message': { approval: 'routine', 'pt-BR': 'Responder clientes', 'en-US': 'Reply to customers' },
  'finance.read': { approval: 'no', 'pt-BR': 'Consultar o financeiro', 'en-US': 'Read finance' },
  'finance.remind': { approval: 'routine', 'pt-BR': 'Lembrar clientes de pagamentos pendentes', 'en-US': 'Remind customers of pending payments' },
  'finance.refund': { approval: 'always', 'pt-BR': 'Fazer reembolsos', 'en-US': 'Issue refunds' },
  'finance.pay': { approval: 'always', 'pt-BR': 'Fazer pagamentos', 'en-US': 'Make payments' },
  'investors.read': { approval: 'no', 'pt-BR': 'Consultar investidores e repasses', 'en-US': 'Read investors and payouts' },
  'investors.report': { approval: 'routine', 'pt-BR': 'Enviar relatório mensal ao investidor', 'en-US': 'Send the monthly report to investors' },
  'investors.payout': { approval: 'always', 'pt-BR': 'Fazer repasses a investidores', 'en-US': 'Pay investors' },
  'contracts.sign': { approval: 'always', 'pt-BR': 'Assinar contratos', 'en-US': 'Sign contracts' },
  'maintenance.read': { approval: 'no', 'pt-BR': 'Consultar manutenções', 'en-US': 'Read maintenance' },
  'maintenance.write': { approval: 'routine', 'pt-BR': 'Agendar manutenções', 'en-US': 'Schedule maintenance' },
  'marketing.publish': { approval: 'routine', 'pt-BR': 'Publicar campanhas', 'en-US': 'Publish campaigns' },
  'pricing.write': { approval: 'always', 'pt-BR': 'Alterar preços e descontos', 'en-US': 'Change prices and discounts' },
  'reports.create': { approval: 'no', 'pt-BR': 'Montar relatórios', 'en-US': 'Create reports' },
  'tasks.assign': { approval: 'no', 'pt-BR': 'Distribuir tarefas entre os agentes', 'en-US': 'Assign tasks to agents' },
  'notifications.send': { approval: 'no', 'pt-BR': 'Avisar o Silas', 'en-US': 'Notify Silas' },
  'audit.read': { approval: 'no', 'pt-BR': 'Consultar a auditoria', 'en-US': 'Read audit logs' },
} as const;
/** off = não pode; ask = pede aprovação; auto = faz sozinho. */
export type AgentMode = 'off' | 'ask' | 'auto';
/** Modos que o diretor pode escolher para cada permissão. O que é "always" nunca acontece sem aprovação. */
export const modesFor = (permission: AgentPermission): AgentMode[] =>
  ({ no: ['off', 'auto'], routine: ['off', 'ask', 'auto'], always: ['off', 'ask'] } as const satisfies Record<string, AgentMode[]>)[AGENT_PERMISSIONS[permission].approval].slice();
/** Começo cuidadoso: leituras liberadas, todo o resto pede aprovação. */
export const defaultMode = (permission: AgentPermission): AgentMode => (AGENT_PERMISSIONS[permission].approval === 'no' ? 'auto' : 'ask');
export type AgentPermission = keyof typeof AGENT_PERMISSIONS;

export interface AgentProfile {
  key: string; name: string; department: string; title: string;
  /** Chave do agente chefe. null = responde direto ao Silas. */
  reportsTo: string | null;
  responsibilities: Record<Locale, string[]>;
  plannedPermissions: AgentPermission[];
}
export const GENERAL_MANAGER = 'general_manager';

/**
 * Os dez agentes. Nomes e áreas foram definidos por Silas, menos o nome Olivia, que é provisório.
 * Investidores têm uma responsável só deles: a Emily cuida apenas dos clientes.
 * Responsabilidades, hierarquia e permissões são proposta inicial, a confirmar (docs/AI_ORGANIZATION.md).
 */
export const AGENT_ROSTER: AgentProfile[] = [
  {
    key: GENERAL_MANAGER, name: 'Alex', department: 'General Management', title: 'AI General Manager', reportsTo: null,
    responsibilities: {
      'pt-BR': ['Coordenar os agentes e distribuir tarefas', 'Conversar com Silas em português', 'Entregar o relatório diário e os alertas importantes', 'Levar decisões sensíveis para aprovação'],
      'en-US': ['Coordinate agents and assign tasks', 'Talk to Silas in Portuguese', 'Deliver the daily report and important alerts', 'Escalate sensitive decisions for approval'],
    },
    plannedPermissions: ['fleet.read', 'reservations.read', 'customers.read', 'finance.read', 'maintenance.read', 'reports.create', 'tasks.assign', 'notifications.send', 'contracts.sign'],
  },
  {
    key: 'customer_service', name: 'Sarah', department: 'Customer Service', title: 'Customer Service Agent', reportsTo: GENERAL_MANAGER,
    responsibilities: {
      'pt-BR': ['Responder dúvidas de clientes em inglês', 'Acompanhar reclamações até a solução', 'Encaminhar pedidos de reserva ao Michael'],
      'en-US': ['Answer customer questions in English', 'Follow complaints through to resolution', 'Hand reservation requests to Michael'],
    },
    plannedPermissions: ['reservations.read', 'customers.read', 'customers.message'],
  },
  {
    key: 'reservations', name: 'Michael', department: 'Reservations', title: 'Reservations Agent', reportsTo: GENERAL_MANAGER,
    responsibilities: {
      'pt-BR': ['Acompanhar novas reservas, retiradas e devoluções', 'Detectar conflitos de agenda e atrasos', 'Preparar alterações e cancelamentos'],
      'en-US': ['Track new reservations, pickups and returns', 'Detect schedule conflicts and late returns', 'Prepare changes and cancellations'],
    },
    plannedPermissions: ['fleet.read', 'reservations.read', 'reservations.write', 'customers.read'],
  },
  {
    key: 'fleet', name: 'David', department: 'Fleet Management', title: 'Fleet Management Agent', reportsTo: GENERAL_MANAGER,
    responsibilities: {
      'pt-BR': ['Acompanhar disponibilidade e situação dos veículos', 'Apontar carros parados ou com uso acima do normal', 'Combinar janelas de oficina com o James'],
      'en-US': ['Track vehicle availability and status', 'Flag idle or overused cars', 'Coordinate shop windows with James'],
    },
    plannedPermissions: ['fleet.read', 'fleet.write', 'reservations.read', 'maintenance.read'],
  },
  {
    key: 'finance', name: 'Emily', department: 'Finance', title: 'Finance Agent', reportsTo: GENERAL_MANAGER,
    responsibilities: {
      'pt-BR': ['Acompanhar a cobrança semanal dos motoristas', 'Avisar de semanas em atraso', 'Preparar reembolsos e pagamentos para aprovação'],
      'en-US': ['Track the weekly charges of each driver', 'Warn about overdue weeks', 'Prepare refunds and payments for approval'],
    },
    plannedPermissions: ['reservations.read', 'finance.read', 'finance.remind', 'finance.refund', 'finance.pay'],
  },
  {
    key: 'investors', name: 'Olivia', department: 'Investor Relations', title: 'Investor Relations Agent', reportsTo: GENERAL_MANAGER,
    responsibilities: {
      'pt-BR': ['Acompanhar os carros de cada investidor', 'Conferir e preparar os repasses mensais para aprovação', 'Montar o relatório mensal de cada investidor'],
      'en-US': ['Track the cars of each investor', 'Check and prepare monthly payouts for approval', 'Build the monthly report for each investor'],
    },
    plannedPermissions: ['fleet.read', 'reservations.read', 'investors.read', 'investors.report', 'investors.payout'],
  },
  {
    key: 'maintenance', name: 'James', department: 'Maintenance', title: 'Maintenance Agent', reportsTo: GENERAL_MANAGER,
    responsibilities: {
      'pt-BR': ['Controlar revisões e reparos', 'Avisar de manutenções próximas ou vencidas', 'Comparar custos por veículo'],
      'en-US': ['Track services and repairs', 'Warn about upcoming or overdue maintenance', 'Compare costs per vehicle'],
    },
    plannedPermissions: ['fleet.read', 'maintenance.read', 'maintenance.write'],
  },
  {
    key: 'marketing', name: 'Sophia', department: 'Commercial & Marketing', title: 'Commercial & Marketing Agent', reportsTo: GENERAL_MANAGER,
    responsibilities: {
      'pt-BR': ['Sugerir promoções para períodos fracos', 'Preparar campanhas e textos em inglês', 'Propor ajustes de preço'],
      'en-US': ['Suggest promotions for slow periods', 'Prepare campaigns and copy in English', 'Propose price changes'],
    },
    plannedPermissions: ['fleet.read', 'reservations.read', 'marketing.publish', 'pricing.write'],
  },
  {
    // Fora da linha do Alex: quem fiscaliza não pode responder a quem é fiscalizado. E só lê.
    key: 'auditor', name: 'Daniel', department: 'Audit', title: 'Independent Auditor', reportsTo: null,
    responsibilities: {
      'pt-BR': ['Conferir as ações de todos os agentes, inclusive do Alex', 'Apontar erros, exceções e riscos', 'Informar direto ao Silas, sem alterar nada'],
      'en-US': ['Review the actions of every agent, including Alex', 'Flag errors, exceptions and risks', 'Report straight to Silas, changing nothing'],
    },
    plannedPermissions: ['fleet.read', 'reservations.read', 'finance.read', 'investors.read', 'maintenance.read', 'audit.read', 'reports.create', 'notifications.send'],
  },
  {
    key: 'business_intelligence', name: 'Alexandra', department: 'Business Intelligence', title: 'Business Intelligence Analyst', reportsTo: GENERAL_MANAGER,
    responsibilities: {
      'pt-BR': ['Analisar ocupação, receita e tendências', 'Montar indicadores e comparações', 'Explicar o que mudou e por quê'],
      'en-US': ['Analyze occupancy, revenue and trends', 'Build indicators and comparisons', 'Explain what changed and why'],
    },
    plannedPermissions: ['fleet.read', 'reservations.read', 'finance.read', 'maintenance.read', 'reports.create'],
  },
];
