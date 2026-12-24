import { describe, expect, it } from 'vitest';
import { newTrial, type Subscription } from '@clipei/shared';
import { calendarDaysLeft, dueReminder, markSent, reminderEmail } from './reminders.ts';

// Brasília = UTC-3 (sem horário de verão)
const sp = (y: number, m: number, d: number, h = 0, min = 0) => Date.UTC(y, m - 1, d, h + 3, min);
const END = sp(2026, 12, 25, 18, 44);

function paid(over: Partial<Subscription> = {}): Subscription {
  return { ...newTrial(sp(2026, 11, 20)), cycle: 'monthly', periodEnd: END, provider: 'infinitepay', since: sp(2026, 11, 25), plan: 'completo', ...over };
}
/** Roda o relógio de 15 em 15 min e devolve quando cada aviso saiu. */
function simulate(sub: Subscription, from: number, to: number) {
  const out: { stage: number; at: string }[] = [];
  for (let t = from; t <= to; t += 15 * 60_000) {
    const stage = dueReminder(sub, t);
    if (stage === null) continue;
    sub.reminders = markSent(sub, stage);
    out.push({ stage, at: new Date(t - 3 * 3_600_000).toISOString().slice(0, 16) });
  }
  return out;
}

describe('avisos de vencimento', () => {
  it('manda 5 dias antes, 2 dias antes e no dia, uma vez cada', () => {
    const sent = simulate(paid(), sp(2026, 12, 10), sp(2026, 12, 27));
    expect(sent).toEqual([
      { stage: 5, at: '2026-12-20T18:45' },
      { stage: 2, at: '2026-12-23T18:45' },
      { stage: 0, at: '2026-12-25T08:00' },
    ]);
  });

  it('nunca manda de madrugada: espera as 8h de Brasília', () => {
    // vence às 03h10: os avisos de 5 e 2 dias cairiam de madrugada
    const sent = simulate(paid({ periodEnd: sp(2026, 12, 25, 3, 10) }), sp(2026, 12, 10), sp(2026, 12, 27));
    expect(sent).toEqual([
      { stage: 5, at: '2026-12-20T08:00' },
      { stage: 2, at: '2026-12-23T08:00' },
      // faltam menos de 12 h: sai na véspera à tarde, não às 8h do dia (já teria vencido)
      { stage: 0, at: '2026-12-24T15:15' },
    ]);
  });

  it('quem entra na janela atrasado recebe só o aviso mais urgente', () => {
    // envio ligado faltando 30 h: sai o de 2 dias, e depois o do dia
    expect(simulate(paid(), sp(2026, 12, 24, 12, 44), sp(2026, 12, 27))).toEqual([
      { stage: 2, at: '2026-12-24T12:44' },
      { stage: 0, at: '2026-12-25T08:14' },
    ]);
    // ligado no próprio dia: só o do dia
    expect(simulate(paid(), sp(2026, 12, 25, 10), sp(2026, 12, 27))).toEqual([{ stage: 0, at: '2026-12-25T10:00' }]);
    // servidor fora do ar no dia: ainda avisa até 12 h depois de vencer, depois desiste
    expect(dueReminder(paid(), sp(2026, 12, 25, 20))).toBe(0);
    expect(dueReminder(paid(), sp(2026, 12, 26, 9))).toBeNull();
  });

  it('renovar zera os avisos para o período novo', () => {
    const sub = paid();
    simulate(sub, sp(2026, 12, 10), sp(2026, 12, 24));
    expect(sub.reminders?.sent).toEqual([5, 2]);
    sub.periodEnd = sp(2027, 1, 25, 18, 44); // renovou antes de vencer
    expect(simulate(sub, sp(2026, 12, 24), sp(2027, 1, 27)).map((s) => s.stage)).toEqual([5, 2, 0]);
  });

  it('cortesia, teste e quem nunca assinou não recebem', () => {
    expect(dueReminder(paid({ courtesy: true }), sp(2026, 12, 25, 10))).toBeNull();
    expect(dueReminder(newTrial(sp(2026, 12, 20)), sp(2026, 12, 25, 10))).toBeNull();
    // passe ativo não conta: o aviso é só do período da assinatura
    expect(dueReminder({ ...newTrial(sp(2026, 12, 1)), passUntil: sp(2026, 12, 25, 18) }, sp(2026, 12, 25, 10))).toBeNull();
  });

  it('conta os dias pelo calendário de Brasília', () => {
    expect(calendarDaysLeft(END, sp(2026, 12, 25, 8))).toBe(0);
    expect(calendarDaysLeft(END, sp(2026, 12, 24, 23, 59))).toBe(1);
    expect(calendarDaysLeft(END, sp(2026, 12, 20, 18, 45))).toBe(5);
    // 00h07 de Brasília ainda é o dia anterior em UTC-3 → UTC 03h07
    expect(calendarDaysLeft(sp(2026, 12, 27, 0, 7), sp(2026, 12, 26, 12, 7))).toBe(1);
  });

  it('texto do e-mail: data em Brasília, link do plano e nada de termos proibidos', () => {
    const mail = (now: number, over: Partial<Subscription> = {}) => reminderEmail({ name: 'Canal <b>Teste</b>', sub: paid(over), now, webUrl: 'https://site.exemplo' });
    const five = mail(sp(2026, 12, 20, 18, 45));
    expect(five.subject).toBe('Sua assinatura do Clipei Live vence em 5 dias');
    expect(five.text).toContain('plano Completo mensal');
    expect(five.text).toContain('25/12/2026 às 18h44 (horário de Brasília)');
    expect(five.text).toContain('https://site.exemplo/app/plano');
    expect(five.text).toContain('https://site.exemplo/app/conta');
    // o nome do canal vem de fora: não pode virar HTML
    expect(five.html).toContain('Canal &lt;b&gt;Teste&lt;/b&gt;');
    expect(five.html).not.toContain('<b>Teste</b>');

    expect(mail(sp(2026, 12, 23, 18, 45)).subject).toBe('Sua assinatura do Clipei Live vence em 2 dias');
    expect(mail(sp(2026, 12, 24, 12)).subject).toBe('Sua assinatura do Clipei Live vence amanhã');
    expect(mail(sp(2026, 12, 25, 8)).subject).toBe('Sua assinatura do Clipei Live vence hoje');
    const late = mail(sp(2026, 12, 25, 20));
    expect(late.subject).toBe('Sua assinatura do Clipei Live venceu');
    expect(late.text).toContain('voltou ao plano Grátis');
    expect(mail(sp(2026, 12, 20, 19), { plan: 'essencial', cycle: 'yearly' }).text).toContain('plano Essencial anual');

    for (const m of [five, late]) expect(`${m.subject}\n${m.text}\n${m.html}`.toLowerCase()).not.toMatch(/jogo|aposta|bet|cassino|sorte\b/);
  });
});
