import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { RANKING_TABS, rankingTabInfo, type PublicRanking, type RankingRow, type RankingTab } from '@clipei/shared';
import { Logo } from '../components/ui.tsx';

const nf = new Intl.NumberFormat('pt-BR');
const MEDALS = ['🥇', '🥈', '🥉'];

/** "Faltam 3d 4h" até a virada da semana. */
function untilReset(at: number) {
  const ms = Math.max(0, at - Date.now());
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  return d ? `${d}d ${h}h` : `${h}h ${Math.floor((ms % 3_600_000) / 60_000)}min`;
}

const statLine = (r: RankingRow, tab: RankingTab) =>
  tab === 'fishing'
    ? `${nf.format(r.games)} ${r.games === 1 ? 'peixe' : 'peixes'}`
    : [r.wins ? `${nf.format(r.wins)} ${r.wins === 1 ? 'vitória' : 'vitórias'}` : '', `${nf.format(r.games)} ${r.games === 1 ? 'partida' : 'partidas'}`].filter(Boolean).join(' · ');

function useRanking(login: string, tab: RankingTab, period: 'week' | 'total', limit: number, every: number) {
  const [data, setData] = useState<PublicRanking | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch(`/api/public/ranking/${encodeURIComponent(login)}?jogo=${tab}&periodo=${period === 'week' ? 'semana' : 'geral'}&limite=${limit}`)
        .then(async (r) => {
          if (!r.ok) throw new Error(r.status === 404 ? 'Não achamos esse canal.' : 'Não deu para abrir o ranking agora.');
          return (await r.json()) as PublicRanking;
        })
        .then((d) => alive && (setData(d), setError('')))
        .catch((e: Error) => alive && setError(e.message));
    void load();
    const t = setInterval(load, every);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [login, tab, period, limit, every]);
  return { data, error };
}

/** /ranking/<login> — página para o chat e, com ?obs=1, card transparente para o OBS. */
export function PublicRankingPage() {
  const [params] = useSearchParams();
  return params.get('obs') === '1' ? <RankingObs /> : <RankingPage />;
}

function RankingPage() {
  const { login = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = (RANKING_TABS as string[]).includes(params.get('jogo') ?? '') ? (params.get('jogo') as RankingTab) : 'all';
  const period = params.get('periodo') === 'geral' ? 'total' : 'week';
  const { data, error } = useRanking(login, tab, period, 50, 30_000);
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    next.set(k, v);
    setParams(next, { replace: true });
  };
  const info = rankingTabInfo(tab);
  const tabs = data?.tabs ?? [{ id: 'all' as RankingTab, players: 0 }];

  return (
    <div className="pshop prank">
      <header className="pshop-top">
        <Link to="/" aria-label="Clipei Live Games">
          <Logo className="legal-logo" />
        </Link>
        <span className="pshop-tag">🏆 Rankings da live</span>
      </header>
      {error ? (
        <main className="pshop-empty">
          <h1>Ops!</h1>
          <p>{error}</p>
        </main>
      ) : !data ? (
        <main className="pshop-empty">
          <p>Contando os pontos…</p>
        </main>
      ) : (
        <main>
          <section className="pshop-hero prank-hero">
            <h1>
              Rankings de <span>{data.channel}</span>
            </h1>
            <p>Cada minigame da live vale pontos. Jogue no chat, suba no ranking e veja quem manda em cada jogo.</p>
          </section>

          <nav className="prank-tabs" aria-label="Minigame">
            {tabs.map((t) => {
              const ti = rankingTabInfo(t.id);
              return (
                <button key={t.id} className={tab === t.id ? 'on' : ''} aria-pressed={tab === t.id} onClick={() => set('jogo', t.id)}>
                  <span aria-hidden>{ti.emoji}</span> {ti.name}
                  {t.id !== 'all' && <small>{nf.format(t.players)}</small>}
                </button>
              );
            })}
          </nav>

          <section className="pfish-card prank-card">
            <div className="pfish-card-head">
              <h2>
                {info.emoji} {info.name}
              </h2>
              <div className="pfish-seg" role="radiogroup" aria-label="Período">
                <button role="radio" aria-checked={period === 'week'} className={period === 'week' ? 'on' : ''} onClick={() => set('periodo', 'semana')}>
                  Semana
                </button>
                <button role="radio" aria-checked={period === 'total'} className={period === 'total' ? 'on' : ''} onClick={() => set('periodo', 'geral')}>
                  Geral
                </button>
              </div>
            </div>
            {period === 'week' && <p className="pfish-sub">Zera toda segunda à meia-noite · faltam {untilReset(data.resetsAt)}</p>}
            {data.rows.length ? (
              <>
                <div className="prank-podium">
                  {[1, 0, 2].map((i) => {
                    const r = data.rows[i];
                    if (!r) return <div key={i} className="prank-step empty" />;
                    return (
                      <div key={r.key} className={`prank-step p${i + 1}`}>
                        <span className="prank-medal">{MEDALS[i]}</span>
                        <b>{r.name}</b>
                        <em>{nf.format(r.score)} pts</em>
                        <small>{statLine(r, tab)}</small>
                        <i aria-hidden>{i + 1}</i>
                      </div>
                    );
                  })}
                </div>
                {data.rows.length > 3 && (
                  <ol className="prank-list" start={4}>
                    {data.rows.slice(3).map((r, i) => (
                      <li key={r.key}>
                        <span className="pos">{i + 4}º</span>
                        <b>{r.name}</b>
                        <small>{statLine(r, tab)}</small>
                        <em>{nf.format(r.score)} pts</em>
                      </li>
                    ))}
                  </ol>
                )}
              </>
            ) : (
              <p className="pfish-empty-line">{period === 'week' ? 'Ninguém pontuou nesta semana ainda. Bora jogar!' : 'Ninguém pontuou ainda.'}</p>
            )}
          </section>

          <section className="prank-rules">
            {tab === 'fishing' ? (
              <p>
                Na pescaria, os pontos vêm dos peixes: quanto mais raro e pesado, mais pontos. <Link to={`/pesca/${data.login}`}>Ver a pescaria completa →</Link>
              </p>
            ) : (
              <p>
                <b>Como pontua:</b> 1º lugar 10 · 2º lugar 6 · 3º lugar 4 · time vencedor 5 · golpe final no boss 3 · cada partida jogada 1.
              </p>
            )}
          </section>
        </main>
      )}
    </div>
  );
}

