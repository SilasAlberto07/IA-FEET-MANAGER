import type { Locale } from '@fleet/shared';
import { createContext, useContext } from 'react';

const pt = {
  'fleet.title': 'Visão da frota', 'fleet.active': 'Frota ativa', 'fleet.distance': 'Distância hoje', 'fleet.fuel': 'Combustível hoje', 'fleet.alerts': 'Alertas', 'fleet.ofVehicles': 'de {n} veículos', 'fleet.yesterday': 'em relação a ontem', 'fleet.unread': 'não lidos', 'fleet.critical': 'críticos', 'fleet.activeTitle': 'Veículos ativos', 'fleet.activeHint': 'Alugados por dia, últimos 14 dias', 'fleet.activeWord': 'ativos', 'fleet.idle': 'parados', 'fleet.idleHint': 'Disponíveis no pátio agora', 'fleet.map': 'Mapa da frota', 'fleet.mapNote': 'Mapa ilustrativo. Não é uma cidade real.', 'fleet.moving': 'Em movimento', 'fleet.stopped': 'Parado', 'fleet.status': 'Situação da frota', 'fleet.statusHint': 'Porcentagem dos veículos, últimos 6 dias', 'fleet.rings': 'Ocupação por categoria', 'fleet.ringsHint': 'Dias alugados, últimos 14 dias', 'fleet.revenueWeek': 'Receita da semana', 'fleet.fleetList': 'Veículos', 'fleet.seeAll': 'Ver frota',
  'nav.dashboard': 'Painel', 'nav.agents': 'Agentes de IA', 'nav.fleet': 'Frota', 'nav.reservations': 'Reservas',
  'nav.customers': 'Clientes', 'nav.finance': 'Financeiro', 'nav.maintenance': 'Manutenção', 'nav.reports': 'Relatórios',
  'nav.notifications': 'Notificações', 'nav.audit': 'Auditoria', 'nav.settings': 'Configurações',
  'nav.more': 'Mais', 'nav.main': 'Navegação principal', 'nav.skip': 'Ir para o conteúdo', 'nav.close': 'Fechar menu', 'nav.agentsShort': 'Agentes',
  'demo.banner': 'Informações fictícias para demonstração. Nenhum sistema real está conectado.',
  'live.banner': 'O sistema de locação real ainda não foi configurado.',
  'login.title': 'Entrar', 'login.email': 'E-mail', 'login.password': 'Senha', 'login.submit': 'Entrar', 'login.busy': 'Entrando…',
  'login.intro': 'Gestão da locadora em um só lugar.',
  'account.menu': 'Conta', 'account.language': 'Idioma', 'account.logout': 'Sair',
  'state.loading': 'Carregando…', 'state.retry': 'Tentar de novo', 'state.empty': 'Nenhum registro para mostrar.', 'state.code': 'Código do pedido',
  'state.crash': 'Esta tela parou de funcionar. Recarregue a página.', 'state.reload': 'Recarregar', 'state.missing': 'Esta página não existe.', 'state.home': 'Voltar ao painel',
  'error.network': 'Sem conexão com o servidor. Verifique se ele está ligado e tente de novo.',
  'error.invalid_credentials': 'E-mail ou senha incorretos.', 'error.too_many_requests': 'Muitas tentativas. Aguarde um minuto e tente de novo.',
  'error.forbidden': 'Seu papel não tem permissão para ver esta área.', 'error.integration_not_configured': 'A integração com o sistema de locação ainda não foi definida.',
  'error.already_decided': 'Este pedido já foi decidido por outra pessoa. A lista foi atualizada.', 'error.unknown': 'Algo deu errado. Tente de novo.',
  'filter.status': 'Situação', 'filter.all': 'Todas', 'table.count': 'registros',
  'dash.rented': 'Alugados agora', 'dash.available': 'Disponíveis', 'dash.shop': 'Em manutenção', 'dash.pickups': 'Retiradas hoje', 'dash.returns': 'Devoluções hoje', 'dash.of': 'de',
  'dash.board': 'Quadro da frota', 'dash.boardHint': 'Cada linha é um veículo. A coluna destacada é hoje.', 'dash.today': 'hoje', 'dash.vehicle': 'Veículo',
  'dash.revenue': 'Receita por dia', 'dash.revenueHint': 'Últimos 14 dias, em dólares',
  'dash.approvals': 'Aguardando sua decisão', 'dash.noApprovals': 'Nenhum pedido pendente.', 'dash.approve': 'Aprovar', 'dash.reject': 'Recusar', 'dash.requestedBy': 'Pedido por',
  'dash.tasks': 'Tarefas em aberto', 'dash.due': 'Prazo', 'dash.unassigned': 'Sem responsável',
  'col.plate': 'Placa', 'col.vehicle': 'Veículo', 'col.year': 'Ano', 'col.category': 'Categoria', 'col.odometer': 'Odômetro', 'col.rate': 'Diária', 'col.status': 'Situação',
  'col.id': 'Código', 'col.customer': 'Cliente', 'col.start': 'Início', 'col.end': 'Fim', 'col.total': 'Total', 'col.name': 'Nome', 'col.email': 'E-mail', 'col.phone': 'Telefone',
  'col.bookings': 'Reservas', 'col.service': 'Serviço', 'col.cost': 'Custo', 'col.date': 'Data', 'col.revenue': 'Receita', 'col.expense': 'Despesa', 'col.net': 'Resultado',
  'col.when': 'Quando', 'col.actor': 'Quem', 'col.action': 'Ação', 'col.entity': 'Registro', 'col.role': 'Papel',
  'restricted': 'Restrito',
  'status.available': 'Disponível', 'status.rented': 'Alugado', 'status.maintenance': 'Manutenção', 'status.completed': 'Concluída', 'status.active': 'Em andamento', 'status.upcoming': 'Futura',
  'status.scheduled': 'Agendada', 'status.in_progress': 'Em andamento', 'status.open': 'Aberta', 'status.done': 'Feita', 'status.cancelled': 'Cancelada', 'status.inactive': 'Não conectado', 'status.paused': 'Pausado',
  'agent.active': 'Ativo', 'severity.info': 'Informação', 'severity.warning': 'Aviso', 'severity.critical': 'Crítico',
  'priority.high': 'Prioridade alta', 'priority.normal': 'Prioridade normal', 'priority.low': 'Prioridade baixa',
  'finance.revenue14': 'Receita em 14 dias', 'finance.expense14': 'Despesas de manutenção', 'finance.net14': 'Resultado', 'finance.byDay': 'Dia a dia',
  'finance.note': 'Despesas incluem só manutenções concluídas. Outros custos ainda não existem no sistema.',
  'report.title': 'Relatório diário', 'report.preview': 'Prévia montada agora. O envio automático diário ainda não foi implementado.',
  'report.fleet': 'Frota', 'report.movement': 'Movimento', 'report.openShop': 'Manutenções não concluídas', 'report.revenueToday': 'Receita de hoje', 'report.expenseToday': 'Despesa de hoje', 'report.vehicles': 'Veículos',
  'agents.open': 'Abrir conversa', 'agents.others': 'Outros agentes: TBD', 'agents.othersHint': 'Os nomes e funções entram aqui quando a especificação organizacional for adicionada ao projeto.',
  'chat.back': 'Agentes', 'chat.offline': 'Alex ainda não responde. A IA será conectada em uma próxima fase; suas mensagens ficam salvas.', 'chat.empty': 'Nenhuma mensagem ainda.',
  'chat.label': 'Mensagem', 'chat.send': 'Enviar', 'chat.you': 'Você',
  'notif.unread': 'não lidas', 'notif.readAll': 'Marcar todas como lidas', 'notif.read': 'Marcar como lida', 'notif.empty': 'Nenhuma notificação.', 'notif.new': 'Nova',
  'audit.hint': 'Últimos 100 registros. Eles não podem ser alterados nem apagados pelo sistema.', 'actor.system': 'Sistema', 'actor.unknown': 'Desconhecido',
  'action.auth.login': 'Entrou no sistema', 'action.auth.logout': 'Saiu do sistema', 'action.auth.login_failed': 'Tentativa de login recusada', 'action.organization.created': 'Empresa criada',
  'action.approval.approved': 'Pedido aprovado', 'action.approval.rejected': 'Pedido recusado', 'action.conversation.message_sent': 'Mensagem enviada a um agente',
  'settings.company': 'Empresa', 'settings.timezone': 'Fuso horário', 'settings.tzTbd': 'TBD (usando UTC)', 'settings.currency': 'Moeda', 'settings.environment': 'Ambiente',
  'settings.integration': 'Fonte dos dados', 'settings.demo': 'DemoDataProvider (demonstração)', 'settings.none': 'Não configurada', 'settings.members': 'Usuários', 'settings.roles': 'Papéis e permissões',
  'settings.rolesHint': 'Proposta inicial. Os papéis reais da empresa estão TBD.', 'settings.readonly': 'Somente leitura nesta fase.', 'settings.permission': 'Permissão', 'settings.yes': 'Permitido', 'settings.no': 'Não permitido',
};
export type Key = keyof typeof pt;

