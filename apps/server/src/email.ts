import { config } from './config.ts';

/**
 * Envio de e-mail pela API da Resend (https://resend.com/docs/api-reference/emails/send-email).
 * Sem RESEND_API_KEY e EMAIL_FROM o servidor funciona igual, só não envia nada.
 */
export const emailConfigured = () => Boolean(config.email.apiKey && config.email.from);

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** a Resend descarta um segundo envio com a mesma chave por 24 h (reinício no meio do envio, dois servidores no ar) */
  idempotencyKey?: string;
}

export async function sendEmail(mail: OutgoingEmail): Promise<{ id: string }> {
  if (!emailConfigured()) throw new Error('envio de e-mail não configurado (RESEND_API_KEY e EMAIL_FROM)');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.email.apiKey}`,
      'Content-Type': 'application/json',
      ...(mail.idempotencyKey ? { 'Idempotency-Key': mail.idempotencyKey.slice(0, 256) } : {}),
    },
    body: JSON.stringify({
      from: config.email.from,
      to: [mail.to],
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      ...(config.email.replyTo ? { reply_to: config.email.replyTo } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Resend ${res.status}: ${body.slice(0, 300)}`);
  }
  return (await res.json()) as { id: string };
}
