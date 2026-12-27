import { describe, expect, it } from 'vitest';
import { billingView, newTrial, type PaymentRecord } from '@clipei/shared';
import { hasPaymentData, isFunnelPage, isNewAccount, itemName, paidCheckout, paymentEvents, pendingCheckout } from './pixel.ts';

const NOW = Date.UTC(2026, 11, 27);
const DAY = 86_400_000;
const pay = (over: Partial<PaymentRecord> = {}): PaymentRecord => ({
  id: 't1',
  cycle: 'monthly',
  plan: 'completo',
  amount: 31.92,
  status: 'approved',
  method: 'pix',
  installments: 1,
  receiptUrl: null,
  at: NOW,
  test: false,
  ...over,
});

describe('páginas medidas', () => {
  it('só as de venda; nunca as do público, do admin nem as outras do painel', () => {
    for (const p of ['/', '/entrar', '/app/plano', '/p/parceiro']) expect(isFunnelPage(p)).toBe(true);
    for (const p of ['/loja/x', '/pesca/x', '/ranking/x', '/app', '/app/conta', '/app/admin/canal/1', '/privacidade']) expect(isFunnelPage(p)).toBe(false);
  });

  it('o endereço da volta do pagamento não é enviado', () => {
    expect(hasPaymentData('?pagamento=retorno&order_nsu=clipei.abc')).toBe(true);
    expect(hasPaymentData('?receipt_url=https://x')).toBe(true);
    expect(hasPaymentData('?fbclid=abc&utm_source=meta')).toBe(false);
    expect(hasPaymentData('')).toBe(false);
  });
});

describe('cadastro', () => {
  it('conta recém-criada conta; login de conta antiga não', () => {
    const b = billingView(newTrial(NOW), NOW);
    expect(isNewAccount(b, NOW + 5_000)).toBe(true);
    expect(isNewAccount(b, NOW + 2 * 3_600_000)).toBe(false);
    expect(isNewAccount(billingView(newTrial(NOW), NOW + 8 * DAY), NOW + 8 * DAY)).toBe(false);
  });
});

describe('pagamento', () => {
  const fresh = pendingCheckout('c1', { lastPayment: null, periodEnd: null, courtesy: false }, NOW);

  it('conta o pagamento aprovado depois do checkout deste navegador', () => {
    expect(paidCheckout(fresh, 'c1', { lastPayment: pay() }, NOW + 60_000)?.id).toBe('t1');
    // fechou a aba e voltou no outro dia
    expect(paidCheckout(fresh, 'c1', { lastPayment: pay() }, NOW + DAY)?.id).toBe('t1');
  });

  it('não conta sem checkout, em outra conta, pagamento antigo, teste, devolvido ou fora do prazo', () => {
    expect(paidCheckout(null, 'c1', { lastPayment: pay() }, NOW)).toBeNull();
    expect(paidCheckout(fresh, 'c1', { lastPayment: null }, NOW)).toBeNull();
    expect(paidCheckout(fresh, 'c2', { lastPayment: pay() }, NOW)).toBeNull();
    expect(paidCheckout(pendingCheckout('c1', { lastPayment: pay(), periodEnd: NOW, courtesy: false }, NOW), 'c1', { lastPayment: pay() }, NOW)).toBeNull();
    expect(paidCheckout(fresh, 'c1', { lastPayment: pay({ test: true }) }, NOW)).toBeNull();
    expect(paidCheckout(fresh, 'c1', { lastPayment: pay({ status: 'refunded' }) }, NOW)).toBeNull();
    expect(paidCheckout(fresh, 'c1', { lastPayment: pay() }, NOW + 4 * DAY)).toBeNull();
  });

  it('primeira assinatura = Purchase + Subscribe; renovação e passe = só Purchase', () => {
    expect(fresh.first).toBe(true);
    expect(pendingCheckout('c1', { lastPayment: null, periodEnd: NOW, courtesy: true }, NOW).first).toBe(true);
    expect(pendingCheckout('c1', { lastPayment: pay(), periodEnd: NOW, courtesy: false }, NOW).first).toBe(false);

    const first = paymentEvents(pay(), true);
    expect(first.map(([e]) => e)).toEqual(['Purchase', 'Subscribe']);
    expect(first[0]![1]).toEqual({ value: 31.92, currency: 'BRL', content_name: 'Completo mensal', content_category: 'assinatura' });
    expect(paymentEvents(pay({ cycle: 'yearly', plan: 'essencial' }), false)).toEqual([
      ['Purchase', { value: 31.92, currency: 'BRL', content_name: 'Essencial anual', content_category: 'renovacao' }],
    ]);
    expect(paymentEvents(pay({ pass: 'pass24h', plan: undefined, amount: 9.9 }), true).map(([e]) => e)).toEqual(['Purchase']);
    expect(itemName({ pass: 'pass7d' })).toBe('Passe de 7 dias');
  });
});
