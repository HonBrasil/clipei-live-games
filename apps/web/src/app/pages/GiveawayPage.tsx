import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { GiveawayConfig, GiveawayCorner, GiveawaySnapshot, Platform } from '@clipei/shared';
import { api, nf } from '../api.ts';
import { Card, Check, Options } from '../components/ui.tsx';
import { useApp, useTick } from '../state.tsx';

interface Entrant {
  key: string;
  name: string;
  tickets: number;
  platform: Platform;
}

const clock = (ms: number) => {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
const CORNERS: { id: GiveawayCorner; label: string }[] = [
  { id: 'top-left', label: '↖ Em cima, à esquerda' },
  { id: 'top-right', label: '↗ Em cima, à direita' },
  { id: 'bottom-left', label: '↙ Embaixo, à esquerda' },
  { id: 'bottom-right', label: '↘ Embaixo, à direita' },
];
const STATUS: Record<string, string> = { open: 'Inscrições abertas', closed: 'Inscrições fechadas', rolling: 'Roleta girando', winner: 'Ganhador na tela', done: 'Encerrado' };

export function GiveawayPage() {
  const { giveaway } = useApp();
  const active = giveaway && giveaway.status !== 'idle' && giveaway.status !== 'done';
  return (
    <>
      <section className="hero">
        <div>
          <p className="crumbs">
            <Link to="/app/jogos">Minigames</Link> / Sorteio do Chat
          </p>
          <h1>
            Sorteio do <span>Chat</span>
          </h1>
          <p>Abra um sorteio, o chat entra com um comando e a roleta escolhe o ganhador na tela, com confete. O sorteio é feito no servidor, de forma justa, e o ganhador confirma no chat.</p>
        </div>
      </section>
      <div className="grid">
        <div className="col">{active ? <LiveCard s={giveaway} /> : <NewCard last={giveaway} />}</div>
        <div className="col">
          {active ? <EntrantsCard s={giveaway} /> : <HistoryCard />}
          <CommandsCard />
        </div>
      </div>
    </>
  );
}

function NewCard({ last }: { last: GiveawaySnapshot | null }) {
  const { me, toast } = useApp();
  const saved = me!.settings.giveaway;
  const eco = me!.settings.economy;
  const [prize, setPrize] = useState('');
  const [cfg, setCfg] = useState<GiveawayConfig>(saved);
  const set = (p: Partial<GiveawayConfig>) => setCfg((c) => ({ ...c, ...p }));
  const [busy, setBusy] = useState(false);
  async function start() {
    setBusy(true);
    try {
      const { history: _h, ...config } = cfg;
      void _h;
      await api('/api/giveaway/start', { prize, config });
      toast('Sorteio aberto! O bot já avisou no chat 🎁', 'ok');
      setPrize('');
    } catch (err) {
      toast((err as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="Novo sorteio" subtitle="As escolhas ficam salvas para o próximo">
      {last?.status === 'done' && (
        <p className="gw-last">
          🏁 Último: <b>{last.prize}</b>
          {last.winners.filter((w) => w.claimed !== false).length ? ` · ${last.winners.filter((w) => w.claimed !== false).map((w) => w.name).join(', ')}` : ''}
        </p>
      )}
      <label className="field">
        <span className="field-label">Prêmio</span>
        <input className="input lg" value={prize} maxLength={80} placeholder="Ex.: Gift card Steam R$ 50" onChange={(e) => setPrize(e.target.value)} />
      </label>
      <div className="gw-form">
        <label className="field">
          <span className="field-label">Comando para entrar</span>
          <span className="gw-cmd">
            <em>!</em>
            <input className="input" value={cfg.command} maxLength={20} onChange={(e) => set({ command: e.target.value.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() })} />
          </span>
        </label>
        <label className="field">
          <span className="field-label">Ganhadores</span>
          <input className="input" inputMode="numeric" value={cfg.winners} onChange={(e) => set({ winners: Math.max(1, Math.min(20, Number(e.target.value.replace(/\D/g, '')) || 1)) })} />
        </label>
      </div>
      <div className="field">
        <span className="field-label">Inscrições abertas por</span>
        <Options tight name="gwmin" value={cfg.minutes} onChange={(v) => set({ minutes: v })} options={[1, 3, 5, 10, 0].map((v) => ({ value: v, label: v ? `${v} min` : 'Até eu fechar' }))} />
      </div>
      <div className="field">
        <span className="field-label">Quem pode entrar</span>
        <Options
          tight
          name="gwwho"
          value={cfg.who}
          onChange={(v) => set({ who: v })}
          options={[
            { value: 'all', label: 'Todo o chat' },
            { value: 'subs', label: 'Só subs' },
          ]}
        />
      </div>
      {cfg.who === 'all' && (
        <div className="field">
          <span className="field-label">Sorte dos subs</span>
          <Options tight name="gwluck" value={cfg.subLuck} onChange={(v) => set({ subLuck: v })} options={[1, 2, 3, 5].map((v) => ({ value: v, label: v === 1 ? 'Igual a todos' : `${v} ingressos` }))} />
        </div>
      )}
      <div className="field">
        <span className="field-label">O ganhador precisa responder no chat em</span>
        <Options tight name="gwclaim" value={cfg.claimSec} onChange={(v) => set({ claimSec: v })} options={[30, 60, 120, 0].map((v) => ({ value: v, label: v ? `${v}s` : 'Não precisa' }))} />
      </div>
      {eco.enabled && (
        <div className="gw-form">
          <label className="field">
            <span className="field-label">
              Ingresso extra ({eco.emoji} {eco.currency})
            </span>
            <input className="input" inputMode="numeric" value={cfg.coinTicket} onChange={(e) => set({ coinTicket: Math.min(1_000_000, Number(e.target.value.replace(/\D/g, '')) || 0) })} />
            <small className="muted">0 = não vende. Ex.: !{cfg.command} 2 compra 2 extras.</small>
          </label>
          <label className="field">
            <span className="field-label">Máximo por pessoa</span>
            <input className="input" inputMode="numeric" value={cfg.maxTickets} onChange={(e) => set({ maxTickets: Math.max(1, Math.min(100, Number(e.target.value.replace(/\D/g, '')) || 1)) })} />
          </label>
        </div>
      )}
      <div className="field">
        <span className="field-label">Cartão na tela durante as inscrições</span>
        <div className="gw-corners">
          {CORNERS.map((c) => (
            <button key={c.id} type="button" className={`gw-corner-btn ${cfg.corner === c.id ? 'on' : ''}`} aria-pressed={cfg.corner === c.id} onClick={() => set({ corner: c.id })}>
              <i className={`gw-dot gw-${c.id}`} />
              <span>{c.label}</span>
            </button>
          ))}
        </div>
      </div>
      <Check checked={cfg.modsEnter} onChange={(v) => set({ modsEnter: v })}>
        Mods também podem participar
      </Check>
      <div className="actions">
        <button className="btn primary lg" disabled={!prize.trim() || busy} onClick={() => void start()}>
          🎁 Abrir sorteio
        </button>
      </div>
      <p className="muted foot-note">Participar é sempre de graça (no máximo com as moedas do canal, que não valem dinheiro). Se o prêmio vier de uma marca ou empresa, confira as regras de promoção comercial antes.</p>
    </Card>
  );
}

function LiveCard({ s }: { s: GiveawaySnapshot }) {
  const { toast, clockOffset } = useApp();
  useTick(500);
  const now = Date.now() + clockOffset;
  const w = s.winners[s.winners.length - 1];
  const confirmed = s.winners.filter((x) => x.claimed === true).length;
  const missing = Math.max(0, s.winnersWanted - confirmed);
  const [sure, setSure] = useState(false);
  async function call(path: string, ok?: string) {
    try {
      await api(`/api/giveaway/${path}`, {});
      if (ok) toast(ok, 'ok');
    } catch (err) {
      toast((err as Error).message, 'err');
    }
  }
  return (
    <Card title={s.prize} subtitle={STATUS[s.status]} right={s.status === 'open' && <span className="pill live">{s.endsAt ? clock(s.endsAt - now) : 'Aberto'}</span>}>
      <div className="gw-live-nums">
        <div>
          <b>{nf.format(s.entries)}</b>
          <span>{s.entries === 1 ? 'pessoa' : 'pessoas'}</span>
        </div>
        <div>
          <b>{nf.format(s.tickets)}</b>
          <span>ingressos</span>
        </div>
        <div>
          <b>
            {confirmed}/{s.winnersWanted}
          </b>
          <span>ganhadores</span>
        </div>
      </div>

      {s.status === 'rolling' && <p className="gw-rolling">🎰 A roleta está girando na tela…</p>}

      {s.status === 'winner' && w && (
        <div className={`gw-panel-win ${w.claimed === true ? 'ok' : w.claimed === false ? 'out' : ''}`}>
          <span>🎉 {w.name}</span>
          <small>
            {w.claimed === true
              ? `Confirmou${w.message ? `: "${w.message}"` : ''}`
              : w.claimed === false
                ? 'Não respondeu a tempo'
                : w.claimEndsAt
                  ? `Esperando responder no chat · ${clock(w.claimEndsAt - now)}`
                  : 'Ganhou!'}
            {w.tickets > 1 ? ` · tinha ${w.tickets} ingressos` : ''}
          </small>
        </div>
      )}

      <div className="actions gw-actions">
        {s.status === 'open' && (
          <>
            <button className="btn" onClick={() => void call('close', 'Inscrições fechadas.')}>
              🔒 Fechar inscrições
            </button>
            <button className="btn primary" disabled={!s.entries} onClick={() => void call('draw')}>
              🎰 Sortear agora
            </button>
          </>
        )}
        {s.status === 'closed' && (
          <button className="btn primary lg" disabled={!s.entries} onClick={() => void call('draw')}>
            🎰 Sortear
          </button>
        )}
        {s.status === 'winner' && w && (
          <>
            {w.claimed !== true && (
              <button className={`btn ${w.claimed === false ? 'primary' : ''}`} onClick={() => void call('reroll')}>
                🎲 Sortear outro
              </button>
            )}
            {w.claimed === true && missing > 0 && (
              <button className="btn primary" onClick={() => void call('draw')}>
                🎰 Próximo ganhador ({missing} {missing === 1 ? 'falta' : 'faltam'})
              </button>
            )}
            <button className={`btn ${w.claimed === true && missing === 0 ? 'primary' : ''}`} onClick={() => void call('finish', 'Sorteio encerrado e salvo no histórico.')}>
              🏁 Encerrar sorteio
            </button>
          </>
        )}
      </div>
      {s.status !== 'rolling' && (
        <div className="gw-cancel">
          {sure ? (
            <>
              <span>Cancelar sem ganhador?</span>
              <button className="btn sm" onClick={() => setSure(false)}>
                Não
              </button>
              <button
                className="btn sm danger"
                onClick={() => {
                  setSure(false);
                  void call('cancel', 'Sorteio cancelado.');
                }}
              >
                Sim, cancelar
              </button>
            </>
          ) : (
            <button className="link-btn" onClick={() => setSure(true)}>
              Cancelar sorteio
            </button>
          )}
        </div>
      )}
      {s.winners.length > 1 && (
        <ul className="gw-winlist">
          {s.winners.map((x, i) => (
            <li key={`${x.key}-${i}`} className={x.claimed === true ? 'ok' : x.claimed === false ? 'out' : ''}>
              {x.claimed === true ? '✅' : x.claimed === false ? '⏰' : '⏳'} {x.name}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function EntrantsCard({ s }: { s: GiveawaySnapshot }) {
  const { toast } = useApp();
  const [list, setList] = useState<Entrant[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => {
    let alive = true;
    const load = () =>
      api<{ entrants: Entrant[] }>('/api/giveaway')
        .then((r) => alive && setList(r.entrants))
        .catch(() => undefined);
    void load();
    const t = window.setInterval(load, 2500);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [s.entries]);
  const shown = useMemo(() => (q ? list.filter((e) => e.name.toLowerCase().includes(q.toLowerCase())) : list), [list, q]);
  return (
    <Card title={`Inscritos (${nf.format(s.entries)})`} right={list.length > 8 && <input className="input sm" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />}>
      {shown.length ? (
        <ul className="gw-entrants">
          {shown.map((e) => (
            <li key={e.key}>
              <span>{e.name}</span>
              <small>
                {e.platform} · {e.tickets} {e.tickets === 1 ? 'ingresso' : 'ingressos'}
              </small>
              {(s.status === 'open' || s.status === 'closed') && (
                <button
                  className="icon-btn danger"
                  aria-label={`Tirar ${e.name} do sorteio`}
                  onClick={async () => {
                    await api('/api/giveaway/remove', { key: e.key });
                    setList((l) => l.filter((x) => x.key !== e.key));
                    toast(`${e.name} saiu do sorteio.`);
                  }}
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{q ? 'Ninguém com esse nome.' : `Ninguém entrou ainda. O chat entra com !${s.command}.`}</p>
      )}
    </Card>
  );
}

function HistoryCard() {
  const { me } = useApp();
  const h = me!.settings.giveaway.history;
  return (
    <Card title="Sorteios anteriores">
      {h.length ? (
        <ul className="ch-history">
          {h.map((x, i) => (
            <li key={i}>
              <span>
                <b>{x.prize}</b>
                <br />
                <small>{x.winners.length ? `🎉 ${x.winners.join(', ')}` : 'Sem ganhador'}</small>
              </span>
              <small>
                {new Date(x.at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} · {x.entries} pessoas
              </small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Os sorteios encerrados aparecem aqui.</p>
      )}
    </Card>
  );
}

function CommandsCard() {
  const { me } = useApp();
  const cmd = me!.settings.giveaway.command;
  return (
    <Card title="Comandos">
      <div className="cmds">
        <div className="cmd">
          <kbd>!{cmd}</kbd>
          <p>Entra no sorteio{me!.settings.economy.enabled && me!.settings.giveaway.coinTicket ? ` (!${cmd} 2 compra 2 ingressos extras com moedas)` : ''}.</p>
        </div>
        <div className="cmd">
          <kbd>!sorteio</kbd>
          <p>O bot conta qual é o prêmio e quantos já entraram.</p>
        </div>
        <div className="cmd">
          <kbd>!sorteio sortear</kbd>
          <p>Mods: fecha e gira a roleta.</p>
        </div>
        <div className="cmd">
          <kbd>!sorteio denovo</kbd>
          <p>Mods: sorteia outro (se o ganhador não respondeu).</p>
        </div>
        <div className="cmd">
          <kbd>!sorteio encerrar</kbd>
          <p>Mods: termina e salva no histórico. Também: !sorteio fechar, !sorteio cancelar.</p>
        </div>
      </div>
    </Card>
  );
}
