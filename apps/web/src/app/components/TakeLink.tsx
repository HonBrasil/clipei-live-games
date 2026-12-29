import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { androidIntent, continueUrl, countStep, inApp, isAndroid } from '../visits.ts';

/**
 * Leva a pessoa para fora do navegador do Instagram/Facebook (onde o login pode falhar)
 * ou para o PC, que é onde fica o OBS.
 */
export function TakeLink() {
  const [params] = useSearchParams();
  const url = continueUrl(location.origin, params.get('p'));
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<'ok' | 'manual' | null>(null);
  const canShare = typeof navigator.share === 'function';

  async function copy() {
    countStep('levar');
    try {
      await navigator.clipboard.writeText(url);
      setCopied('ok');
    } catch {
      // navegador de aplicativo costuma bloquear a cópia moderna: tenta a antiga e, se não der, deixa selecionado
      field.current?.focus();
      field.current?.setSelectionRange(0, url.length);
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        /* sem cópia: a pessoa copia segurando o dedo no link */
      }
      setCopied(ok ? 'ok' : 'manual');
    }
  }
  async function share() {
    countStep('levar');
    try {
      await navigator.share({ title: 'Clipei Live Games', text: 'Abrir no PC para configurar no OBS:', url });
    } catch {
      /* a pessoa fechou a janela de envio */
    }
  }

  return (
    <section className={`take ${inApp ? 'is-app' : ''}`} aria-label="Continuar em outro lugar">
      {inApp ? (
        <>
          <b>Você está no navegador do {inApp}</b>
          <p>O login pode falhar aqui dentro. Abra no navegador do celular ou mande o link para o seu PC, onde fica o OBS.</p>
        </>
      ) : (
        <>
          <b>Vai configurar no PC?</b>
          <p>O OBS fica no computador. Mande este link para você e continue por lá.</p>
        </>
      )}
      {inApp && isAndroid && (
        <a className="btn primary lg block" href={androidIntent(url)} onClick={() => countStep('levar')}>
          Abrir no navegador
        </a>
      )}
      <div className="take-row">
        {canShare ? (
          <button className="btn" onClick={() => void share()}>
            Enviar link
          </button>
        ) : (
          <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(`Abrir no PC para configurar no OBS: ${url}`)}`} target="_blank" rel="noreferrer" onClick={() => countStep('levar')}>
            Enviar no WhatsApp
          </a>
        )}
        <button className="btn" onClick={() => void copy()}>
          {copied === 'ok' ? '✓ Copiado' : 'Copiar link'}
        </button>
      </div>
      <input ref={field} className={`input take-url ${copied === 'manual' ? 'show' : ''}`} readOnly value={url} aria-label="Link para continuar" tabIndex={copied === 'manual' ? 0 : -1} />
      <p className="take-hint" role="status">
        {copied === 'ok'
          ? 'Agora cole no navegador do celular ou numa conversa com você mesmo.'
          : copied === 'manual'
            ? 'Segure o dedo no link acima para copiar.'
            : inApp
              ? isAndroid
                ? 'Não abriu? Toque em ⋮ no canto da tela e escolha abrir no navegador.'
                : 'Ou toque em ••• no canto da tela e escolha abrir no navegador.'
              : ''}
      </p>
    </section>
  );
}
