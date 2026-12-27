import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  accessTier,
  addMonths,
  billingView,
  ESSENCIAL_PICKS,
  FOUNDER_SLOTS,
  LOOP_GAMES,
  legacyPrice,
  offerPrice,
  PASSES,
  picksLockedUntil,
  planOffer,
  subscriptionStatus,
  TIER_INFO,
  type AccessTier,
  type BillingCycle,
  type LoopGameId,
  type PassId,
  type PaymentRecord,
  type PlanId,
} from '@clipei/shared';
import { config } from './config.ts';
import { ipConfigured, ipCreateLink, ipPaymentCheck, type IpPaymentCheck, type IpPaymentRef } from './infinitepay.ts';
import { activeReferral, creditSale } from './partners.ts';
import { store } from './store.ts';

const DAY = 86_400_000;

/** Teste ativo ou assinatura em dia (sem contar passes). */
export function entitled(channelId: string, now = Date.now()) {
  const sub = store.subscription(channelId);
  return !!sub && subscriptionStatus(sub, now) !== 'expired';
}

/** O que o canal pode usar agora: plano + minigames escolhidos. */
export function access(channelId: string, now = Date.now()): { tier: AccessTier; picks: LoopGameId[] } {
  const sub = store.subscription(channelId);
  if (!sub) return { tier: 'gratis', picks: [] };
  return { tier: accessTier(sub, now), picks: sub.picks ?? [] };
}

/**
 * Planos novos (Grátis/Essencial/Completo): quem estava pagando no dia da mudança
 * continua com o preço antigo do Completo. Roda uma vez por assinatura (v = 2).
 */
export function migrateSubscriptions(now = Date.now()) {
  let n = 0;
  for (const ch of store.listChannels()) {
    const sub = ch.subscription;
    if (!sub || sub.v === 2) continue;
    const paying = !!sub.periodEnd && sub.periodEnd > now && !sub.courtesy && sub.since != null;
    store.updateSubscription(ch.id, { v: 2, ...(paying ? { priceLock: 'v1' as const, plan: 'completo' as const } : {}) });
    if (paying) n++;
  }
  return n;
}

/** Valor de 1 mês do plano atual (para converter dias numa troca de plano). */
function monthlyValue(plan: PlanId, legacy: boolean) {
  return offerPrice('monthly', false, plan, legacy);
}

export function view(channelId: string, now = Date.now()) {
  const sub = store.subscription(channelId);
  return sub ? billingView(sub, now) : null;
}

export const founderSlotsLeft = () => Math.max(0, FOUNDER_SLOTS - store.foundersUsed());

/**
 * Registra um pagamento aprovado: soma o ciclo ao período (renovar antes do fim
 * não perde dias) e entrega o selo de Fundador aos 10 primeiros pagantes.
 * Chamado pelo Admin (pagamento por fora) e pela confirmação de pagamento da InfinitePay.
 */
export function activate(channelId: string, cycle: BillingCycle, opts: { courtesy?: boolean; provider?: 'manual' | 'infinitepay'; plan?: PlanId } = {}, now = Date.now()) {
  const sub = store.subscription(channelId);
  if (!sub) return null;
  const courtesy = Boolean(opts.courtesy);
  const plan: PlanId = courtesy ? 'completo' : (opts.plan ?? 'completo');
  let founderNumber = sub.founderNumber;
  if (!courtesy && founderNumber == null && founderSlotsLeft() > 0) founderNumber = store.foundersUsed() + 1;
  let base = sub.periodEnd && sub.periodEnd > now ? sub.periodEnd : now;
  // trocou de plano no meio do período: os dias que sobraram viram dias do plano novo, pelo valor
  const current = sub.periodEnd && sub.periodEnd > now && !sub.courtesy ? (sub.plan ?? 'completo') : null;
  if (current && current !== plan) {
    const ratio = monthlyValue(current, legacyPrice(sub, now)) / monthlyValue(plan, false);
    base = now + Math.round((sub.periodEnd! - now) * ratio);
  }
  // entrou no Essencial agora: a escolha feita antes vale e a troca trava por 30 dias
  const enteringEssencial = plan === 'essencial' && !(sub.periodEnd && sub.periodEnd > now && (sub.plan ?? 'completo') === 'essencial');
  return store.updateSubscription(channelId, {
    cycle,
    plan,
    ...(enteringEssencial && (sub.picks?.length ?? 0) >= ESSENCIAL_PICKS ? { picksAt: now } : {}),
    // o preço antigo é só do Completo de quem já assinava
    priceLock: plan === 'completo' ? (sub.priceLock ?? null) : null,
    periodEnd: addMonths(base, planOffer(cycle).months),
    founderNumber,
    courtesy,
    provider: opts.provider ?? 'manual',
    since: sub.since ?? (courtesy ? null : now),
  });
}

