import { useEffect, useMemo, useState } from 'react';
import { RANKING_TABS, rankingTabInfo, type PublicRanking, type RankingTab } from '@clipei/shared';
import { api, nf } from '../api.ts';
import { Card } from '../components/ui.tsx';
import { useApp } from '../state.tsx';

const copy = async (text: string) => navigator.clipboard.writeText(text).catch(() => undefined);

/** Rankings dos minigames: link para o OBS (com prévia), página pública e o placar de agora. */
export function RankingsPage() {
  const { me, toast } = useApp();
  const login = me?.channel?.login ?? 'demo';
  const origin = typeof location !== 'undefined' ? location.origin : '';
  const pageUrl = `${origin}/ranking/${login}`;

  // link do OBS
  const [games, setGames] = useState<RankingTab[]>(['all', 'boss', 'race', 'duel']);
  const [period, setPeriod] = useState<'week' | 'total'>('week');
  const [limit, setLimit] = useState(5);
  const [rotate, setRotate] = useState(15);
  const [theme, setTheme] = useState<'escuro' | 'claro'>('escuro');
  const obsUrl = useMemo(() => {
    const q = new URLSearchParams({ obs: '1', jogos: (games.length ? games : ['all']).join(','), periodo: period === 'week' ? 'semana' : 'geral', limite: String(limit) });
    if (games.length > 1) q.set('rodar', String(rotate));
    if (theme === 'claro') q.set('tema', 'claro');
    return `${pageUrl}?${q.toString()}`;
  }, [pageUrl, games, period, limit, rotate, theme]);
  const toggle = (t: RankingTab) => setGames((g) => (g.includes(t) ? g.filter((x) => x !== t) : [...g, t].sort((a, b) => RANKING_TABS.indexOf(a) - RANKING_TABS.indexOf(b))));

  // placar de agora
  const [tab, setTab] = useState<RankingTab>('all');
  const [view, setView] = useState<'week' | 'total'>('week');
  const [data, setData] = useState<PublicRanking | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    fetch(`/api/public/ranking/${encodeURIComponent(login)}?jogo=${tab}&periodo=${view === 'week' ? 'semana' : 'geral'}&limite=15`)
      .then((r) => (r.ok ? (r.json() as Promise<PublicRanking>) : null))
      .then((d) => alive && setData(d))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [login, tab, view, tick]);

  async function reset(period: 'week' | 'all') {
    const name = rankingTabInfo(tab).name;
    const what = tab === 'all' ? 'de todos os minigames' : `de ${name}`;
    if (!window.confirm(period === 'week' ? `Zerar o ranking da semana ${what}?` : `Apagar todo o ranking ${what} (semana e geral)? Não dá para desfazer.`)) return;
    try {
      await api('/api/ranking/reset', { tab, period });
      toast('Ranking zerado.', 'ok');
      setTick((n) => n + 1);
    } catch (err) {
      toast((err as Error).message, 'err');
    }
  }

  return (
    <>
      <section className="hero">
        <div>
          <h1>
            Ran<span>kings</span>
          </h1>
          <p>Cada minigame que termina soma pontos para quem jogou. Coloque o placar na live pelo OBS ou mande a página para o chat.</p>
        </div>
      </section>

      <div className="grid rank-grid">
        <div className="col">
          <Card title="Placar na live (OBS)" subtitle="Fonte de navegador com fundo transparente: mostra o top e vai trocando de minigame sozinho">
            <div className="field">
              <span className="field-label">Minigames que aparecem (em rodízio)</span>
              <div className="reward-games" role="group" aria-label="Minigames do placar">
                {RANKING_TABS.map((t) => {
                  const i = rankingTabInfo(t);
                  return (
                    <button key={t} type="button" aria-pressed={games.includes(t)} className={`chip-toggle ${games.includes(t) ? 'on' : ''}`} onClick={() => toggle(t)}>
                      {i.emoji} {i.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="rank-opts">
              <label className="field">
                <span className="field-label">Período</span>
                <select className="input" value={period} onChange={(e) => setPeriod(e.target.value as 'week' | 'total')}>
                  <option value="week">Esta semana</option>
                  <option value="total">Geral</option>
                </select>
              </label>
              <label className="field">
                <span className="field-label">Quantos aparecem</span>
                <select className="input" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                  {[3, 5, 8, 10].map((n) => (
                    <option key={n} value={n}>
                      Top {n}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Troca a cada</span>
                <select className="input" value={rotate} disabled={games.length < 2} onChange={(e) => setRotate(Number(e.target.value))}>
                  {[10, 15, 20, 30, 60].map((n) => (
                    <option key={n} value={n}>
                      {n} s
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Tema</span>
                <select className="input" value={theme} onChange={(e) => setTheme(e.target.value as 'escuro' | 'claro')}>
                  <option value="escuro">Escuro</option>
                  <option value="claro">Claro</option>
                </select>
              </label>
            </div>
            <div className="copy-row">
              <input className="input" readOnly value={obsUrl} onFocus={(e) => e.currentTarget.select()} aria-label="Link do placar para o OBS" />
              <button
                className="btn primary"
                onClick={async () => {
                  await copy(obsUrl);
                  toast('Link do OBS copiado!', 'ok');
                }}
              >
                Copiar
              </button>
            </div>
            <p className="muted foot-note">No OBS: Fontes → + → Navegador → cole o link. Tamanho sugerido: 420 × {limit > 5 ? 640 : 460}. Atualiza sozinho a cada 20 s.</p>
          </Card>

          <Card title="Página pública" subtitle="Todos os rankings, separados por minigame, para o chat ver fora da live">
            <div className="copy-row">
              <input className="input" readOnly value={pageUrl} onFocus={(e) => e.currentTarget.select()} aria-label="Link da página pública" />
              <button
                className="btn"
                onClick={async () => {
                  await copy(pageUrl);
                  toast('Link copiado!', 'ok');
                }}
              >
                Copiar
              </button>
              <a className="btn" href={pageUrl} target="_blank" rel="noreferrer">
                Abrir ↗
              </a>
            </div>
            <p className="muted foot-note">
              No chat, <kbd>!rankings</kbd> manda esse link. Bom para o painel da Twitch, o Discord e a bio.
            </p>
          </Card>
        </div>

        <div className="col">
          <Card title="Prévia do OBS" subtitle="Assim aparece na live (o xadrez é o fundo transparente)">
            <div className="obs-preview-box">
              <iframe key={obsUrl} src={obsUrl} title="Prévia do placar no OBS" />
            </div>
          </Card>
        </div>
      </div>

      <Card
        title="Ranking agora"
        subtitle="Pontos: 1º lugar 10 · 2º 6 · 3º 4 · time vencedor 5 · golpe final no boss 3 · cada partida 1. Chat simulado não entra."
        right={
          <div className="seg" role="radiogroup" aria-label="Período">
            {(['week', 'total'] as const).map((p) => (
              <button key={p} role="radio" aria-checked={view === p} className={view === p ? 'on' : ''} onClick={() => setView(p)}>
                {p === 'week' ? 'Semana' : 'Geral'}
              </button>
            ))}
          </div>
        }
      >
        <div className="audit-filters" role="tablist" aria-label="Minigame">
          {RANKING_TABS.map((t) => {
            const i = rankingTabInfo(t);
            const n = data?.tabs.find((x) => x.id === t)?.players ?? 0;
            return (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                {i.emoji} {i.name} {t !== 'all' && <small>{nf.format(n)}</small>}
              </button>
            );
          })}
        </div>
        {data?.rows.length ? (
          <table className="table rank-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Nome</th>
                <th className="num">Pontos</th>
                {tab !== 'fishing' && <th className="num">Vitórias</th>}
                {tab !== 'fishing' && <th className="num">Pódios</th>}
                <th className="num">{tab === 'fishing' ? 'Peixes' : 'Partidas'}</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r, i) => (
                <tr key={r.key}>
                  <td>{i < 3 ? ['🥇', '🥈', '🥉'][i] : `${i + 1}º`}</td>
                  <td>
                    <b>{r.name}</b>
                  </td>
                  <td className="num">{nf.format(r.score)}</td>
                  {tab !== 'fishing' && <td className="num">{nf.format(r.wins)}</td>}
                  {tab !== 'fishing' && <td className="num">{nf.format(r.podiums)}</td>}
                  <td className="num">{nf.format(r.games)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="empty">{view === 'week' ? 'Ninguém pontuou nesta semana.' : 'Ninguém pontuou ainda.'} O ranking começa a contar a partir de agora, a cada partida que termina.</p>
        )}
        {tab !== 'fishing' && me?.channel && (
          <div className="danger-zone">
            <button className="btn sm" onClick={() => void reset('week')}>
              Zerar semana
            </button>
            <button className="btn sm danger" onClick={() => void reset('all')}>
              Apagar tudo
            </button>
          </div>
        )}
      </Card>
    </>
  );
}
