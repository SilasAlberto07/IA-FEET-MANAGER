import { IntegrationNotConfiguredError } from '@fleet/integrations';
import type { ApiError } from '@fleet/shared';
import type { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

/** Erro esperado: a mensagem pode ser mostrada ao usuário. */
export class AppError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
export const notFound = () => new AppError(404, 'not_found', 'Registro não encontrado.');

export function registerErrorHandling(app: FastifyInstance) {
  app.setErrorHandler((error: Error & { statusCode?: number }, request, reply) => {
    let known: AppError;
    if (error instanceof AppError) known = error;
    else if (error instanceof ZodError) known = new AppError(400, 'invalid_request', 'Dados inválidos.');
    else if (error instanceof IntegrationNotConfiguredError) known = new AppError(503, 'integration_not_configured', error.message);
    else if (error.statusCode === 429) known = new AppError(429, 'too_many_requests', 'Muitas tentativas. Aguarde um minuto.');
    else if (error.statusCode && error.statusCode < 500) known = new AppError(error.statusCode, 'invalid_request', 'Pedido inválido.');
    else {
      // Detalhe técnico vai só para o log do servidor; o requestId liga os dois.
      request.log.error({ err: error }, 'erro inesperado');
      known = new AppError(500, 'internal_error', 'Erro interno. Informe o código do pedido ao suporte.');
    }
    const body: ApiError = { error: { code: known.code, message: known.message, requestId: request.id } };
    return reply.status(known.status).send(body);
  });
}
