import { offerPrice, PASSES, planOffer, TIER_INFO, TRIAL_DAYS, type BillingCycle, type BillingView, type PassId, type PaymentRecord, type PlanId } from '@clipei/shared';

/**
 * Pixel da Meta: mede quais anúncios trazem cadastros e assinaturas.
 *
 * - Só carrega no site de produção e só depois que a pessoa aceita os cookies de medição.
 * - Só mede as páginas de venda. Nunca roda nas páginas do público (loja, pesca, ranking) nem no overlay.
 * - Não manda nome, e-mail, canal nem número do pedido: só o que foi comprado e o valor.
 *
 * Eventos: PageView, CompleteRegistration (conta nova), InitiateCheckout (clicou em assinar),
 * Purchase (todo pagamento aprovado) e Subscribe (primeira assinatura da conta).
 */
const PIXEL_ID = '1786649946463029';
const SITE_HOST = 'games.clipeistudiodigital.com.br';

const CONSENT_KEY = 'clipei_cookies_medicao';
const CHECKOUT_KEY = 'clipei_px_checkout';
const ACCOUNT_KEY = 'clipei_px_conta';
const DAY = 86_400_000;
/** Conta criada há menos que isso conta como cadastro novo. */
const NEW_ACCOUNT_MS = 30 * 60_000;
/** Quem paga e fecha a aba é contado quando volta ao painel, até este prazo. */
const CHECKOUT_TTL = 3 * DAY;

type Params = Record<string, string | number | string[]>;
interface Fbq {
  (...args: unknown[]): void;
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[][];
  push: Fbq;
  loaded: boolean;
  version: string;
  disablePushState: boolean;
  allowDuplicatePageViews: boolean;
}
type PixelWindow = Window & { fbq?: Fbq; _fbq?: Fbq };

export const pixelEnabled = () => typeof location !== 'undefined' && location.hostname === SITE_HOST;

// ─── Armazenamento (pode estar bloqueado no navegador) ───────

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* sem armazenamento: a escolha vale só até recarregar */
  }
}

// ─── Consentimento ───────────────────────────────────────────

export type Consent = 'sim' | 'nao' | null;
let consent: Consent | undefined;
const listeners = new Set<() => void>();

export function getConsent(): Consent {
  if (consent === undefined) {
    const saved = read(CONSENT_KEY);
    consent = saved === 'sim' || saved === 'nao' ? saved : null;
  }
  return consent;
}

export function onConsent(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function setConsent(value: 'sim' | 'nao') {
  consent = value;
  write(CONSENT_KEY, value);
  const w = window as PixelWindow;
  if (value === 'sim') w.fbq?.('consent', 'grant');
  else {
    w.fbq?.('consent', 'revoke');
    write(CHECKOUT_KEY, null);
    write(ACCOUNT_KEY, null);
    clearMetaCookies();
  }
  for (const fn of listeners) fn();
}

/** Apaga os cookies que o Pixel criou (ele usa o domínio mais alto que consegue). */
function clearMetaCookies() {
  const parts = location.hostname.split('.');
  for (const name of ['_fbp', '_fbc']) {
    document.cookie = `${name}=; path=/; max-age=0`;
    for (let i = 0; i < parts.length - 1; i++) document.cookie = `${name}=; path=/; max-age=0; domain=.${parts.slice(i).join('.')}`;
  }
}

// ─── Pixel ───────────────────────────────────────────────────

/** Código-base da Meta (fila + script), com os envios automáticos desligados. */
function load(): Fbq {
  const w = window as PixelWindow;
  if (w.fbq) return w.fbq;
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  } as Fbq;
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = '2.0';
  fbq.queue = [];
  // as páginas são contadas aqui (trackPage): o Pixel não pode contar sozinho cada troca de tela do painel
  fbq.disablePushState = true;
  fbq.allowDuplicatePageViews = true;
  w.fbq = fbq;
  w._fbq ??= fbq;
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(s);
  // sem captura automática de cliques, textos de botões e formulários
  fbq('set', 'autoConfig', 'false', PIXEL_ID);
  fbq('init', PIXEL_ID);
  return fbq;
}

function track(event: string, params?: Params) {
  if (!pixelEnabled() || getConsent() !== 'sim') return false;
  if (params) load()('track', event, params);
  else load()('track', event);
  return true;
}

/** Páginas de venda: as únicas que o Pixel conta. */
export function isFunnelPage(pathname: string) {
  return pathname === '/' || pathname === '/entrar' || pathname === '/app/plano' || /^\/p\/[^/]+$/.test(pathname);
}