/** Passe: libera o Completo por algumas horas (soma ao passe que ainda estiver valendo). */
export function activatePass(channelId: string, pass: PassId, now = Date.now()) {
  const sub = store.subscription(channelId);
  if (!sub) return null;
  const from = sub.passUntil && sub.passUntil > now ? sub.passUntil : now;
  return store.updateSubscription(channelId, { passUntil: from + PASSES[pass].hours * 3_600_000 });
}

/**
 * Escolhe os minigames do Essencial. Completar a escolha é livre; trocar um já escolhido
 * trava por 30 dias (só enquanto o Essencial está valendo).
 */
export function setPicks(channelId: string, raw: unknown, now = Date.now()): { ok: true } | { ok: false; error: string } {
  const sub = store.subscription(channelId);
  if (!sub) return { ok: false, error: 'Conta não encontrada' };
  const picks = [...new Set((Array.isArray(raw) ? raw : []).map(String))].filter((g): g is LoopGameId => (LOOP_GAMES as string[]).includes(g));
  if (picks.length > ESSENCIAL_PICKS) return { ok: false, error: `O Essencial tem ${ESSENCIAL_PICKS} minigames.` };
  const old = sub.picks ?? [];
  const removed = old.filter((g) => !picks.includes(g));
  const essencial = accessTier(sub, now) === 'essencial';
  const locked = picksLockedUntil(sub, now);
  if (essencial && removed.length && locked)
    return { ok: false, error: `Você poderá trocar os minigames a partir de ${new Date(locked).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.` };
  const swap = essencial && old.length >= ESSENCIAL_PICKS && removed.length > 0;
  const completed = essencial && picks.length >= ESSENCIAL_PICKS && old.length < ESSENCIAL_PICKS;
  store.updateSubscription(channelId, { picks, picksAt: swap || completed ? now : (sub.picksAt ?? null) });
  return { ok: true };
}

/** Dá mais dias de teste (suporte, parcerias). */
export function extendTrial(channelId: string, days: number, now = Date.now()) {
  const sub = store.subscription(channelId);
  if (!sub) return null;
  return store.updateSubscription(channelId, { trialEndsAt: Math.max(sub.trialEndsAt, now) + days * DAY, periodEnd: sub.periodEnd && sub.periodEnd > now ? sub.periodEnd : null });
}

/** Encerra o acesso agora (estorno, abuso). O selo de Fundador continua. */
export function expire(channelId: string, now = Date.now()) {
  const sub = store.subscription(channelId);
  if (!sub) return null;
  return store.updateSubscription(channelId, {
    trialEndsAt: Math.min(sub.trialEndsAt, now - 1),
    periodEnd: sub.periodEnd ? Math.min(sub.periodEnd, now - 1) : sub.periodEnd,
  });
}

// ─── InfinitePay ─────────────────────────────────────────────

/** Valor do pagamento de teste do admin (mínimo da InfinitePay). */
export const TEST_PRICE_CENTS = 100;

/** O que está sendo comprado. */
export type Product = { kind: 'plan'; plan: PlanId; cycle: BillingCycle } | { kind: 'pass'; pass: PassId };

const PRODUCT_CODE = { essencial: 'e', completo: 'c' } as const;

function productCode(p: Product) {
  if (p.kind === 'pass') return p.pass === 'pass7d' ? 'p7' : 'p1';
  return `${PRODUCT_CODE[p.plan]}${p.cycle === 'yearly' ? 'y' : 'm'}`;
}

function parseProduct(code: string | undefined): Product | null {
  // links antigos: "m" e "y" eram o Completo
  if (code === 'm' || code === 'y') return { kind: 'plan', plan: 'completo', cycle: code === 'y' ? 'yearly' : 'monthly' };
  if (code === 'p1' || code === 'p7') return { kind: 'pass', pass: code === 'p7' ? 'pass7d' : 'pass24h' };
  const m = /^([ec])([my])$/.exec(code ?? '');
  if (!m) return null;
  return { kind: 'plan', plan: m[1] === 'e' ? 'essencial' : 'completo', cycle: m[2] === 'y' ? 'yearly' : 'monthly' };
}

/** Assinatura curta do pedido: prova que o número saiu deste servidor (ninguém de fora monta um pedido com outro valor). */
function signReference(body: string) {
  return createHmac('sha256', config.sessionSecret).update(`pedido:${body}`).digest('hex').slice(0, 12);
}