// O tipo Record<Key, string> obriga a tradução de cada texto novo.
const en: Record<Key, string> = {
  'fleet.title': 'Fleet overview', 'fleet.active': 'Active fleet', 'fleet.distance': 'Distance today', 'fleet.fuel': 'Fuel today', 'fleet.alerts': 'Alerts', 'fleet.ofVehicles': 'of {n} vehicles', 'fleet.yesterday': 'vs yesterday', 'fleet.unread': 'unread', 'fleet.critical': 'critical', 'fleet.activeTitle': 'Active vehicles', 'fleet.activeHint': 'Rented per day, last 14 days', 'fleet.activeWord': 'active', 'fleet.idle': 'idle', 'fleet.idleHint': 'Available on the lot now', 'fleet.map': 'Fleet map', 'fleet.mapNote': 'Illustrative map. Not a real city.', 'fleet.moving': 'Moving', 'fleet.stopped': 'Stopped', 'fleet.status': 'Fleet status', 'fleet.statusHint': 'Share of vehicles, last 6 days', 'fleet.rings': 'Occupancy by category', 'fleet.ringsHint': 'Days rented, last 14 days', 'fleet.revenueWeek': 'Revenue this week', 'fleet.fleetList': 'Vehicles', 'fleet.seeAll': 'See fleet',
  'nav.dashboard': 'Dashboard', 'nav.agents': 'AI Agents', 'nav.fleet': 'Fleet', 'nav.reservations': 'Reservations',
  'nav.customers': 'Customers', 'nav.finance': 'Finance', 'nav.maintenance': 'Maintenance', 'nav.reports': 'Reports',
  'nav.notifications': 'Notifications', 'nav.audit': 'Audit Logs', 'nav.settings': 'Settings',
  'nav.more': 'More', 'nav.main': 'Main navigation', 'nav.skip': 'Skip to content', 'nav.close': 'Close menu', 'nav.agentsShort': 'Agents',
  'demo.banner': 'Fictional information for demonstration. No real system is connected.',
  'live.banner': 'The real rental system has not been configured yet.',
  'login.title': 'Sign in', 'login.email': 'Email', 'login.password': 'Password', 'login.submit': 'Sign in', 'login.busy': 'Signing in…',
  'login.intro': 'Run the rental company from one place.',
  'account.menu': 'Account', 'account.language': 'Language', 'account.logout': 'Sign out',
  'state.loading': 'Loading…', 'state.retry': 'Try again', 'state.empty': 'No records to show.', 'state.code': 'Request code',
  'state.crash': 'This screen stopped working. Reload the page.', 'state.reload': 'Reload', 'state.missing': 'This page does not exist.', 'state.home': 'Back to dashboard',
  'error.network': 'Cannot reach the server. Check that it is running and try again.',
  'error.invalid_credentials': 'Wrong email or password.', 'error.too_many_requests': 'Too many attempts. Wait a minute and try again.',
  'error.forbidden': 'Your role does not have access to this area.', 'error.integration_not_configured': 'The rental system integration has not been defined yet.',
  'error.already_decided': 'Someone else already decided this request. The list was refreshed.', 'error.unknown': 'Something went wrong. Try again.',
  'filter.status': 'Status', 'filter.all': 'All', 'table.count': 'records',
  'dash.rented': 'Rented now', 'dash.available': 'Available', 'dash.shop': 'In maintenance', 'dash.pickups': 'Pickups today', 'dash.returns': 'Returns today', 'dash.of': 'of',
  'dash.board': 'Fleet board', 'dash.boardHint': 'Each row is a vehicle. The highlighted column is today.', 'dash.today': 'today', 'dash.vehicle': 'Vehicle',
  'dash.revenue': 'Revenue per day', 'dash.revenueHint': 'Last 14 days, US dollars',
  'dash.approvals': 'Waiting for your decision', 'dash.noApprovals': 'No pending requests.', 'dash.approve': 'Approve', 'dash.reject': 'Reject', 'dash.requestedBy': 'Requested by',
  'dash.tasks': 'Open tasks', 'dash.due': 'Due', 'dash.unassigned': 'Unassigned',
  'col.plate': 'Plate', 'col.vehicle': 'Vehicle', 'col.year': 'Year', 'col.category': 'Category', 'col.odometer': 'Odometer', 'col.rate': 'Daily rate', 'col.status': 'Status',
  'col.id': 'ID', 'col.customer': 'Customer', 'col.start': 'Start', 'col.end': 'End', 'col.total': 'Total', 'col.name': 'Name', 'col.email': 'Email', 'col.phone': 'Phone',
  'col.bookings': 'Reservations', 'col.service': 'Service', 'col.cost': 'Cost', 'col.date': 'Date', 'col.revenue': 'Revenue', 'col.expense': 'Expense', 'col.net': 'Net',
  'col.when': 'When', 'col.actor': 'Who', 'col.action': 'Action', 'col.entity': 'Record', 'col.role': 'Role',
  'restricted': 'Restricted',
  'status.available': 'Available', 'status.rented': 'Rented', 'status.maintenance': 'Maintenance', 'status.completed': 'Completed', 'status.active': 'In progress', 'status.upcoming': 'Upcoming',
  'status.scheduled': 'Scheduled', 'status.in_progress': 'In progress', 'status.open': 'Open', 'status.done': 'Done', 'status.cancelled': 'Cancelled', 'status.inactive': 'Not connected', 'status.paused': 'Paused',
  'agent.active': 'Active', 'severity.info': 'Info', 'severity.warning': 'Warning', 'severity.critical': 'Critical',
  'priority.high': 'High priority', 'priority.normal': 'Normal priority', 'priority.low': 'Low priority',
  'finance.revenue14': '14-day revenue', 'finance.expense14': 'Maintenance expenses', 'finance.net14': 'Net', 'finance.byDay': 'Day by day',
  'finance.note': 'Expenses only include completed maintenance. Other costs do not exist in the system yet.',
  'report.title': 'Daily report', 'report.preview': 'Preview built just now. Automatic daily delivery is not implemented yet.',
  'report.fleet': 'Fleet', 'report.movement': 'Movement', 'report.openShop': 'Unfinished maintenance', 'report.revenueToday': 'Revenue today', 'report.expenseToday': 'Expense today', 'report.vehicles': 'Vehicles',
  'agents.open': 'Open conversation', 'agents.others': 'Other agents: TBD', 'agents.othersHint': 'Names and roles will appear here once the organizational specification is added to the project.',
  'chat.back': 'Agents', 'chat.offline': 'Alex does not reply yet. The AI will be connected in a later phase; your messages are saved.', 'chat.empty': 'No messages yet.',
  'chat.label': 'Message', 'chat.send': 'Send', 'chat.you': 'You',
  'notif.unread': 'unread', 'notif.readAll': 'Mark all as read', 'notif.read': 'Mark as read', 'notif.empty': 'No notifications.', 'notif.new': 'New',
  'audit.hint': 'Last 100 records. The system cannot change or delete them.', 'actor.system': 'System', 'actor.unknown': 'Unknown',
  'action.auth.login': 'Signed in', 'action.auth.logout': 'Signed out', 'action.auth.login_failed': 'Sign-in attempt refused', 'action.organization.created': 'Company created',
  'action.approval.approved': 'Request approved', 'action.approval.rejected': 'Request rejected', 'action.conversation.message_sent': 'Message sent to an agent',
  'settings.company': 'Company', 'settings.timezone': 'Time zone', 'settings.tzTbd': 'TBD (using UTC)', 'settings.currency': 'Currency', 'settings.environment': 'Environment',
  'settings.integration': 'Data source', 'settings.demo': 'DemoDataProvider (demonstration)', 'settings.none': 'Not configured', 'settings.members': 'Users', 'settings.roles': 'Roles and permissions',
  'settings.rolesHint': 'Initial proposal. The real company roles are TBD.', 'settings.readonly': 'Read-only in this phase.', 'settings.permission': 'Permission', 'settings.yes': 'Allowed', 'settings.no': 'Not allowed',
};
const dictionaries: Record<Locale, Record<Key, string>> = { 'pt-BR': pt, 'en-US': en };

export function translator(locale: Locale) {
  const words = dictionaries[locale];
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' });
  const moneyShort = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const day = new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', timeZone: 'UTC' });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', day: '2-digit', timeZone: 'UTC' });
  const longDay = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const time = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' });
  return {
    locale,
    t: (key: Key) => words[key],
    /** Para chaves vindas do servidor (situação, ação): mostra o próprio valor se não houver tradução. */
    tv: (prefix: string, value: string) => words[`${prefix}.${value}` as Key] ?? value,
    money: (cents: number) => money.format(cents / 100),
    moneyShort: (cents: number) => moneyShort.format(cents / 100),
    number: (n: number) => n.toLocaleString(locale),
    day: (iso: string) => day.format(new Date(`${iso}T00:00:00Z`)),
    weekday: (iso: string) => weekday.format(new Date(`${iso}T00:00:00Z`)),
    longDay: (iso: string) => longDay.format(new Date(`${iso}T00:00:00Z`)),
    time: (iso: string) => time.format(new Date(iso)),
  };
}
export type Translator = ReturnType<typeof translator>;
export const I18nContext = createContext<Translator>(translator('pt-BR'));
export const useI18n = () => useContext(I18nContext);
