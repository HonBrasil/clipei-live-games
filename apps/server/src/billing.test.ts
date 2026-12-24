import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { accessTier, addMonths, billingView, newTrial, offerPrice, subscriptionStatus, tierCan } from '@clipei/shared';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'clipei-billing-'));
let billing: typeof import('./billing.ts');
let store: (typeof import('./store.ts'))['store'];
const DAY = 86_400_000;

beforeAll(async () => {
  ({ store } = await import('./store.ts'));
  billing = await import('./billing.ts');
});

const mk = (id: string) => store.upsertChannel({ id, login: id, displayName: id } as never);

describe('planos', () => {
  it('preços com e sem desconto de Fundador', () => {
    expect(offerPrice('monthly')).toBe(39.9);
    expect(offerPrice('monthly', true)).toBe(31.92);
    expect(offerPrice('yearly', true)).toBe(319.2);
    expect(offerPrice('monthly', false, 'essencial')).toBe(24.9);
    expect(offerPrice('yearly', false, 'essencial')).toBe(249);
    // preço antigo de quem já assinava
    expect(offerPrice('monthly', false, 'completo', true)).toBe(29.9);
    expect(offerPrice('monthly', true, 'completo', true)).toBe(23.92);
  });

  it('teste de 7 dias: liberado e depois expira', () => {
    const now = Date.UTC(2026, 10, 24);
    const t = newTrial(now);
    expect(subscriptionStatus(t, now + 6 * DAY)).toBe('trial');
    expect(billingView(t, now + 6.5 * DAY).daysLeft).toBe(1);
    expect(subscriptionStatus(t, now + 7 * DAY + 1)).toBe('expired');
  });

  it('31 de janeiro + 1 mês cai no fim de fevereiro', () => {
    expect(new Date(addMonths(new Date(2027, 0, 31).getTime(), 1)).getDate()).toBe(28);
  });

  it('só os 10 primeiros pagantes viram Fundador; cortesia não ocupa vaga', () => {
    mk('vip');
    billing.activate('vip', 'monthly', { courtesy: true });
    expect(store.subscription('vip')!.founderNumber).toBeNull();
    for (let i = 1; i <= 11; i++) {
      mk(`c${i}`);
      billing.activate(`c${i}`, i % 2 ? 'monthly' : 'yearly');
    }
    expect(store.subscription('c1')!.founderNumber).toBe(1);
    expect(store.subscription('c10')!.founderNumber).toBe(10);
    expect(store.subscription('c11')!.founderNumber).toBeNull();
    expect(billing.founderSlotsLeft()).toBe(0);
    expect(billing.view('c3')!.price).toBe(31.92);
    expect(billing.view('c11')!.price).toBe(39.9);
  });

  it('renovar antes do fim soma ao período; expirar bloqueia mas mantém o selo', () => {
    const before = store.subscription('c1')!.periodEnd!;
    billing.activate('c1', 'monthly');
    expect(store.subscription('c1')!.periodEnd!).toBe(addMonths(before, 1));
    billing.expire('c1');
    expect(billing.entitled('c1')).toBe(false);
    expect(store.subscription('c1')!.founderNumber).toBe(1);
    billing.extendTrial('c1', 7);
    expect(billing.entitled('c1')).toBe(true);
  });
});

