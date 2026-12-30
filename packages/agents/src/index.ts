import type { Permission } from '@fleet/shared';

/**
 * Limite da orquestração de agentes. A Fase 1 define só os contratos.
 *
 * 1. Um agente nunca acessa o banco nem o provedor de dados direto: só usa ferramentas registradas.
 * 2. Cada ferramenta exige uma permissão e declara se altera algo.
 * 3. Ferramenta que altera algo passa por aprovação humana, salvo regra em contrário (TBD).
 * 4. Toda execução gera registro de auditoria com actor_type = 'agent'.
 */
export interface AgentContext { organizationId: string; agentId: string; conversationId: string; requestId: string }

export interface AgentTool<Input, Output> {
  name: string;
  requiredPermission: Permission;
  effect: 'read' | 'write';
  run(input: Input, context: AgentContext): Promise<Output>;
}

export type AgentReply = { status: 'replied'; body: string } | { status: 'unavailable' };

export interface AgentOrchestrator {
  readonly enabled: boolean;
  reply(userMessage: string, context: AgentContext): Promise<AgentReply>;
}

/** Implementação da Fase 1: nenhuma IA conectada, e nenhuma resposta fingida. */
export class DisabledOrchestrator implements AgentOrchestrator {
  readonly enabled = false;
  async reply(): Promise<AgentReply> { return { status: 'unavailable' }; }
}
