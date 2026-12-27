import { useEffect, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { getConsent, isFunnelPage, onConsent, pixelEnabled, setConsent, trackAccount, trackPage, trackPayment } from '../pixel.ts';
import { useApp } from '../state.tsx';

const useConsent = () => useSyncExternalStore(onConsent, getConsent);

/** Conta as páginas de venda e pergunta sobre os cookies de medição (nunca nas páginas do público). */
export function Measurement() {
  const { pathname, search } = useLocation();
  const consent = useConsent();
  useEffect(() => trackPage(pathname, search), [pathname, search, consent]);

  if (!pixelEnabled() || consent !== null || !(isFunnelPage(pathname) || /^\/app(\/|$)/.test(pathname))) return null;
  return (
    <section className={`cookie-ask ${pathname.startsWith('/app') ? 'in-app' : ''}`} aria-label="Cookies de medição">
      <div>
        <b>Podemos medir de onde vêm os cadastros?</b>
        <p>
          Com o seu OK, usamos cookies da Meta para saber quais anúncios trazem novos streamers. Se recusar, tudo funciona igual. <Link to="/privacidade">Saiba mais</Link>
        </p>
      </div>
      <div className="cookie-ask-actions">
        <button className="btn" onClick={() => setConsent('nao')}>
          Recusar
        </button>
        <button className="btn" onClick={() => setConsent('sim')}>
          Aceitar
        </button>
      </div>
    </section>
  );
}

/** Dentro do painel: conta o cadastro novo e o pagamento aprovado. */
export function MeasureAccount() {
  const { me, clockOffset } = useApp();
  const consent = useConsent();
  const id = me?.channel?.id;
  const billing = me?.billing;
  useEffect(() => {
    if (!id || !billing) return;
    trackAccount(id, billing, Date.now() + clockOffset);
    trackPayment(id, billing);
  }, [id, billing, clockOffset, consent]);
  return null;
}

/** Na Política de Privacidade: ver e mudar a escolha. */
export function CookieChoice() {
  const consent = useConsent();
  return (
    <div className="cookie-choice">
      <span>
        Cookies de medição: <b>{consent === 'sim' ? 'aceitos' : consent === 'nao' ? 'recusados' : 'desligados (você ainda não escolheu)'}</b>
      </span>
      <button className="btn sm" disabled={consent === 'nao'} onClick={() => setConsent('nao')}>
        Recusar
      </button>
      <button className="btn sm" disabled={consent === 'sim'} onClick={() => setConsent('sim')}>
        Aceitar
      </button>
    </div>
  );
}
