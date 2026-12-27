import { useState } from 'react';

/** Vídeo que ensina a usar a plataforma. Para trocar o vídeo, basta mudar o código aqui. */
const VIDEO_ID = 's1QjJ0i2pVY';
const HIDE_KEY = 'clipei_tutorial_oculto';

const cover = (file: string) => `https://i.ytimg.com/vi/${VIDEO_ID}/${file}.jpg`;

/** O streamer pode recolher o card no Início; a escolha fica neste navegador. */
export function useTutorialHidden() {
  const [reopened, setReopened] = useState(false);
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDE_KEY) === '1';
    } catch {
      return false;
    }
  });
  function change(value: boolean) {
    setHidden(value);
    setReopened(!value);
    try {
      if (value) localStorage.setItem(HIDE_KEY, '1');
      else localStorage.removeItem(HIDE_KEY);
    } catch {
      /* sem armazenamento: vale só até recarregar */
    }
  }
  return { hidden, reopened, change };
}

/** Capa + texto; o player do YouTube só carrega depois do clique. */
export function TutorialCard({ onHide, autoPlay = false }: { onHide?: () => void; autoPlay?: boolean }) {
  const [playing, setPlaying] = useState(autoPlay);
  const [src, setSrc] = useState(cover('maxresdefault'));
  const fallback = () => setSrc(cover('hqdefault'));

  return (
    <section className={`card tutorial ${playing ? 'is-playing' : ''}`} aria-label="Vídeo tutorial">
      {playing ? (
        <div className="tutorial-video">
          <iframe
            title="Tutorial da Clipei Live Games"
            src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&rel=0&hl=pt-BR`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
      ) : (
        <button className="tutorial-video" onClick={() => setPlaying(true)} aria-label="Assistir ao tutorial">
          {/* sem capa em alta, o YouTube devolve uma imagem cinza de 120 px */}
          <img src={src} alt="" onLoad={(e) => e.currentTarget.naturalWidth <= 120 && fallback()} onError={() => src !== cover('hqdefault') && fallback()} />
          <span className="tutorial-play" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.9-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2Z" />
            </svg>
          </span>
        </button>
      )}
      <div className="tutorial-info">
        <h2>Aprenda a usar a Clipei na sua live</h2>
        <p>O tutorial completo em vídeo: como colocar os minigames com o chat na sua transmissão.</p>
        <div className="tutorial-actions">
          {playing ? (
            <>
              <button className="btn sm" onClick={() => setPlaying(false)}>
                Fechar vídeo
              </button>
              <a className="btn sm ghost" href={`https://youtu.be/${VIDEO_ID}`} target="_blank" rel="noopener">
                Abrir no YouTube
              </a>
            </>
          ) : (
            <>
              <button className="btn sm primary" onClick={() => setPlaying(true)}>
                Assistir agora
              </button>
              {onHide && (
                <button className="btn sm ghost" onClick={onHide}>
                  Ocultar
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
