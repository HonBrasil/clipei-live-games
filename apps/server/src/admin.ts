/**
 * Quem é admin da Clipei: ids da Twitch em ADMIN_IDS (recomendado) ou logins em ADMIN_LOGINS.
 * Sem nenhuma das duas, em desenvolvimento qualquer conta conectada vira admin (para testar);
 * em produção, ninguém.
 *
 * Admin é sempre uma conta da Twitch: contas só da Kick ("kick:…") ou só do YouTube ("yt:…")
 * usam como login o slug, o handle ou o título do canal, que qualquer pessoa pode registrar lá.
 */
export interface AdminRules {
  /** logins da Twitch (minúsculos) */
  logins: string[];
  /** ids da Twitch; quando preenchido, o login deixa de contar */
  ids: string[];
  isProd: boolean;
}

export function isAdminAccount(ch: { id: string; login: string; tokens?: unknown } | null, rules: AdminRules) {
  if (!ch) return false;
  if (!rules.logins.length && !rules.ids.length) return !rules.isProd;
  if (!/^\d+$/.test(ch.id) || !ch.tokens) return false;
  if (rules.ids.length) return rules.ids.includes(ch.id);
  return rules.logins.includes(ch.login.toLowerCase());
}