describe('InfinitePay', () => {
  const paid =
    (over: Record<string, unknown> = {}) =>
    async () =>
      ({ success: true, paid: true, amount: 0, paid_amount: 0, installments: 1, capture_method: 'pix', ...over }) as never;
  const ids = (orderNsu: string, t = 'tx-1') => ({ orderNsu, transactionNsu: t, slug: 'fatura1', receiptUrl: 'https://comprovante.exemplo/1' });

  it('pagamento confirmado libera o período uma vez só, no valor certo e do canal certo', async () => {
    mk('ip1');
    const product = { kind: 'plan', plan: 'completo', cycle: 'monthly' } as const;
    const cents = Math.round(billing.checkoutPrice('ip1', product) * 100);
    const ref = billing.paymentReference('ip1', product, cents);
    expect(billing.parseReference(ref)).toMatchObject({ channelId: 'ip1', product, cents, test: false });
    // valor menor que o cobrado: não libera
    expect(await billing.processPayment(ids(ref), undefined, paid({ amount: cents - 100 }))).toMatchObject({ ok: false });
    expect(billing.view('ip1')!.status).toBe('trial');
    // outro canal logado tentando confirmar: recusa
    expect(await billing.processPayment(ids(ref), 'outro', paid({ amount: cents }))).toMatchObject({ ok: false });
    // a InfinitePay diz que não foi pago: fica pendente
    expect(await billing.processPayment(ids(ref), 'ip1', paid({ amount: cents, paid: false }))).toMatchObject({ result: 'pending' });
    const out = await billing.processPayment(ids(ref), 'ip1', paid({ amount: cents, paid_amount: cents + 50, installments: 3, capture_method: 'credit_card' }));
    expect(out).toMatchObject({ ok: true, result: 'activated', channelId: 'ip1' });
    const v = billing.view('ip1')!;
    expect(v.status).toBe('active');
    expect(v.lastPayment).toMatchObject({ id: 'tx-1', amount: cents / 100, method: 'credit_card', installments: 3, status: 'approved', test: false });
    const end = v.periodEnd!;
    // webhook repetido não soma de novo (nem consulta a InfinitePay)
    expect(
      await billing.processPayment(ids(ref), undefined, async () => {
        throw new Error('não deveria consultar');
      }),
    ).toMatchObject({ result: 'already' });
    expect(billing.view('ip1')!.periodEnd).toBe(end);
    // devolução feita pelo admin desconta o mês
    expect(billing.markRefunded('ip1', 'tx-1')).toBe(true);
    expect(billing.view('ip1')!.periodEnd).toBe(addMonths(end, -1));
    expect(billing.view('ip1')!.lastPayment?.status).toBe('refunded');
  });

  it('teste do admin (R$ 1,00) libera 1 mês e fica marcado; pedidos de fora são ignorados', async () => {
    mk('ip2');
    const ref = billing.paymentReference('ip2', { kind: 'plan', plan: 'completo', cycle: 'yearly' }, billing.TEST_PRICE_CENTS, true);
    expect(await billing.processPayment(ids(ref, 'tx-2'), 'ip2', paid({ amount: 100 }))).toMatchObject({ result: 'activated' });
    expect(billing.view('ip2')!.lastPayment).toMatchObject({ test: true, cycle: 'monthly', amount: 1 });
    expect(await billing.processPayment({ orderNsu: 'pedido-123', transactionNsu: 'x', slug: 'y' })).toMatchObject({ result: 'ignored' });
    expect(await billing.processPayment({ orderNsu: ref, transactionNsu: 'a b', slug: 'y' })).toMatchObject({ ok: false });
  });

  it('pedido montado por fora não libera plano por valor menor que a tabela', async () => {
    mk('fake');
    const chan = Buffer.from('fake').toString('base64url');
    // anual do Completo "por R$ 1,00", pago de verdade na InfinitePay: recusa e nem consulta
    const cheap = ['clipei', chan, 'cy', '100', 'p', 'abcdef0123'].join('.');
    const never = async () => {
      throw new Error('não deveria consultar');
    };
    expect(await billing.processPayment(ids(cheap, 'tx-f1'), undefined, never)).toMatchObject({ ok: false });
    // teste do admin sem assinatura: recusa
    const fakeTest = ['clipei', chan, 'cm', '100', 't', 'abcdef0123'].join('.');
    expect(await billing.processPayment(ids(fakeTest, 'tx-f2'), undefined, never)).toMatchObject({ ok: false });
    // assinatura adulterada (mesmo formato, valor trocado): cai na regra de pedido sem assinatura
    const good = billing.paymentReference('fake', { kind: 'plan', plan: 'completo', cycle: 'yearly' }, 31920);
    const forged = good.replace('.31920.', '.100.');
    expect(billing.parseReference(good)?.signed).toBe(true);
    expect(billing.parseReference(forged)?.signed).toBe(false);
    expect(await billing.processPayment(ids(forged, 'tx-f3'), undefined, never)).toMatchObject({ ok: false });
    expect(billing.view('fake')!.status).toBe('trial');
    // link antigo (sem assinatura) no preço de tabela continua valendo
    const old = ['clipei', chan, 'cm', '3192', 'p', 'abcdef0123'].join('.');
    expect(await billing.processPayment(ids(old, 'tx-f4'), undefined, paid({ amount: 3192 }))).toMatchObject({ result: 'activated' });
  });

  it('acha a URL do link nos formatos de resposta conhecidos', async () => {
    const { pickUrl } = await import('./infinitepay.ts');
    expect(pickUrl({ url: 'https://checkout.infinitepay.io/x' })).toBe('https://checkout.infinitepay.io/x');
    expect(pickUrl({ data: { link: 'https://checkout.infinitepay.io/y' } })).toBe('https://checkout.infinitepay.io/y');
    expect(pickUrl({ ok: true })).toBeNull();
  });
});