/** A volta do pagamento traz o número do pedido no endereço, e o Pixel manda o endereço da página para a Meta. */
export function hasPaymentData(search: string) {
  const q = new URLSearchParams(search);
  return ['pagamento', 'order_nsu', 'transaction_nsu', 'slug', 'receipt_url'].some((k) => q.has(k));
}

export function trackPage(pathname: string, search: string) {
  if (isFunnelPage(pathname) && !hasPaymentData(search)) track('PageView');
}

// ─── Cadastro ────────────────────────────────────────────────

/** A conta acabou de ser criada? (o teste grátis começa junto com ela) */
export function isNewAccount(b: Pick<BillingView, 'status' | 'trialEndsAt'>, serverNow: number) {
  const age = TRIAL_DAYS * DAY - (b.trialEndsAt - serverNow);
  return b.status === 'trial' && age > -60_000 && age < NEW_ACCOUNT_MS;
}

export function trackAccount(channelId: string, b: BillingView, serverNow: number) {
  if (!isNewAccount(b, serverNow) || read(ACCOUNT_KEY) === channelId) return;
  if (track('CompleteRegistration')) write(ACCOUNT_KEY, channelId);
}

// ─── Pagamento ───────────────────────────────────────────────

export type CheckoutItem = { plan: PlanId; cycle: BillingCycle } | { pass: PassId };

export function itemName(item: CheckoutItem) {
  return 'pass' in item ? PASSES[item.pass].name : `${TIER_INFO[item.plan].name} ${planOffer(item.cycle).name.toLowerCase()}`;
}

export interface PendingCheckout {
  channelId: string;
  /** último pagamento que a conta já tinha ao abrir o checkout */
  lastPaymentId: string | null;
  /** a conta ainda não tinha pago nenhum plano */
  first: boolean;
  at: number;
}

export function pendingCheckout(channelId: string, b: Pick<BillingView, 'lastPayment' | 'periodEnd' | 'courtesy'>, now = Date.now()): PendingCheckout {
  return { channelId, lastPaymentId: b.lastPayment?.id ?? null, first: !b.periodEnd || b.courtesy, at: now };
}

/** Clicou em assinar ou comprar um passe. Guarda o pedido para reconhecer o pagamento na volta. */
export function trackCheckout(channelId: string, b: BillingView, item: CheckoutItem, opts: { founder: boolean; partner: boolean }) {
  const value = 'pass' in item ? PASSES[item.pass].price : offerPrice(item.cycle, opts.founder, item.plan, b.legacy && item.plan === 'completo', opts.partner);
  if (track('InitiateCheckout', { value, currency: 'BRL', content_name: itemName(item) })) write(CHECKOUT_KEY, JSON.stringify(pendingCheckout(channelId, b)));
}

/**
 * O pagamento aprovado que nasceu do checkout aberto neste navegador (null = nada a contar).
 * Só o navegador que abriu o checkout conta, e uma vez só: abrir o painel em outro aparelho não repete a venda.
 */
export function paidCheckout(p: PendingCheckout | null, channelId: string, b: Pick<BillingView, 'lastPayment'>, now = Date.now()): PaymentRecord | null {
  const pay = b.lastPayment;
  if (!p || !pay || p.channelId !== channelId || now - p.at > CHECKOUT_TTL) return null;
  return pay.id !== p.lastPaymentId && pay.status === 'approved' && !pay.test ? pay : null;
}

/** Eventos de um pagamento: Purchase sempre; Subscribe só na primeira assinatura da conta. */
export function paymentEvents(pay: PaymentRecord, first: boolean): [string, Params][] {
  const item: CheckoutItem = pay.pass ? { pass: pay.pass } : { plan: pay.plan ?? 'completo', cycle: pay.cycle };
  const base = { value: pay.amount, currency: 'BRL', content_name: itemName(item) };
  const events: [string, Params][] = [['Purchase', { ...base, content_category: pay.pass ? 'passe' : first ? 'assinatura' : 'renovacao' }]];
  if (!pay.pass && first) events.push(['Subscribe', base]);
  return events;
}

export function trackPayment(channelId: string, b: BillingView) {
  let pending: PendingCheckout | null = null;
  try {
    pending = JSON.parse(read(CHECKOUT_KEY) ?? 'null') as PendingCheckout | null;
  } catch {
    write(CHECKOUT_KEY, null);
  }
  const pay = paidCheckout(pending, channelId, b);
  if (!pay || !pixelEnabled() || getConsent() !== 'sim') return;
  write(CHECKOUT_KEY, null);
  for (const [event, params] of paymentEvents(pay, pending!.first)) track(event, params);
}
