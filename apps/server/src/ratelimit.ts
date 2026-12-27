/**
 * Limite de requisições (janela fixa de 1 minuto, na memória do servidor).
 *
 * Dois contadores por requisição:
 *  - "quem": a conta logada (cookie assinado) ou, sem login, o IP informado pela Vercel;
 *  - "origem": o IP que de fato conectou na Railway (X-Real-IP). O IP informado pode ser
 *    inventado por quem chama o servidor direto, então este segundo teto segura esse caso.
 *
 * Webhooks da Kick (uma chamada por mensagem de chat) e o /api/health ficam de fora.
 */

export interface Rule {
  /** nome do grupo (entra na chave do contador) */
  name: string;
  /** requisições por minuto para cada conta ou IP */
  perMinute: number;
}

/**
 * Teto por IP de origem (todas as rotas somadas). O tráfego do site chega pelos poucos IPs da
 * Vercel, então este número vale para o site inteiro: 100 requisições por segundo, bem acima
 * do uso atual. Rever quando houver centenas de painéis abertos ao mesmo tempo.
 */
export const ORIGIN_PER_MINUTE = 6000;
const WINDOW_MS = 60_000;

/** Regra da rota, ou null para não limitar. `logged` = veio com cookie de login válido. */
export function ruleFor(method: string, path: string, logged: boolean): Rule | null {
  if (path === '/api/health' || path === '/api/webhooks/kick') return null;
  if (!path.startsWith('/api/') && path !== '/ws') return null; // arquivos do site
  if (path === '/api/webhooks/infinitepay') return { name: 'webhook-pagamento', perMinute: 60 };
  if (path === '/ws') return { name: 'ws', perMinute: 240 };
  if (path === '/api/billing/checkout') return { name: 'checkout', perMinute: 10 };
  if (path === '/api/billing/referral') return { name: 'codigo-parceiro', perMinute: 10 };
  if (/^\/api\/public\/partner\/[^/]+\/visit$/.test(path)) return { name: 'visita-parceiro', perMinute: 20 };
  if (path === '/api/billing/confirm') return { name: 'confirmar-pagamento', perMinute: 30 };
  if (path === '/api/account/delete' || path === '/api/account/email') return { name: 'conta', perMinute: 10 };
  if (path.startsWith('/api/auth/')) return { name: 'login', perMinute: 30 };
  if (path.startsWith('/api/public/')) return { name: 'publico', perMinute: 240 };
  if (method !== 'GET' && !logged) return { name: 'anonimo-escrita', perMinute: 60 };
  return logged ? { name: 'painel', perMinute: 600 } : { name: 'anonimo', perMinute: 240 };
}

export class RateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();

  /** Conta uma requisição. `retryAfter` (segundos) vem preenchido quando passou do limite. */
  take(key: string, limit: number, now = Date.now()): { ok: boolean; retryAfter: number; first: boolean } {
    let slot = this.hits.get(key);
    if (!slot || slot.resetAt <= now) {
      slot = { count: 0, resetAt: now + WINDOW_MS };
      this.hits.set(key, slot);
    }
    slot.count++;
    const over = slot.count > limit;
    return { ok: !over, retryAfter: over ? Math.max(1, Math.ceil((slot.resetAt - now) / 1000)) : 0, first: slot.count === limit + 1 };
  }

  /** Apaga os contadores vencidos (chamado de tempos em tempos). */
  sweep(now = Date.now()) {
    for (const [k, slot] of this.hits) if (slot.resetAt <= now) this.hits.delete(k);
  }

  get size() {
    return this.hits.size;
  }
}

export interface Caller {
  /** id da conta logada, se o cookie for válido */
  account: string | null;
  /** IP de quem chamou, segundo o proxy do site */
  clientIp: string;
  /** IP que conectou no servidor */
  originIp: string;
}

/** Decide se a requisição passa. Devolve os segundos de espera quando não passa. */
export function check(limiter: RateLimiter, method: string, path: string, who: Caller, now = Date.now()): { ok: true } | { ok: false; retryAfter: number; rule: string; key: string; first: boolean } {
  const rule = ruleFor(method, path, Boolean(who.account));
  if (!rule) return { ok: true };
  const origin = limiter.take(`o:${who.originIp}`, ORIGIN_PER_MINUTE, now);
  if (!origin.ok) return { ok: false, retryAfter: origin.retryAfter, rule: 'origem', key: who.originIp, first: origin.first };
  const id = who.account ? `c:${who.account}` : `ip:${who.clientIp}`;
  const mine = limiter.take(`${rule.name}|${id}`, rule.perMinute, now);
  if (!mine.ok) return { ok: false, retryAfter: mine.retryAfter, rule: rule.name, key: id, first: mine.first };
  return { ok: true };
}