describe('Grátis, Essencial, Completo e passes', () => {
  const paid = (amount: number) => async () => ({ success: true, paid: true, amount, paid_amount: amount, installments: 1, capture_method: 'pix' }) as never;
  const DAY2 = 86_400_000;

  it('o que cada plano libera', () => {
    expect(tierCan('gratis', [], 'boss')).toBe(true);
    expect(tierCan('gratis', [], 'fishing')).toBe(true);
    expect(tierCan('gratis', [], 'race')).toBe(false);
    expect(tierCan('gratis', [], 'expedition')).toBe(false);
    expect(tierCan('essencial', ['race', 'duel', 'termo'], 'duel')).toBe(true);
    expect(tierCan('essencial', ['race', 'duel', 'termo'], 'boss')).toBe(false);
    expect(tierCan('essencial', [], 'expedition')).toBe(true);
    expect(tierCan('essencial', ['race'], 'loop')).toBe(false);
    expect(tierCan('essencial', ['race'], 'curses')).toBe(false);
    expect(tierCan('completo', [], 'loop')).toBe(true);
  });

  it('teste vale o Completo; acabou o teste, cai no Grátis (não bloqueia tudo)', () => {
    const now = Date.UTC(2026, 11, 10);
    const t = newTrial(now);
    expect(accessTier(t, now + DAY2)).toBe('completo');
    expect(accessTier(t, now + 8 * DAY2)).toBe('gratis');
  });

  it('quem já pagava mantém o preço antigo; quem nunca pagou não', () => {
    mk('old1');
    store.updateSubscription('old1', { v: undefined, periodEnd: Date.now() + 10 * DAY2, since: Date.now() - 30 * DAY2, cycle: 'monthly' });
    mk('old2');
    store.updateSubscription('old2', { v: undefined });
    billing.migrateSubscriptions();
    expect(store.subscription('old1')!.priceLock).toBe('v1');
    expect(store.subscription('old2')!.priceLock ?? null).toBeNull();
    expect(billing.checkoutPrice('old1', { kind: 'plan', plan: 'completo', cycle: 'monthly' })).toBeLessThan(30);
    expect(billing.view('old1')!.legacy).toBe(true);
    // rodar de novo não muda nada
    store.updateSubscription('old2', { periodEnd: Date.now() + DAY2, since: Date.now() });
    billing.migrateSubscriptions();
    expect(store.subscription('old2')!.priceLock ?? null).toBeNull();
  });

  it('Essencial: compra, escolha dos 3 minigames e trava de 30 dias para trocar', async () => {
    mk('ess');
    expect(billing.setPicks('ess', ['race', 'duel', 'termo', 'kite'])).toMatchObject({ ok: false });
    expect(billing.setPicks('ess', ['race', 'duel', 'nada'])).toMatchObject({ ok: true });
    expect(store.subscription('ess')!.picks).toEqual(['race', 'duel']);
    const product = { kind: 'plan', plan: 'essencial', cycle: 'monthly' } as const;
    const cents = Math.round(billing.checkoutPrice('ess', product) * 100);
    const ref = billing.paymentReference('ess', product, cents);
    expect(await billing.processPayment({ orderNsu: ref, transactionNsu: 'tx-ess', slug: 's' }, 'ess', paid(cents))).toMatchObject({ result: 'activated' });
    expect(billing.access('ess').tier).toBe('essencial');
    expect(billing.view('ess')!.lastPayment).toMatchObject({ plan: 'essencial' });
    // completar a escolha é livre
    expect(billing.setPicks('ess', ['race', 'duel', 'termo'])).toMatchObject({ ok: true });
    expect(billing.view('ess')!.picksLockedUntil).not.toBeNull();
    // trocar logo depois: travado
    expect(billing.setPicks('ess', ['race', 'duel', 'kite'])).toMatchObject({ ok: false });
    // 31 dias depois pode
    expect(billing.setPicks('ess', ['race', 'duel', 'kite'], Date.now() + 31 * DAY2)).toMatchObject({ ok: true });
  });

  it('subir do Essencial para o Completo converte os dias que sobraram pelo valor', () => {
    mk('up');
    const now = Date.UTC(2026, 11, 10);
    store.updateSubscription('up', { plan: 'essencial', cycle: 'monthly', periodEnd: now + 30 * DAY2, since: now - DAY2, priceLock: null });
    billing.activate('up', 'monthly', { plan: 'completo' }, now);
    const sub = store.subscription('up')!;
    expect(sub.plan).toBe('completo');
    // 30 dias de Essencial (24,90) viram ~18,7 dias de Completo (39,90), mais 1 mês
    const extra = (sub.periodEnd! - addMonths(now, 1)) / DAY2;
    expect(extra).toBeGreaterThan(18);
    expect(extra).toBeLessThan(19.5);
  });

  it('passe libera o Completo por 24h ou 7 dias e soma; devolução desconta', async () => {
    mk('pass');
    store.updateSubscription('pass', { trialEndsAt: Date.now() - 1 });
    expect(billing.access('pass').tier).toBe('gratis');
    const p1 = { kind: 'pass', pass: 'pass24h' } as const;
    expect(billing.checkoutPrice('pass', p1)).toBe(9.9);
    const ref = billing.paymentReference('pass', p1, 990);
    expect(billing.parseReference(ref)?.product).toEqual(p1);
    await billing.processPayment({ orderNsu: ref, transactionNsu: 'tx-p1', slug: 's' }, 'pass', paid(990));
    expect(billing.access('pass').tier).toBe('completo');
    const until = store.subscription('pass')!.passUntil!;
    billing.activatePass('pass', 'pass7d');
    expect(store.subscription('pass')!.passUntil).toBe(until + 168 * 3_600_000);
    expect(billing.markRefunded('pass', 'tx-p1')).toBe(true);
    expect(store.subscription('pass')!.passUntil).toBe(until + 144 * 3_600_000);
  });

  it('quem escolheu antes de assinar não troca logo depois', () => {
    mk('pre');
    billing.setPicks('pre', ['race', 'duel', 'termo']);
    billing.activate('pre', 'monthly', { plan: 'essencial' });
    expect(billing.setPicks('pre', ['race', 'duel', 'kite'])).toMatchObject({ ok: false });
    // renovar não reinicia a trava
    const at = store.subscription('pre')!.picksAt;
    billing.activate('pre', 'monthly', { plan: 'essencial' }, Date.now() + 5 * DAY2);
    expect(store.subscription('pre')!.picksAt).toBe(at);
  });

  it('links antigos (m/y) continuam valendo como Completo', () => {
    const ref = ['clipei', Buffer.from('x').toString('base64url'), 'y', '29900', 'p', 'abc'].join('.');
    expect(billing.parseReference(ref)?.product).toEqual({ kind: 'plan', plan: 'completo', cycle: 'yearly' });
  });
});
