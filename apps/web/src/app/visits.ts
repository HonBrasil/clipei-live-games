import { inAppBrowser, visitSource, type FunnelSource, type FunnelStep } from '@clipei/shared';

/**
 * Contagem de visitas do próprio site: avisa o servidor, que só soma no total do dia.
 * Não grava nada no navegador nem manda dado da pessoa (não depende do aviso de cookies).
 */
const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
const firstSearch = typeof location === 'undefined' ? '' : location.search;

/** De onde a pessoa veio, visto no endereço da primeira página aberta. */
export const source: FunnelSource = visitSource(ua, firstSearch);
/** Navegador embutido em que o site está aberto (null = navegador comum). */
export const inApp = inAppBrowser(ua);
export const isAndroid = /Android/i.test(ua);
export const isPhone = isAndroid || /iPhone|iPad|iPod/i.test(ua);

/** Voltou do login (deu certo ou não): já foi contada na ida. */
const returning = /[?&](erro|conectado)=/.test(firstSearch);
const sent = new Set<FunnelStep>();

/** Conta o passo uma vez por página carregada. */
export function countStep(step: Exclude<FunnelStep, 'login' | 'conta'>) {
  if (sent.has(step) || (returning && step !== 'levar')) return;
  sent.add(step);
  void fetch('/api/public/contar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passo: step, de: source }),
    keepalive: true, // a pessoa pode sair da página logo depois
  }).catch(() => {});
}

export const loginUrl = (platform: 'twitch' | 'kick' | 'youtube') => `/api/auth/${platform}/login?de=${source}`;

/** Link para continuar em outro navegador ou no PC. O código do parceiro vai junto, para não perder o desconto. */
export function continueUrl(origin: string, partner: string | null) {
  const code = partner && /^[a-z0-9_]{3,20}$/i.test(partner) ? partner : null;
  return `${origin}${code ? `/p/${code}` : '/entrar'}?via=celular`;
}

/** Endereço que pede ao Android para abrir no navegador do celular (o aplicativo pode ignorar). */
export function androidIntent(url: string) {
  const u = new URL(url);
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(':', '')};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;S.browser_fallback_url=${encodeURIComponent(url)};end`;
}
