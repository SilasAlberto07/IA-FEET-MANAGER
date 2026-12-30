/** Configura o e-mail que envia os códigos de recuperação. Tudo fica em .env.development, só neste computador. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { PROJECT_ROOT } from '@fleet/database';
import { createMailer } from '../apps/api/src/services/mailer.ts';

const file = join(PROJECT_ROOT, '.env.development');
if (!existsSync(file)) { console.error('Abra o Iniciar.bat uma vez antes de configurar o e-mail.'); process.exit(1); }

let hidden = false;
const output = new Writable({ write(chunk, encoding, done) { if (!hidden) process.stdout.write(chunk, encoding as BufferEncoding); done(); } });
const input = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
const ask = async (question: string) => (await input.question(question)).trim();
async function askSecret(question: string) {
  process.stdout.write(question);
  hidden = true;
  try { return (await input.question('')).replace(/\s/g, ''); } finally { hidden = false; process.stdout.write('\n'); }
}

console.log(`
Este e-mail vai ENVIAR os códigos de recuperação de senha.

Se for Gmail, a senha normal não funciona. Crie uma "senha de app":
  1. Ative a verificação em duas etapas da conta Google.
  2. Abra https://myaccount.google.com/apppasswords
  3. Crie uma com o nome AI Fleet Manager e copie as 16 letras.
`);
const user = await ask('E-mail que vai enviar: ');
const gmail = /@(gmail|googlemail)\.com$/i.test(user);
const host = gmail ? 'smtp.gmail.com' : await ask('Servidor SMTP (o provedor do e-mail informa): ');
const port = gmail ? 465 : Number((await ask('Porta (Enter para 465): ')) || 465);
const password = await askSecret(gmail ? 'Senha de app (não aparece ao digitar; cole e aperte Enter): ' : 'Senha (não aparece ao digitar): ');
input.close();
const problem = !/^\S+@\S+\.\S+$/.test(user) ? 'E-mail inválido.' : !host || /[\s"'#]/.test(host) ? 'Servidor inválido.' : !Number.isInteger(port) ? 'Porta inválida.'
  : !password || /["'`\\]/.test(password) ? 'Senha vazia ou com aspas ou barra invertida, que não são aceitas.' : '';
if (problem) { console.error(`${problem} Nada foi salvo.`); process.exit(1); }

console.log('Enviando um e-mail de teste...');
try {
  await createMailer({ host, port, user, password })!({ to: user, subject: 'Teste do AI Fleet Manager', text: 'Funcionou. Este e-mail vai enviar os códigos de recuperação de senha.' });
} catch (error) {
  const e = error as Error & { code?: string };
  const reason = e.code === 'EAUTH' ? 'O provedor recusou o e-mail ou a senha. No Gmail, use a senha de app.'
    : ['ETIMEDOUT', 'ESOCKET', 'ECONNECTION', 'EDNS'].includes(e.code ?? '') ? 'Não consegui conectar. A rede ou o antivírus pode estar bloqueando o envio de e-mail. Tente em outra internet.' : 'O envio falhou.';
  console.error(`\n${reason}\nDetalhe: ${e.code ?? ''} ${e.message}\nNada foi salvo.`);
  process.exit(1);
}
const kept = readFileSync(file, 'utf8').split(/\r?\n/).filter((line) => !/^SMTP_/.test(line)).join('\n').trimEnd();
writeFileSync(file, `${kept}\nSMTP_HOST=${host}\nSMTP_PORT=${port}\nSMTP_USER="${user}"\nSMTP_PASSWORD="${password}"\n`, { mode: 0o600 });
console.log(`\nPronto. Confira se o teste chegou em ${user}. Agora feche e abra o Iniciar.bat.`);
