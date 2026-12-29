import { FUNNEL_KEEP_DAYS, FUNNEL_SOURCES, FUNNEL_STEPS, visitSource, type FunnelDay, type FunnelSource, type FunnelStep } from '@clipei/shared';
import { store } from './store.ts';

/**
 * Contagem do site: quantas visitas, logins e contas por dia, e de onde vieram.
 * Só soma totais. Não usa cookie e não guarda IP, navegador nem conta de ninguém,
 * por isso não depende do aviso de cookies (que é do Pixel da Meta).
 */

/** Robôs (inclusive os da Meta, que abrem todo link de anúncio) não contam. */
const BOT = /bot\b|crawl|spider|slurp|preview|headless|lighthouse|meta-external|meta-webindexer|facebookexternalhit|facebookcatalog|curl|python|axios|node-fetch/i;

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
export const funnelDay = (now: number) => dayFmt.format(now);

export const isFunnelStep = (v: unknown): v is FunnelStep => FUNNEL_STEPS.includes(v as FunnelStep);
const isSource = (v: unknown): v is FunnelSource => FUNNEL_SOURCES.includes(v as FunnelSource);

/** Origem informada pelo site (que viu o endereço da primeira página) ou, sem ela, a do navegador. */
export const sourceOf = (hint: unknown, ua: string): FunnelSource => (isSource(hint) ? hint : visitSource(ua));

export function count(step: FunnelStep, source: FunnelSource, ua: string, now = Date.now()): boolean {
  if (!ua || BOT.test(ua)) return false;
  const day = funnelDay(now);
  const counts = structuredClone(store.funnel()[day] ?? {});
  const row = (counts[source] ??= {});
  row[step] = (row[step] ?? 0) + 1;
  store.setFunnel(day, counts, funnelDay(now - FUNNEL_KEEP_DAYS * 86_400_000));
  return true;
}

/** Dias com movimento, do mais recente para o mais antigo. */
export function list(): FunnelDay[] {
  return Object.entries(store.funnel())
    .map(([day, counts]) => ({ day, counts }))
    .sort((a, b) => (a.day < b.day ? 1 : -1));
}
