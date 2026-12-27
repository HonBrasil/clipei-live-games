import {
  cleanPartnerCode,
  PARTNER_LINK_DAYS,
  PARTNER_REWARD_DAYS,
  subscriptionStatus,
  type AdminPartner,
  type BillingCycle,
  type PartnerSale,
  type PartnerView,
  type PlanId,
  type ReferralView,
} from '@clipei/shared';
import { config } from './config.ts';
import { store, type StoredChannel } from './store.ts';

/**
 * Parceiros: só entra quem a Clipei convida (Admin). Quem assina pelo link do parceiro tem
 * desconto no primeiro pagamento, e o parceiro ganha dias do Completo por pessoa.
 */

const DAY = 86_400_000;
const LINK_MS = PARTNER_LINK_DAYS * DAY;
const REWARD_MS = PARTNER_REWARD_DAYS * DAY;

export const partnerLink = (code: string) => `${config.webUrl}/p/${code}`;

/** Canal do parceiro ativo com esse código. */
export function partnerByCode(raw: unknown): StoredChannel | null {
  const code = cleanPartnerCode(raw);
  const ch = code ? store.getChannelByPartnerCode(code) : null;
  return ch?.partner?.active ? ch : null;
}

/** Convida (ou reativa) um parceiro. Sem código, usa o nome do canal (sem "_": o QR code fica menor e o código, mais fácil de digitar). */
export function invite(channelId: string, rawCode?: unknown, now = Date.now()): { ok: true; code: string } | { ok: false; error: string } {
  const ch = store.getChannel(channelId);
  if (!ch) return { ok: false, error: 'Canal não encontrado' };
  const typed = String(rawCode ?? '').trim();
  const code = cleanPartnerCode(typed || ch.partner?.code || ch.login.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20));
  if (!code) return { ok: false, error: 'O código precisa ter de 3 a 20 letras, números ou _.' };
  const owner = store.getChannelByPartnerCode(code);
  if (owner && owner.id !== channelId) return { ok: false, error: `O código "${code}" já é de ${owner.displayName}.` };
  store.updatePartner(channelId, { code, active: true, ...(ch.partner?.active ? {} : { invitedAt: now }) });
  return { ok: true, code };
}

/** Conta de admin entra como parceira sozinha, já com as regras aceitas. Se ela encerrar a própria parceria, fica encerrada. */
export function enrollAdmin(channelId: string, now = Date.now()) {
  const ch = store.getChannel(channelId);
  if (!ch || ch.partner || !invite(channelId, undefined, now).ok) return;
  accept(channelId, now);
}

/** Encerra a parceria: a aba some e o link para de dar desconto. O histórico fica. */
export function remove(channelId: string) {
  if (!store.getChannel(channelId)?.partner) return false;
  store.updatePartner(channelId, { active: false });
  return true;
}

/** Aceite das regras da parceria. */
export function accept(channelId: string, now = Date.now()) {
  const p = store.getChannel(channelId)?.partner;
  if (!p?.active) return false;
  if (!p.acceptedAt) store.updatePartner(channelId, { acceptedAt: now });
  return true;
}

export function countClick(partner: StoredChannel) {
  store.updatePartner(partner.id, { clicks: (partner.partner?.clicks ?? 0) + 1 });
}

export type ReferProblem = 'self' | 'paid' | 'invalid';

/** Por que esta conta não pode usar a indicação deste parceiro (null = pode). */
export function referProblem(channelId: string, partner: StoredChannel | null): ReferProblem | null {
  if (!partner) return 'invalid';
  const ch = store.getChannel(channelId);
  if (!ch) return 'invalid';
  if (ch.id === partner.id || (!!ch.contact?.email && ch.contact.email === partner.contact?.email)) return 'self';
  if (store.subscription(channelId)?.since != null) return 'paid';
  return null;
}

/** Liga a conta ao parceiro. Vale o último link usado. */
export function refer(channelId: string, partner: StoredChannel | null, at = Date.now()): ReferProblem | null {
  const problem = referProblem(channelId, partner);
  if (problem || !partner) return problem;
  const cur = store.subscription(channelId)?.referral;
  if (cur && cur.at >= at) return null;
  store.updateSubscription(channelId, { referral: { partnerId: partner.id, at } });
  return null;
}

/** Indicação que dá desconto agora: dentro do prazo, parceiro ativo e conta que ainda não pagou. */
export function activeReferral(channelId: string, now = Date.now()): ReferralView | null {
  const ref = store.subscription(channelId)?.referral;
  if (!ref || ref.at + LINK_MS <= now) return null;
  const partner = store.getChannel(ref.partnerId);
  if (!partner?.partner?.active || referProblem(channelId, partner)) return null;
  return { code: partner.partner.code, name: partner.displayName, expiresAt: ref.at + LINK_MS };
}

