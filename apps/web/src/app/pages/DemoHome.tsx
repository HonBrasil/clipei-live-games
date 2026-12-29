import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { GAMES } from '@clipei/shared';
import { api } from '../api.ts';
import { OverlayPreview } from '../components/ui.tsx';
import { TutorialCard } from '../components/Tutorial.tsx';
import { useApp } from '../state.tsx';
import { countStep } from '../visits.ts';

/** Tempo para o resultado da partida aparecer antes de abrir a próxima. */
const NEXT_GAME_MS = 7000;

/** Início do modo demo: um minigame já rolando com chat simulado, do jeito que aparece na live. */
export function DemoHome() {
  const { me, status, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const game = status?.game ?? null;

  useEffect(() => countStep('demo'), []);
  useEffect(() => {
    void api('/api/demo/play', {}).catch(() => {});
  }, []);
  // acabou a partida: abre a próxima enquanto a pessoa estiver olhando
  useEffect(() => {
    if (game) return;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void api('/api/demo/play', {}).catch(() => {});
    }, NEXT_GAME_MS);
    return () => clearInterval(t);
  }, [game]);

  async function next() {
    setBusy(true);
    try {
      await api('/api/demo/play', { proximo: true });
    } catch (err) {
      toast((err as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  }

  if (!me) return null;
  const info = GAMES.find((g) => g.id === game);
  return (
    <>
      <section className="demo-head">
        <h1>
          É assim que fica <span>na sua live</span>
        </h1>
        <p>O chat digita, a tela responde. Aqui o chat é simulado; na sua live, são os seus espectadores.</p>
      </section>
      <section className="demo-stage">
        <OverlayPreview overlayKey={me.overlayKey} />
        <div className="demo-now" aria-live="polite">
          <div>
            <b>{info ? info.name : 'Preparando o próximo minigame…'}</b>
            {info && (
              <span>
                O chat digita{' '}
                {info.commands
                  .filter((c) => c !== '!palpite')
                  .slice(0, 2)
                  .map((c) => (
                    <kbd key={c}>{c}</kbd>
                  ))}
              </span>
            )}
          </div>
          <button className="btn sm" onClick={() => void next()} disabled={busy || !game}>
            Ver outro minigame
          </button>
        </div>
      </section>
      <div className="demo-cta">
        <Link className="btn primary lg" to="/entrar">
          Começar grátis, sem cartão
        </Link>
        <Link className="btn lg" to="/app/jogos">
          Explorar o painel
        </Link>
      </div>
      <TutorialCard />
    </>
  );
}