/**
 * Número do pedido (order_nsu): clipei.<canal em base64url>.<produto>.<centavos>.<tipo>.<aleatório + assinatura>
 * Tipo: p (normal), r (com desconto de parceiro) ou t (teste do admin).
 * Produto: cm/cy (Completo), em/ey (Essencial), p1/p7 (passes). Conferido depois em /payment_check.
 * O último trecho tem 4 caracteres aleatórios e 12 de assinatura (HMAC do resto do pedido).
 */
export function paymentReference(channelId: string, product: Product, cents: number, test = false, referred = false) {
  const body = ['clipei', Buffer.from(channelId).toString('base64url'), productCode(product), String(cents), test ? 't' : referred ? 'r' : 'p', randomBytes(2).toString('hex')].join('.');
  return body + signReference(body);
}

export function parseReference(ref: string | null | undefined): { channelId: string; product: Product; cents: number; test: boolean; referred: boolean; signed: boolean } | null {
  const parts = (ref ?? '').split('.');
  if (parts.length !== 6 || parts[0] !== 'clipei') return null;
  const product = parseProduct(parts[2]);
  const cents = Number(parts[3]);
  let channelId = '';
  try {
    channelId = Buffer.from(parts[1]!, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  if (!product || !channelId || !Number.isInteger(cents) || cents < 100) return null;
  // pedidos criados por este servidor: 4 aleatórios + 12 de assinatura no fim
  const tail = parts[5]!;
  let signed = false;
  if (/^[0-9a-f]{16}$/.test(tail)) {
    const expected = Buffer.from(signReference([...parts.slice(0, 5), tail.slice(0, 4)].join('.')));
    const got = Buffer.from(tail.slice(4));
    signed = expected.length === got.length && timingSafeEqual(expected, got);
  }
  return { channelId, product, cents, test: parts[4] === 't', referred: signed && parts[4] === 'r', signed };
}

/**
 * Menor valor que a tabela aceita para o produto (com o desconto de Fundador e, se a conta tem, o preço antigo).
 * Usado para pedidos sem assinatura (links criados antes dela): abaixo disso, nunca libera.
 */
export function floorPriceCents(channelId: string, product: Product, now = Date.now()) {
  if (product.kind === 'pass') return Math.round(PASSES[product.pass].price * 100);
  const sub = store.subscription(channelId);
  return Math.round(offerPrice(product.cycle, true, product.plan, !!sub && product.plan === 'completo' && legacyPrice(sub, now)) * 100);
}

/** Preço que o canal paga agora (Fundador tem desconto; quem ainda não assinou também, enquanto houver vaga; indicado por parceiro, no primeiro pagamento; passe não tem desconto). */
export function checkoutPrice(channelId: string, product: Product, now = Date.now()) {
  if (product.kind === 'pass') return PASSES[product.pass].price;
  const sub = store.subscription(channelId);
  const founder = sub?.founderNumber != null || founderSlotsLeft() > 0;
  return offerPrice(product.cycle, founder, product.plan, !!sub && product.plan === 'completo' && legacyPrice(sub, now), !!activeReferral(channelId, now));
}

/**
 * Cria o link do checkout na InfinitePay (null = não configurada).
 * `test`: pagamento real de R$ 1,00 só para o admin conferir a integração (libera 1 mês na conta dele).
 */
export async function createCheckout(channelId: string, product: Product, test = false): Promise<{ url: string } | null> {
  if (!ipConfigured()) return null;
  const ch = store.getChannel(channelId);
  if (!ch) return null;
  const cents = test ? TEST_PRICE_CENTS : Math.round(checkoutPrice(channelId, product) * 100);
  const referred = product.kind === 'plan' && !test && !!activeReferral(channelId);
  const what =
    product.kind === 'pass'
      ? PASSES[product.pass].name
      : `Plano ${TIER_INFO[product.plan].name} ${planOffer(product.cycle).name.toLowerCase()} (${product.cycle === 'monthly' ? '1 mês' : '12 meses'})`;
  const url = await ipCreateLink({
    description: test ? 'Clipei Live Games · teste da integração (R$ 1,00)' : `Clipei Live Games · ${what} · canal ${ch.displayName}`,
    priceCents: cents,
    orderNsu: paymentReference(channelId, product, cents, test, referred),
    redirectUrl: `${config.webUrl}/app/plano?pagamento=retorno`,
  });
  return { url };
}

export type PaymentOutcome = { ok: true; result: 'activated' | 'already' | 'pending' | 'ignored'; channelId?: string; partnerId?: string | null } | { ok: false; error: string };

/**
 * Processa um pagamento (do webhook ou da volta do checkout). Sempre confere na InfinitePay
 * (/payment_check): só libera o período com o pagamento confirmado, no valor certo e com o
 * pedido da Clipei. O mesmo pagamento não soma duas vezes.
 * `onlyChannel`: na volta do checkout, só processa pagamento do próprio canal logado.
 */
export async function processPayment(
  ref: Partial<IpPaymentRef> & { receiptUrl?: string | null },
  onlyChannel?: string,
  check: (r: IpPaymentRef) => Promise<IpPaymentCheck> = ipPaymentCheck,
): Promise<PaymentOutcome> {
  const orderNsu = String(ref.orderNsu ?? '');
  const transactionNsu = String(ref.transactionNsu ?? '');
  const slug = String(ref.slug ?? '');
  const order = parseReference(orderNsu);
  if (!order) return { ok: true, result: 'ignored' };
  if (!/^[\w-]{1,80}$/.test(transactionNsu) || !/^[\w-]{1,80}$/.test(slug)) return { ok: false, error: 'pagamento incompleto' };
  if (onlyChannel && order.channelId !== onlyChannel) return { ok: false, error: 'pagamento de outro canal' };
  if (!order.signed) {
    // pedido que não saiu deste servidor (ou link de antes da assinatura): o valor escrito nele não é confiável.
    // Só vale pelo preço de tabela, e nunca como pagamento de teste.
    if (order.test) return { ok: false, error: 'pedido de teste sem assinatura' };
    const floor = floorPriceCents(order.channelId, order.product);
    if (order.cents < floor) return { ok: false, error: `pedido sem assinatura de ${order.cents} centavos, abaixo da tabela (${floor})` };
  }
  const sub = store.subscription(order.channelId);
  if (!sub) return { ok: true, result: 'ignored' };
  const payments = sub.payments ?? [];
  if (payments.some((r) => r.id === transactionNsu)) return { ok: true, result: 'already', channelId: order.channelId };

  const res = await check({ orderNsu, transactionNsu, slug });
  if (!res.success || !res.paid) return { ok: true, result: 'pending', channelId: order.channelId };
  if (Math.round(res.amount) < order.cents) return { ok: false, error: `valor ${res.amount} menor que ${order.cents} centavos` };
  // conferido: outro aviso pode ter chegado enquanto a InfinitePay respondia
  const now = store.subscription(order.channelId)!;
  if ((now.payments ?? []).some((r) => r.id === transactionNsu)) return { ok: true, result: 'already', channelId: order.channelId };

  const p = order.product;
  if (p.kind === 'pass') activatePass(order.channelId, p.pass);
  else activate(order.channelId, order.test ? 'monthly' : p.cycle, { provider: 'infinitepay', plan: p.plan });
  const rec: PaymentRecord = {
    id: transactionNsu,
    cycle: p.kind === 'plan' && !order.test ? p.cycle : 'monthly',
    ...(p.kind === 'plan' ? { plan: p.plan } : { pass: p.pass }),
    amount: order.cents / 100,
    status: 'approved',
    method: res.capture_method ?? null,
    installments: res.installments ?? 1,
    receiptUrl: ref.receiptUrl && /^https:\/\//.test(ref.receiptUrl) ? ref.receiptUrl : null,
    at: Date.now(),
    test: order.test,
  };
  store.updateSubscription(order.channelId, { payments: [rec, ...(store.subscription(order.channelId)!.payments ?? [])].slice(0, 24) });
  // pago com o desconto do parceiro: os dias dele entram agora
  const partnerId = order.referred && p.kind === 'plan' ? creditSale(order.channelId, { plan: p.plan, cycle: p.cycle, paymentId: transactionNsu }) : null;
  return { ok: true, result: 'activated', channelId: order.channelId, partnerId };
}

/** Admin devolveu um pagamento pela InfinitePay: desconta o período que ele tinha dado. */
export function markRefunded(channelId: string, paymentId: string) {
  const sub = store.subscription(channelId);
  const rec = sub?.payments?.find((r) => r.id === paymentId);
  if (!sub || !rec || rec.status !== 'approved') return false;
  const months = planOffer(rec.cycle).months;
  store.updateSubscription(channelId, {
    ...(rec.pass ? { passUntil: sub.passUntil ? sub.passUntil - PASSES[rec.pass].hours * 3_600_000 : null } : { periodEnd: sub.periodEnd ? addMonths(sub.periodEnd, -months) : sub.periodEnd }),
    payments: sub.payments!.map((r) => (r.id === paymentId ? { ...r, status: 'refunded' as const } : r)),
  });
  return true;
}

export { ipConfigured as checkoutEnabled };
