import { useEffect, useRef, useState } from 'react';
import mp4 from '../assets/hero.mp4';
import webm from '../assets/hero.webm';
import mp4Small from '../assets/hero-sm.mp4';
import webmSmall from '../assets/hero-sm.webm';
import poster from '../assets/hero-poster.webp';

/** Quem pediu menos movimento ou economia de dados vê a capa e decide se quer tocar. */
function wantsStill(): boolean {
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  return Boolean(saveData) || matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Vídeo do topo do site: cenas reais dos minigames em loop, sem som. */
export function HeroVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [small] = useState(() => matchMedia('(max-width: 700px)').matches);
  const [paused, setPaused] = useState(wantsStill); // escolha da pessoa, não o estado do player

  // toca só enquanto aparece na tela, para não gastar bateria nem internet à toa
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (paused) {
      video.pause();
      return;
    }
    video.muted = true; // o React não escreve o atributo, e sem ele o celular bloqueia o início automático
    const io = new IntersectionObserver(
      ([entry]) => {
        // se o navegador bloquear (modo de pouca bateria), o botão volta a oferecer o play
        if (entry.isIntersecting) video.play().catch((e: DOMException) => e.name === 'NotAllowedError' && setPaused(true));
        else video.pause();
      },
      { threshold: 0.15 },
    );
    io.observe(video);
    return () => io.disconnect();
  }, [paused]);

  return (
    <figure className="l-video">
      <div className="l-video-frame">
        <video
          ref={ref}
          poster={poster}
          width={1280}
          height={960}
          muted
          loop
          playsInline
          disablePictureInPicture
          preload="none"
          aria-label="Minigames da Clipei rodando numa live: o público digita comandos no chat e a tela responde na hora."
        >
          <source src={small ? webmSmall : webm} type='video/webm; codecs="av01.0.05M.08"' />
          <source src={small ? mp4Small : mp4} type="video/mp4" />
        </video>
        <button type="button" className={`l-video-toggle ${paused ? 'is-paused' : ''}`} onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Tocar o vídeo' : 'Pausar o vídeo'}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
            <path d={paused ? 'M7 4.5v15l13-7.5z' : 'M6 4.5h4v15H6zM14 4.5h4v15h-4z'} />
          </svg>
        </button>
      </div>
      <figcaption>Demonstração com chat simulado</figcaption>
    </figure>
  );
}
