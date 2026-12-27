import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { accessTier, cleanPartnerCode, offerPrice, PARTNER_LINK_DAYS } from '@clipei/shared';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'clipei-partners-'));
let billing: typeof import('./billing.ts');
let partners: typeof import('./partners.ts');
let store: (typeof import('./store.ts'))['store'];
const DAY = 86_400_000;

beforeAll(async () => {
  ({ store } = await import('./store.ts'));
  billing = await import('./billing.ts');
  partners = await import('./partners.ts');
});

const mk = (id: string) => store.upsertChannel({ id, login: id, displayName: id } as never);
const paidCheck = (amount: number) => async () => ({ success: true, paid: true, amount, paid_amount: amount, installments: 1, capture_method: 'pix' });
const completo = { kind: 'plan', plan: 'completo', cycle: 'monthly' } as const;
/** paga o pedido que o checkout criaria agora */
async function pay(id: string, tx: string) {
  const cents = Math.round(billing.checkoutPrice(id, completo) * 100);
  const ref = billing.paymentReference(id, completo, cents, false, !!partners.activeReferral(id));
  return { cents, out: await billing.processPayment({ orderNsu: ref, transactionNsu: tx, slug: 's' }, undefined, paidCheck(cents)) };
}

describe('parceiros', () => {
  it('desconto de 15% soma com o de Fundador', () => {
    expect(offerPrice('monthly', false, 'completo', false, true)).toBe(33.92);
    expect(offerPrice('monthly', true, 'completo', false, true)).toBe(27.13);
    expect(offerPrice('yearly', false, 'completo', false, true)).toBe(339.15);
  });

  it('código: só letras, números e _', () => {
    expect(cleanPartnerCode(' @Gab_1 ')).toBe('gab_1');
    for (const bad of ['ab', 'com espaço', 'a.b.c', '<b>x</b>', 'x'.repeat(21)]) expect(cleanPartnerCode(bad)).toBeNull();
  });

  it('só entra quem foi convidado, e o código não se repete', () => {
    mk('ana');
    mk('beto');
    expect(partners.view('ana')).toBeNull();
    expect(partners.accept('ana')).toBe(false);
    expect(partners.invite('ana')).toEqual({ ok: true, code: 'ana' });
    expect(partners.invite('beto', 'ANA').ok).toBe(false);
    expect(partners.invite('beto', 'beto_live')).toEqual({ ok: true, code: 'beto_live' });
    expect(partners.partnerByCode('Ana')?.id).toBe('ana');
    mk('nome_do_canal_bem_comprido');
    expect(partners.invite('nome_do_canal_bem_comprido')).toEqual({ ok: true, code: 'nomedocanalbemcompri' });
    partners.remove('beto');
    expect(partners.partnerByCode('beto_live')).toBeNull();
    expect(partners.view('beto')).toBeNull();
  });

  it('conta de admin entra sozinha, e encerrar a própria parceria vale', () => {
    mk('chefe');
    partners.enrollAdmin('chefe');
    expect(partners.view('chefe')).toMatchObject({ code: 'chefe', acceptedAt: expect.any(Number) });
    partners.remove('chefe');
    partners.enrollAdmin('chefe');
    expect(partners.view('chefe')).toBeNull();
  });

  it('entrar de novo na conta não apaga a parceria', () => {
    mk('ana');
    expect(partners.view('ana')?.code).toBe('ana');
  });

  it('compra pelo link: desconto só no primeiro pagamento e 7 dias para o parceiro, uma vez', async () => {
    mk('cliente');
    expect(partners.refer('cliente', partners.partnerByCode('ana'))).toBeNull();
    const trialEnd = store.subscription('ana')!.trialEndsAt;
    const first = await pay('cliente', 'tx1');
    expect(first.cents).toBe(2713);
    expect(first.out).toMatchObject({ result: 'activated', partnerId: 'ana' });
    // no teste, os 7 dias entram depois do fim do teste
    expect(store.subscription('ana')!.passUntil).toBe(trialEnd + 7 * DAY);
    // aviso repetido não conta de novo
    const again = await billing.processPayment({ orderNsu: billing.paymentReference('cliente', completo, 2713, false, true), transactionNsu: 'tx1', slug: 's' }, undefined, paidCheck(2713));
    expect(again).toMatchObject({ result: 'already' });
    // renovação: preço sem o desconto do parceiro e sem dias novos
    const second = await pay('cliente', 'tx2');
    expect(second.cents).toBe(3192);
    expect(second.out).toMatchObject({ partnerId: null });
    expect(partners.view('ana')).toMatchObject({ signups: 1, daysEarned: 7, sales: [{ plan: 'completo', days: 7, status: 'approved' }] });
    expect(JSON.stringify(partners.view('ana'))).not.toContain('cliente');
  });

  it('parceiro que já paga o Completo ganha os dias no período', async () => {
    mk('caio');
    partners.invite('caio');
    billing.activate('caio', 'monthly');
    const end = store.subscription('caio')!.periodEnd!;
    mk('c2');
    partners.refer('c2', partners.partnerByCode('caio'));
    await pay('c2', 'tx3');
    expect(store.subscription('caio')!.periodEnd).toBe(end + 7 * DAY);
    // devolveu o pagamento: os dias saem
    expect(billing.markRefunded('c2', 'tx3')).toBe(true);
    expect(partners.refundSale('tx3')).toBe('caio');
    expect(partners.refundSale('tx3')).toBeNull();
    expect(store.subscription('caio')!.periodEnd).toBe(end);
    expect(partners.view('caio')).toMatchObject({ daysEarned: 0, sales: [{ status: 'refunded' }] });
  });

  it('parceiro no Grátis ou no Essencial ganha 7 dias do Completo', () => {
    const now = Date.now();
    mk('duda');
    partners.invite('duda');
    store.updateSubscription('duda', { trialEndsAt: now - DAY });
    mk('d1');
    mk('d2');
    for (const id of ['d1', 'd2']) {
      partners.refer(id, partners.partnerByCode('duda'));
      expect(partners.creditSale(id, { plan: 'essencial', cycle: 'monthly', paymentId: null }, now)).toBe('duda');
    }
    const sub = store.subscription('duda')!;
    expect(accessTier(sub, now + 13 * DAY)).toBe('completo');
    expect(accessTier(sub, now + 15 * DAY)).toBe('gratis');
  });

  it('não vale para si mesmo, para quem já pagou, depois do prazo nem com a parceria encerrada', () => {
    const ana = partners.partnerByCode('ana');
    expect(partners.refer('ana', ana)).toBe('self');
    expect(partners.refer('cliente', ana)).toBe('paid');
    mk('eva');
    partners.refer('eva', ana);
    expect(partners.activeReferral('eva')).toMatchObject({ code: 'ana' });
    expect(partners.activeReferral('eva', Date.now() + (PARTNER_LINK_DAYS + 1) * DAY)).toBeNull();
    partners.remove('ana');
    expect(partners.activeReferral('eva')).toBeNull();
    partners.invite('ana');
    // a mesma pessoa com outra conta (mesmo e-mail)
    store.setEmail('ana', 'ana@exemplo.com');
    store.setEmail('eva', 'ana@exemplo.com');
    expect(partners.activeReferral('eva')).toBeNull();
  });

  it('vale o último link usado', () => {
    mk('fabi');
    const now = Date.now();
    partners.refer('fabi', partners.partnerByCode('ana'), now);
    partners.refer('fabi', partners.partnerByCode('caio'), now + 1000);
    partners.refer('fabi', partners.partnerByCode('ana'), now); // cookie antigo não volta atrás
    expect(partners.activeReferral('fabi')?.code).toBe('caio');
  });

  it('pedido forjado com a marca de parceiro não dá dias', async () => {
    mk('golpe');
    partners.refer('golpe', partners.partnerByCode('caio'));
    const nsu = `clipei.${Buffer.from('golpe').toString('base64url')}.cm.3990.r.abcd`;
    const out = await billing.processPayment({ orderNsu: nsu, transactionNsu: 'txg', slug: 's' }, undefined, paidCheck(3990));
    expect(out).toMatchObject({ result: 'activated', partnerId: null });
  });

  it('ligar outra conta da mesma pessoa mantém a parceria e as indicações', () => {
    mk('kick:9');
    partners.invite('kick:9', 'nove');
    mk('g1');
    partners.refer('g1', partners.partnerByCode('nove'));
    mk('900');
    store.mergeInto('kick:9', '900');
    expect(partners.view('900')).toMatchObject({ code: 'nove', signups: 1 });
    expect(partners.activeReferral('g1')?.code).toBe('nove');
  });
});