/**
 * Card para o OBS (fonte de navegador): fundo transparente, top N e rodízio entre minigames.
 * ?obs=1&jogos=all,race,duel&periodo=semana&limite=5&rodar=15&tema=escuro
 */
function RankingObs() {
  const { login = '' } = useParams();
  const [params] = useSearchParams();
  const period = params.get('periodo') === 'geral' ? 'total' : 'week';
  const limit = Math.max(3, Math.min(10, Number(params.get('limite')) || 5));
  const every = Math.max(5, Math.min(120, Number(params.get('rodar')) || 15)) * 1000;
  const wanted = useMemo(() => (params.get('jogos') ?? 'all').split(',').filter((t): t is RankingTab => (RANKING_TABS as string[]).includes(t)), [params]);
  const [i, setI] = useState(0);
  const tab: RankingTab = wanted.length ? wanted[i % wanted.length] : 'all';
  const { data } = useRanking(login, tab, period, limit, 20_000);
  const [show, setShow] = useState(true);
  const first = useRef(true);

  useEffect(() => {
    document.documentElement.classList.add('obs-page');
    return () => document.documentElement.classList.remove('obs-page');
  }, []);
  // rodízio: pula minigames vazios (a lista de abas com gente vem do servidor)
  useEffect(() => {
    if (wanted.length < 2) return;
    const t = setInterval(() => {
      setShow(false);
      setTimeout(() => {
        setI((n) => n + 1);
        setShow(true);
      }, 350);
    }, every);
    return () => clearInterval(t);
  }, [wanted.length, every]);
  useEffect(() => {
    if (!data || wanted.length < 2) return;
    const has = new Set(data.tabs.map((t) => t.id));
    if (!has.has(tab) && tab !== 'all' && !first.current) setI((n) => n + 1);
    first.current = false;
  }, [data, tab, wanted.length]);

  const info = rankingTabInfo(tab);
  const light = params.get('tema') === 'claro';
  const rows = data?.tab === tab ? data.rows : [];
  return (
    <div className={`obs-rank ${light ? 'light' : ''} ${show ? 'in' : 'out'}`} style={{ ['--obs-scale' as string]: Math.max(0.5, Math.min(2, Number(params.get('escala')) || 1)) }}>
      <header>
        <span className="obs-rank-emoji" aria-hidden>
          {info.emoji}
        </span>
        <div>
          <b>Ranking · {info.name}</b>
          <small>{period === 'week' ? 'Esta semana' : 'Geral'}</small>
        </div>
      </header>
      {rows.length ? (
        <ol>
          {rows.map((r, n) => (
            <li key={r.key} className={n < 3 ? `t${n + 1}` : ''} style={{ animationDelay: `${n * 60}ms` }}>
              <span className="pos">{n < 3 ? MEDALS[n] : `${n + 1}º`}</span>
              <b>{r.name}</b>
              <em>{nf.format(r.score)}</em>
            </li>
          ))}
        </ol>
      ) : (
        <p className="obs-rank-empty">{data ? 'Ninguém pontuou ainda: jogue no chat!' : '…'}</p>
      )}
      {wanted.length > 1 && (
        <footer aria-hidden>
          {wanted.map((t, n) => (
            <i key={t} className={n === i % wanted.length ? 'on' : ''} />
          ))}
        </footer>
      )}
    </div>
  );
}
