import nodemailer from 'nodemailer';

export interface SmtpSettings { host: string; port: number; user: string; password: string }
export interface Mail { to: string; subject: string; text: string }
export type Mailer = (mail: Mail) => Promise<void>;

export function createMailer(smtp: SmtpSettings | undefined): Mailer | null {
  if (!smtp) return null;
  const transport = nodemailer.createTransport({
    host: smtp.host, port: smtp.port, secure: smtp.port === 465,
    requireTLS: smtp.port !== 465 && smtp.host !== '127.0.0.1', // a senha nunca viaja sem criptografia pela rede
    auth: { user: smtp.user, pass: smtp.password },
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 20_000,
  });
  return async (mail) => { await transport.sendMail({ from: { name: 'AI Fleet Manager', address: smtp.user }, ...mail }); };
}
