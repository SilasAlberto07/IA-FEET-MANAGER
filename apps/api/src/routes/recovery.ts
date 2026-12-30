import { createHash, randomBytes, randomInt } from 'node:crypto';
import { hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from '@fleet/database';
import type { Locale } from '@fleet/shared';
import { z } from 'zod';
import type { RouteContext } from '../app.ts';
import { AppError } from '../errors.ts';
import { startSession } from '../security.ts';
import { audit } from '../services/audit.ts';

const MINUTES = 15;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_HOUR = 5;
const limited = { max: 10, timeWindow: '1 minute' };
const emailField = z.string().trim().min(3).max(254);
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
/** O código é curto; o scrypt evita que ele seja descoberto a partir do banco. */
const codeSecret = (code: string) => `codigo-de-recuperacao:${code}`;

const TEXT: Record<Locale, { code: [string, (name: string, code: string) => string]; changed: [string, (name: string) => string] }> = {
  'pt-BR': {
    code: ['Código para redefinir sua senha', (name, code) => `Olá, ${name}.\n\nSeu código para redefinir a senha do AI Fleet Manager é:\n\n${code}\n\nEle vale por ${MINUTES} minutos. Não envie este código a ninguém.\nSe você não pediu, ignore este e-mail: sua senha continua a mesma.`],
    changed: ['Sua senha foi alterada', (name) => `Olá, ${name}.\n\nA senha do seu login no AI Fleet Manager acabou de ser redefinida.\nSe não foi você, redefina a senha de novo agora e troque também a senha deste e-mail.`],
  },
  'en-US': {
    code: ['Your password reset code', (name, code) => `Hello, ${name}.\n\nYour code to reset your AI Fleet Manager password is:\n\n${code}\n\nIt is valid for ${MINUTES} minutes. Do not share this code with anyone.\nIf you did not ask for it, ignore this email: your password stays the same.`],
    changed: ['Your password was changed', (name) => `Hello, ${name}.\n\nThe password for your AI Fleet Manager login has just been reset.\nIf this was not you, reset it again now and change the password of this email account too.`],
  },
};

interface Account { id: string; name: string; email: string; locale: Locale; organizationId: string }

export async function recoveryRoutes({ app, db, config, mailer }: RouteContext) {
  const decoy = await hashPassword(codeSecret('ninguem'));
  // Só quem entra com senha. O dono usa aparelho ativado e não tem senha para recuperar.
  const accountBy = async (column: 'lower(u.email) = lower($1)' | 'u.id = $1', value: string) => (await db.query<Account>(
    `SELECT u.id, u.name, u.email, u.locale, m.organization_id AS "organizationId" FROM users u
     JOIN organization_members m ON m.user_id = u.id JOIN organizations o ON o.id = m.organization_id
     WHERE ${column} AND u.is_active AND u.email IS NOT NULL AND u.password_hash IS NOT NULL ORDER BY o.created_at LIMIT 1`, [value]))[0];

  /** 1. Envia o código. A resposta é sempre igual, para não revelar quais e-mails têm login. */
  app.post('/api/auth/recovery', { config: { access: 'public', rateLimit: limited } }, async (request, reply) => {
    const { email } = z.object({ email: emailField }).parse(request.body);
    if (!mailer) throw new AppError(503, 'mail_not_configured', 'O envio de e-mail ainda não foi configurado.');
    const send = async () => {
      const user = await accountBy('lower(u.email) = lower($1)', email);
      if (!user) return;
      const code = String(randomInt(1_000_000)).padStart(6, '0');
      const hash = await hashPassword(codeSecret(code));
      const allowed = await db.transaction(async (tx) => {
        await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.id]);
        await tx.query("DELETE FROM password_resets WHERE created_at < now() - interval '1 day'");
        const [recent] = await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM password_resets WHERE user_id = $1 AND created_at > now() - interval '1 hour'", [user.id]);
        if (recent!.n >= MAX_CODES_PER_HOUR) return false;
        await tx.query('UPDATE password_resets SET expires_at = now() WHERE user_id = $1 AND expires_at > now()', [user.id]); // só o último código vale
        await tx.query('INSERT INTO password_resets (user_id, code_hash, expires_at) VALUES ($1, $2, now() + make_interval(mins => $3::int))', [user.id, hash, MINUTES]);
        await audit(tx, request, { organizationId: user.organizationId, actorId: user.id, action: 'auth.recovery_requested' });
        return true;
      });
      if (!allowed) return;
      const [subject, text] = TEXT[user.locale].code;
      await mailer({ to: user.email, subject, text: text(user.name, code) });
    };
    // Sem esperar: o tempo da resposta também não pode revelar nada.
    send().catch((error: Error & { code?: string }) => console.error(`Falha ao enviar o código de recuperação: ${error.code ?? ''} ${error.message}`));
    return reply.status(204).send();
  });

  /** 2. Confere o código e libera a troca, por um token de uso único. */
  app.post('/api/auth/recovery/code', { config: { access: 'public', rateLimit: limited } }, async (request) => {
    const body = z.object({ email: emailField, code: z.string().max(40) }).parse(request.body);
    const user = await accountBy('lower(u.email) = lower($1)', body.email);
    // A tentativa é contada antes de conferir, para pedidos simultâneos não passarem do limite.
    const [reset] = user ? await db.query<{ id: string; hash: string }>(
      `UPDATE password_resets SET attempts = attempts + 1
       WHERE id = (SELECT id FROM password_resets WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1)
         AND expires_at > now() AND token_hash IS NULL AND attempts < $2 RETURNING id, code_hash AS hash`, [user.id, MAX_ATTEMPTS]) : [];
    const valid = await verifyPassword(codeSecret(body.code.replace(/\D/g, '')), reset?.hash ?? decoy);
    const token = randomBytes(32).toString('base64url');
    const accepted = valid && reset && (await db.query(
      'UPDATE password_resets SET token_hash = $2, expires_at = now() + make_interval(mins => $3::int) WHERE id = $1 AND token_hash IS NULL AND expires_at > now() RETURNING id', [reset.id, hashToken(token), MINUTES])).length;
    if (!accepted) {
      if (user) await audit(db, request, { organizationId: user.organizationId, actorId: user.id, action: 'auth.recovery_failed' });
      throw new AppError(400, 'invalid_recovery_code', 'Código inválido ou vencido.');
    }
    return { token };
  });

  /** 3. Grava a senha nova, encerra as sessões antigas e entra. */
  app.post('/api/auth/recovery/password', { config: { access: 'public', rateLimit: limited } }, async (request, reply) => {
    const body = z.object({ token: z.string().min(1).max(100), password: z.string().min(MIN_PASSWORD_LENGTH).max(200) }).parse(request.body);
    const hash = await hashPassword(body.password);
    const [reset] = await db.query<{ userId: string }>('SELECT user_id AS "userId" FROM password_resets WHERE token_hash = $1 AND expires_at > now()', [hashToken(body.token)]);
    const user = reset && await accountBy('u.id = $1', reset.userId);
    if (!user) throw new AppError(400, 'recovery_expired', 'O tempo acabou. Peça outro código.');
    await db.transaction(async (tx) => {
      const used = await tx.query('DELETE FROM password_resets WHERE token_hash = $1 AND expires_at > now() RETURNING id', [hashToken(body.token)]);
      if (!used.length) throw new AppError(400, 'recovery_expired', 'O tempo acabou. Peça outro código.');
      await tx.query('DELETE FROM password_resets WHERE user_id = $1', [user.id]);
      await tx.query('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, hash]);
      await tx.query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
      await startSession(tx, config, reply, user.id, user.organizationId);
      await audit(tx, request, { organizationId: user.organizationId, actorId: user.id, action: 'auth.password_recovered' });
    });
    const [subject, text] = TEXT[user.locale].changed;
    mailer?.({ to: user.email, subject, text: text(user.name) }).catch((error: Error) => console.error(`Falha ao avisar a troca de senha: ${error.message}`));
    return reply.status(204).send();
  });
}