/** Dá os dias ao parceiro: no período, se ele já paga o Completo; senão, como passe do Completo. */
function grant(partnerId: string, now: number): PartnerSale['into'] | null {
  const sub = store.subscription(partnerId);
  if (!sub) return null;
  const status = subscriptionStatus(sub, now);
  if (status === 'active' && (sub.courtesy || (sub.plan ?? 'completo') === 'completo')) {
    store.updateSubscription(partnerId, { periodEnd: sub.periodEnd! + REWARD_MS });
    return 'period';
  }
  // no teste, os dias começam a contar quando ele acaba
  const from = Math.max(now, sub.passUntil ?? 0, status === 'trial' ? sub.trialEndsAt : 0);
  store.updateSubscription(partnerId, { passUntil: from + REWARD_MS });
  return 'pass';
}

/**
 * Conta a venda para quem indicou `buyerId` e entrega os dias. Uma vez por pessoa.
 * Devolve o id do parceiro que ganhou (para atualizar o painel dele).
 */
export function creditSale(buyerId: string, sale: { plan: PlanId; cycle: BillingCycle; paymentId: string | null }, now = Date.now()): string | null {
  const ref = store.subscription(buyerId)?.referral;
  const partner = ref && store.getChannel(ref.partnerId);
  if (!partner?.partner || partner.id === buyerId) return null;
  if (partner.partner.sales.some((s) => s.channelId === buyerId)) return null;
  const into = grant(partner.id, now);
  if (!into) return null;
  store.updatePartner(partner.id, {
    sales: [{ channelId: buyerId, at: now, plan: sale.plan, cycle: sale.cycle, days: PARTNER_REWARD_DAYS, into, paymentId: sale.paymentId, status: 'approved' }, ...partner.partner.sales],
  });
  return partner.id;
}

/** Pagamento devolvido: tira os dias que a venda tinha dado. */
export function refundSale(paymentId: string): string | null {
  for (const ch of store.listChannels()) {
    const sale = ch.partner?.sales.find((s) => s.paymentId === paymentId && s.status === 'approved');
    if (!sale) continue;
    const sub = store.subscription(ch.id)!;
    const back = sale.days * DAY;
    if (sale.into === 'period' && sub.periodEnd) store.updateSubscription(ch.id, { periodEnd: sub.periodEnd - back });
    if (sale.into === 'pass' && sub.passUntil) store.updateSubscription(ch.id, { passUntil: sub.passUntil - back });
    store.updatePartner(ch.id, { sales: ch.partner!.sales.map((s) => (s === sale ? { ...s, status: 'refunded' as const } : s)) });
    return ch.id;
  }
  return null;
}

const signups = (partnerId: string) => store.listChannels().filter((c) => c.subscription?.referral?.partnerId === partnerId).length;
const daysEarned = (sales: PartnerSale[]) => sales.reduce((n, s) => n + (s.status === 'approved' ? s.days : 0), 0);

export function view(channelId: string): PartnerView | null {
  const ch = store.getChannel(channelId);
  const p = ch?.partner;
  if (!ch || !p?.active) return null;
  return {
    code: p.code,
    link: partnerLink(p.code),
    name: ch.displayName,
    acceptedAt: p.acceptedAt,
    clicks: p.clicks,
    signups: signups(ch.id),
    // sem dizer quem assinou
    sales: p.sales.map(({ at, plan, cycle, days, status }) => ({ at, plan, cycle, days, status })),
    daysEarned: daysEarned(p.sales),
  };
}

export function adminList(): AdminPartner[] {
  return store
    .listChannels()
    .filter((c) => c.partner)
    .map((c) => ({
      channelId: c.id,
      name: c.displayName,
      login: c.login,
      code: c.partner!.code,
      active: c.partner!.active,
      invitedAt: c.partner!.invitedAt,
      acceptedAt: c.partner!.acceptedAt,
      clicks: c.partner!.clicks,
      signups: signups(c.id),
      sales: c.partner!.sales.map((s) => ({ ...s, name: store.getChannel(s.channelId)?.displayName ?? 'conta excluída' })),
      daysEarned: daysEarned(c.partner!.sales),
    }))
    .sort((a, b) => Number(b.active) - Number(a.active) || b.sales.length - a.sales.length || b.invitedAt - a.invitedAt);
}
