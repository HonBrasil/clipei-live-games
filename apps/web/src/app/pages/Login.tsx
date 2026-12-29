import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TakeLink } from '../components/TakeLink.tsx';
import { Logo } from '../components/ui.tsx';
import { countStep, inApp, isPhone, loginUrl } from '../visits.ts';

export function Login() {
  // Kick aparece assim que o servidor tiver o app da Kick configurado
  const [kick, setKick] = useState(false);
  const [youtube, setYoutube] = useState(false);
  useEffect(() => {
    countStep('visita');
    countStep('entrar');
    fetch('/api/config')
      .then((r) => r.json())
      .then((c: { platforms?: { kick?: boolean; youtube?: boolean } }) => {
        setKick(Boolean(c.platforms?.kick));
        setYoutube(Boolean(c.platforms?.youtube));
      })
      .catch(() => {});
  }, []);
  const what = <p className="muted login-what">A Clipei é uma ferramenta de interação para lives: minigames no OBS que o seu público controla pelo chat, de graça e sem dinheiro envolvido.</p>;
  return (
    <div className="login">
      <div className="login-card">
        <Link to="/" aria-label="Voltar ao site">
          <Logo className="login-logo" />
        </Link>
        <h1>Entrar na Clipei</h1>
        <p>Use a conta do seu canal. Sem senha nova: o login é feito pela própria plataforma.</p>
        {!inApp && what}
        {inApp && (
          <>
            <TakeLink />
            <p className="login-or">ou tente entrar por aqui</p>
          </>
        )}
        <a className="btn twitch lg block" href={loginUrl('twitch')}>
          Entrar com Twitch
        </a>
        {kick ? (
          <a className="btn kick lg block" href={loginUrl('kick')}>
            Entrar com Kick
          </a>
        ) : (
          <button className="btn lg block" disabled>
            Kick · em breve
          </button>
        )}
        {youtube && inApp ? (
          // o Google não aceita login dentro do navegador de aplicativos
          <button className="btn lg block" disabled>
            YouTube: só no navegador
          </button>
        ) : youtube ? (
          <a className="btn yt lg block" href={loginUrl('youtube')}>
            Entrar com YouTube
          </a>
        ) : (
          <button className="btn lg block" disabled>
            YouTube · em breve
          </button>
        )}
        {isPhone && !inApp && <TakeLink />}
        {inApp && what}
        <p className="login-alt">
          Quer só conhecer? <Link to="/app">Ver a demonstração</Link>
        </p>
        <p className="login-legal">
          Ao entrar, você concorda com os <Link to="/termos">Termos</Link> e a <Link to="/privacidade">Política de Privacidade</Link>.
        </p>
      </div>
    </div>
  );
}
