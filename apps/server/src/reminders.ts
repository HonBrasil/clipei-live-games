import { TIER_INFO, type Subscription } from '@clipei/shared';

/**
 * Avisos de vencimento por e-mail: 5 dias antes, 2 dias antes e no dia.
 *
 * O pagamento não é automático, então quem não renova volta ao plano Grátis. Cada aviso
 * sai uma vez por período pago (fica anotado na assinatura) e só em horário comercial de
 * Brasília, para ninguém receber e-mail de madrugada.
 */

export type ReminderStage = 5 | 2 | 0;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const TZ = 'America/Sao_Paulo';
/** Horário em que os avisos podem sair (Brasília): das 8h às 21h. */
const SEND_FROM_HOUR = 8;
const SEND_UNTIL_HOUR = 21;

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });
const dateFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Dia do calendário em Brasília (AAAA-MM-DD). */
const localDay = (t: number) => dayFmt.format(t);
const localHour = (t: number) => Number(hourFmt.format(t));

/** Quantos dias de calendário (Brasília) faltam até `end`: 0 = hoje, 1 = amanhã. */
export function calendarDaysLeft(end: number, now: number) {
  const a = Date.parse(`${localDay(now)}T00:00:00Z`);
  const b = Date.parse(`${localDay(end)}T00:00:00Z`);
  return Math.round((b - a) / DAY);
}

/** Avisos já enviados para o período atual da assinatura. */
export function sentReminders(sub: Subscription): number[] {
  return sub.reminders && sub.reminders.periodEnd === sub.periodEnd ? sub.reminders.sent : [];
}

/**
 * Qual aviso está na hora de mandar agora (ou null).
 *  - 5: faltam 5 dias ou menos;  2: faltam 2 dias ou menos;
 *  - 0: é o dia do vencimento (ou faltam menos de 12 h, para quem vence de madrugada).
 * Sai só o mais urgente que ainda não foi enviado; um aviso atrasado não é mandado depois de um mais urgente.
 */
export function dueReminder(sub: Subscription, now = Date.now()): ReminderStage | null {
  if (!sub.periodEnd || sub.courtesy) return null;
  const left = sub.periodEnd - now;
  // mais de 5 dias, ou já venceu há mais de 12 h: nada a avisar
  if (left > 5 * DAY || left < -12 * HOUR) return null;
  const hour = localHour(now);
  if (hour < SEND_FROM_HOUR || hour >= SEND_UNTIL_HOUR) return null;
  const stage: ReminderStage = left <= 12 * HOUR || localDay(now) === localDay(sub.periodEnd) ? 0 : left <= 2 * DAY ? 2 : 5;
  if (sentReminders(sub).some((s) => s <= stage)) return null;
  return stage;
}

/** Anotação de que o aviso `stage` saiu (vai para `subscription.reminders`). */
export function markSent(sub: Subscription, stage: ReminderStage): NonNullable<Subscription['reminders']> {
  return { periodEnd: sub.periodEnd!, sent: [...sentReminders(sub), stage] };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface ReminderEmail {
  subject: string;
  html: string;
  text: string;
}

/** Texto do aviso. `webUrl` é o endereço do site (sem barra no fim). */
export function reminderEmail(input: { name: string; sub: Subscription; now: number; webUrl: string }): ReminderEmail {
  const { name, sub, now, webUrl } = input;
  const end = sub.periodEnd!;
  const days = calendarDaysLeft(end, now);
  const expired = end <= now;
  const when = expired ? 'venceu' : days <= 0 ? 'vence hoje' : days === 1 ? 'vence amanhã' : `vence em ${days} dias`;
  const plan = `${TIER_INFO[sub.plan ?? 'completo'].name} ${sub.cycle === 'yearly' ? 'anual' : 'mensal'}`;
  const date = `${dateFmt.format(end)} às ${timeFmt.format(end).replace(':', 'h')} (horário de Brasília)`;
  const planUrl = `${webUrl}/app/plano`;
  const accountUrl = `${webUrl}/app/conta`;

  const subject = `Sua assinatura do Clipei Live ${when}`;
  const lead = expired
    ? `Sua assinatura do Clipei Live (plano ${plan}) venceu em ${date}. Sua conta voltou ao plano Grátis.`
    : `Sua assinatura do Clipei Live (plano ${plan}) ${when}: ${date}.`;
  const body = expired
    ? 'Pescaria, Boss, sorteios, moedas e avatares continuam funcionando. Para ter os outros minigames de volta, é só renovar.'
    : 'O pagamento não é automático: renove para não voltar ao plano Grátis. Renovar antes soma ao tempo que você já tem, então você não perde nenhum dia.';
  const footer = 'Você recebe este aviso porque tem uma assinatura no Clipei Live. Para trocar ou remover o e-mail, abra a página Conta do painel';

  const text = [`Olá, ${name}!`, '', lead, '', body, '', `Renovar: ${planUrl}`, '', `${footer}: ${accountUrl}`].join('\n');
  const html = `<!doctype html>
<html lang="pt-BR">
  <body style="margin:0;padding:24px 12px;background:#0a0a0c;font-family:Arial,Helvetica,sans-serif;color:#ececf1;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#151518;border-radius:14px;">
      <tr><td style="padding:28px 28px 8px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#ff5c6c;">Clipei Live</td></tr>
      <tr><td style="padding:0 28px 8px;font-size:22px;line-height:1.3;font-weight:bold;color:#ffffff;">Sua assinatura ${esc(when)}</td></tr>
      <tr><td style="padding:8px 28px;font-size:15px;line-height:1.6;">Olá, ${esc(name)}!</td></tr>
      <tr><td style="padding:0 28px 8px;font-size:15px;line-height:1.6;">${esc(lead)}</td></tr>
      <tr><td style="padding:0 28px 20px;font-size:15px;line-height:1.6;">${esc(body)}</td></tr>
      <tr><td style="padding:0 28px 28px;"><a href="${esc(planUrl)}" style="display:inline-block;background:#e0162b;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 22px;border-radius:10px;">${expired ? 'Renovar' : 'Renovar agora'}</a></td></tr>
      <tr><td style="padding:16px 28px 24px;border-top:1px solid #26262b;font-size:12px;line-height:1.5;color:#8e8e99;">${esc(footer)}: <a href="${esc(accountUrl)}" style="color:#ff7a87;">${esc(accountUrl)}</a></td></tr>
    </table>
  </body>
</html>`;
  return { subject, html, text };
}
