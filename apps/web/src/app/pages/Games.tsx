import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { BOSS_SKIN_IDS, GAMES, LOOP_GAMES, type PlanFeature } from '@clipei/shared';
import { lockLabel, useAccess } from '../plan.tsx';
import { BossThumb } from '../components/ui.tsx';
import { useApp } from '../state.tsx';
import { drawTrackThumb } from '../../race/race-arena.ts';
import { AvatarSprite } from '../components/AvatarSprite.tsx';
import { drawDefenseThumb } from '../../defense/defense-arena.ts';

function TrackArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawTrackThumb(ref.current, 'neon');
  }, []);
  return <canvas ref={ref} width={320} height={180} className="g-track" aria-hidden="true" />;
}

function DefenseArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawDefenseThumb(ref.current);
  }, []);
  return <canvas ref={ref} width={320} height={180} className="g-track" aria-hidden="true" />;
}

/** Jogo do catálogo → recurso do plano (avatares e loja são livres). */
const planFeature = (id: string): PlanFeature | null => ((LOOP_GAMES as string[]).includes(id) || id === 'fishing' || id === 'expedition' || id === 'giveaway' ? (id as PlanFeature) : null);

export function Games() {
  const { status, me } = useApp();
  const { can } = useAccess();
  const loopOn = !!me?.settings.loop.enabled;
  return (
    <>
      <section className="hero">
        <div>
          <h1>
            Mini<span>games</span>
          </h1>
          <p>Todos usam a mesma URL no OBS. Quando um jogo novo chegar, ele aparece aqui pronto para usar.</p>
        </div>
      </section>
      <Link to="/app/loop" className={`loop-banner ${loopOn ? 'is-on' : ''}`}>
        <span className="loop-banner-icon" aria-hidden="true">
          🔁
        </span>
        <span>
          <b>Minigames automáticos {loopOn ? (me?.settings.loop.mode === 'timer' ? '· Temporizador ligado' : '· Modo Loop ligado') : ''}</b>
          <small>
            {loopOn
              ? me?.settings.loop.mode === 'timer'
                ? `Um minigame a cada ${me.settings.loop.intervalMin} min.`
                : 'Os minigames estão se revezando sozinhos.'
              : 'Um minigame de tempos em tempos, ou em rodízio quando você sai da live. Você escolhe o tempo e os jogos.'}
          </small>
        </span>
        <em>{can('loop') ? `${loopOn ? 'Ver' : 'Configurar'} →` : '🔒 Completo'}</em>
      </Link>
      <div className="games-grid">
        {GAMES.filter((g) => g.status === 'active').map((g) => {
          const active = g.status === 'active';
          const inner = (
            <>
              <div className="g-art">
                {g.id === 'boss' ? (
                  <div className="g-bosses">
                    {BOSS_SKIN_IDS.map((s) => (
                      <BossThumb key={s} skin={s} width={58} height={52} />
                    ))}
                  </div>
                ) : g.id === 'race' ? (
                  <TrackArt />
                ) : g.id === 'challenge' ? (
                  <span className="g-ch" aria-hidden="true">
                    <i>
                      <kbd>!1</kbd>Só de pistola<em>12</em>
                    </i>
                    <i className="top">
                      <kbd>!2</kbd>Voz de narrador<em>31</em>
                    </i>
                    <i>
                      <kbd>!3</kbd>Sem pular<em>7</em>
                    </i>
                  </span>
                ) : g.id === 'termo' ? (
                  <span className="g-termo" aria-hidden="true">
                    <i className="g">T</i>
                    <i className="y">E</i>
                    <i className="g">R</i>
                    <i className="b">M</i>
                    <i className="g">O</i>
                  </span>
                ) : g.id === 'defense' ? (
                  <DefenseArt />
                ) : g.id === 'giveaway' ? (
                  <span className="g-gw" aria-hidden="true">
                    <i>LuaGamer</i>
                    <i className="on">PixelCraft</i>
                    <i>Neo_77</i>
                  </span>
                ) : g.id === 'shop' ? (
                  <span className="g-av" aria-hidden="true">
                    <AvatarSprite seedKey="catalog:shop1" cls="aventureiro" eq={{ hat: 'cartola', cape: 'capa-dourada' }} scale={3} />
                    <AvatarSprite seedKey="catalog:shop2" cls="gato" eq={{ hat: 'aureola', hand: 'varinha' }} scale={3} frame="walk1" />
                    <AvatarSprite seedKey="catalog:shop3" cls="cavaleiro" eq={{ hat: 'viking', hand: 'martelo' }} scale={3} flip />
                  </span>
                ) : g.id === 'avatars' ? (
                  <span className="g-av" aria-hidden="true">
                    {['m', 'n', 'o', 'p'].map((k, i) => (
                      <AvatarSprite key={k} seedKey={`catalog:${k}`} scale={3} frame={i % 2 ? 'walk1' : 'idle'} flip={i === 3} />
                    ))}
                  </span>
                ) : g.id === 'expedition' ? (
                  <span className="g-av g-exp" aria-hidden="true">
                    <AvatarSprite seedKey="catalog:exp1" cls="cavaleiro" eq={{ hand: 'espada' }} scale={3} />
                    <AvatarSprite seedKey="catalog:exp2" cls="mago" scale={3} frame="walk1" />
                    <AvatarSprite seedKey="catalog:exp3" cls="ninja" scale={3} />
                    <span className="g-duel">⚔️</span>
                  </span>
                ) : g.id === 'fishing' ? (
                  <span className="g-duel" aria-hidden="true">
                    🎣<i>·</i>🐟<i>·</i>🏆
                  </span>
                ) : g.id === 'penalty' ? (
                  <span className="g-duel" aria-hidden="true">
                    ⚽<i>·</i>🥅<i>·</i>🧤
                  </span>
                ) : g.id === 'kite' ? (
                  <span className="g-duel" aria-hidden="true">
                    🪁<i>·</i>✂️<i>·</i>🙌
                  </span>
                ) : g.id === 'royale' ? (
                  <span className="g-duel" aria-hidden="true">
                    🪂<i>·</i>🔫<i>·</i>🏆
                  </span>
                ) : g.id === 'duel' ? (
                  <span className="g-duel" aria-hidden="true">
                    🤠<i>x</i>🤠
                  </span>
                ) : (
                  <span className="g-soon-title">{g.name}</span>
                )}
              </div>
              <div className="g-body">
                <div className="g-top">
                  <h2>{g.name}</h2>
                  {active && planFeature(g.id) && !can(planFeature(g.id)!) ? (
                    <span className="tag locked">{lockLabel(planFeature(g.id)!)}</span>
                  ) : (
                    <span className={`tag ${active ? 'active' : 'soon'}`}>{active ? (status?.game === g.id ? 'Ao vivo' : 'Disponível') : 'Em breve'}</span>
                  )}
                </div>
                <p className="g-tag">{g.tagline}</p>
                <p>{g.description}</p>
                {g.commands.length > 0 && (
                  <div className="g-cmds">
                    {g.commands.map((c) => (
                      <kbd key={c}>{c}</kbd>
                    ))}
                  </div>
                )}
              </div>
            </>
          );
          return active ? (
            <Link key={g.id} to={`/app/jogos/${g.id}`} className="g-card active">
              {inner}
              <span className="g-open">Abrir →</span>
            </Link>
          ) : (
            <article key={g.id} className="g-card soon" aria-disabled="true">
              {inner}
            </article>
          );
        })}
      </div>
    </>
  );
}
