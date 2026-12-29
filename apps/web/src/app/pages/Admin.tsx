import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { brl, LOOP_GAME_INFO, TIER_INFO, type AdminOverview, type BillingView, type FunnelDay, type FunnelSource, type FunnelStep } from '@clipei/shared';
import { api, nf } from '../api.ts';
import { Card, Status } from '../components/ui.tsx';
import { FounderBadge } from '../components/plans.tsx';
import { useApp } from '../state.tsx';

/** Painel de administração da Clipei (só logins em ADMIN_LOGINS). Começa pelo bot e pelos canais. */
export function Admin() {
  const { me, toast, refresh } = useApp();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<AdminOverview>('/api/admin/overview'));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    if (!me?.admin) return;
    void load();
    const t = setInterval(() => void load(), 10_000);
    return () => clearInterval(t);
  }, [me?.admin, load]);

  if (me && !me.admin) return <Navigate to="/app" replace />;

  const chans = data?.channels ?? [];
  const paying = chans.filter((c) => c.billing.status === 'active' && !c.billing.courtesy);
  const trials = chans.filter((c) => c.billing.status === 'trial').length;
  // receita recorrente mensal: anual conta 1/12
  const mrr = paying.reduce((a, c) => a + (c.billing.price ?? 0) / (c.billing.cycle === 'yearly' ? 12 : 1), 0);

  async function act(channelId: string, action: string) {
    try {
      await api('/api/admin/subscription', { channelId, action });
      toast('Assinatura atualizada', 'ok');
      void load();
    } catch (err) {
      toast((err as Error).message, 'err');
    }
  }

  return (
    <>
      <section className="hero">
        <div>
          <h1>
            Ad<span>min</span>
          </h1>
          <p>Área interna da Clipei. Os streamers não veem esta página.</p>
        </div>
      </section>

      {data?.openAdmin && (
        <div className="banner warn">
          <div className="grow">
            <b>Qualquer conta está entrando como admin</b>
            <span>
              Defina <code>ADMIN_LOGINS</code> no <code>.env</code> com o seu login da Twitch antes de publicar. Em produção, sem essa linha, ninguém é admin.
            </span>
          </div>
        </div>
      )}
      {error && (
        <div className="banner error">
          <div className="grow">
            <b>Não deu para carregar</b>
            <span>{error}</span>
          </div>
        </div>
      )}

      <div className="kpis">
        <div className="kpi">
          <span>Canais</span>
          <b>{nf.format(chans.length)}</b>
          <small>{nf.format(chans.filter((c) => c.overlays > 0).length)} com OBS aberto agora</small>
        </div>
        <div className="kpi">
          <span>Em teste</span>
          <b>{nf.format(trials)}</b>
          <small>7 dias, sem cartão</small>
        </div>
        <div className="kpi">
          <span>Assinantes</span>
          <b>{nf.format(paying.length)}</b>
          <small>
            {nf.format(paying.filter((c) => (c.billing.plan ?? 'completo') === 'completo').length)} Completo · {nf.format(paying.filter((c) => c.billing.plan === 'essencial').length)} Essencial ·{' '}
            {nf.format(chans.filter((c) => c.billing.tier === 'gratis').length)} no Grátis · Fundadores: {data?.founders.used ?? 0} de {data?.founders.total ?? 10}
          </small>
        </div>
        <div className="kpi">
          <span>Receita mensal</span>
          <b>{brl(mrr)}</b>
          <small>Anual conta como 1/12</small>
        </div>
      </div>

      <FunnelCard days={data?.funnel ?? []} />

      <div className="grid">
        <Card title="Conta do bot" subtitle="A mesma para todos os canais">
          <div className="conn">
            <div className="conn-logo bot">🤖</div>
            <div className="conn-info">
              <b>{data?.bot.name ?? 'Nenhuma conta conectada'}</b>
              <span>{data?.bot.connected ? `twitch.tv/${data.bot.login}` : 'Conecte a conta do bot (ex.: ClipeiBot)'}</span>
            </div>
            <a className="btn sm" href="/api/auth/twitch/login?as=bot">
              {data?.bot.connected ? 'Trocar' : 'Conectar'}
            </a>
          </div>
          {data?.bot.connected && data.bot.missingScopes.length > 0 && (
            <p className="chat-error">Faltam permissões no bot: {data.bot.missingScopes.join(', ')}. Clique em Trocar e autorize de novo.</p>
          )}
          <p className="muted" style={{ marginTop: 12 }}>
            Na tela da Twitch, entre com a <b>conta do bot</b>, não a sua. Depois de trocar, o bot volta a entrar nos chats de todos os canais sozinho.
          </p>
          {data?.platforms.kick && (
            <>
              <div className="conn" style={{ marginTop: 16 }}>
                <div className="conn-logo kick">K</div>
                <div className="conn-info">
                  <b>{me?.kick.botConnected ? me.kick.botName : 'Bot da Kick'}</b>
                  <span>{me?.kick.botConnected ? 'Fala nos chats da Kick de todos os canais' : 'Sem ele, o jogo fala pela conta de cada streamer'}</span>
                </div>
                <a className="btn sm" href="/api/auth/kick/login?as=bot">
                  {me?.kick.botConnected ? 'Trocar' : 'Conectar'}
                </a>
                {me?.kick.botConnected && (
                  <button
                    className="btn sm"
                    onClick={async () => {
                      await api('/api/admin/kick-bot/disconnect', {});
                      await refresh();
                      toast('Bot da Kick desconectado.');
                    }}
                  >
                    Remover
                  </button>
                )}
              </div>
              <p className="muted" style={{ marginTop: 8 }}>
                Na Kick, saia da sua conta e entre com a <b>conta do bot</b> (ex.: ClipeiBot) antes de autorizar. O bot da Kick é uma conta comum: peça aos streamers para não banir e, se o chat for só
                para seguidores, seguir o canal.
              </p>
            </>
          )}
        </Card>
        <Card title="Plataformas" subtitle="Chaves configuradas no servidor">
          <div className="conn-list">
            <div className="conn">
              <div className="conn-logo twitch">T</div>
              <div className="conn-info">
                <b>Twitch</b>
                <span>TWITCH_CLIENT_ID / SECRET</span>
              </div>
              <Status tone={data?.platforms.twitch ? 'ok' : 'wait'}>{data?.platforms.twitch ? 'Configurada' : 'Faltando'}</Status>
            </div>
            <div className="conn">
              <div className="conn-logo kick">K</div>
              <div className="conn-info">
                <b>Kick</b>
                <span>KICK_CLIENT_ID / SECRET · o bot é o dono do app</span>
              </div>
              <Status tone={data?.platforms.kick ? 'ok' : ''}>{data?.platforms.kick ? 'Configurada' : 'Desligada'}</Status>
            </div>
            <div className="conn">
              <div className="conn-logo yt">▶</div>
              <div className="conn-info">
                <b>YouTube</b>
                <span>
                  {me?.youtube.botConnected ? `Bot: ${me.youtube.botName}` : data?.platforms.youtube ? 'Conecte o canal do bot' : 'Em breve: liga com YOUTUBE_ENABLED=true após a aprovação do Google'}
                </span>
              </div>
              {data?.platforms.youtube ? (
                <a className="btn sm" href="/api/auth/youtube/login?as=bot">
                  {me?.youtube.botConnected ? 'Trocar bot' : 'Conectar bot'}
                </a>
              ) : (
                <Status tone="">Em breve</Status>
              )}
            </div>
            {data?.platforms.youtube && data.youtubeQuota && (
              <div className="yt-quota">
                <div className="yt-quota-head">
                  <b>Cota do YouTube hoje</b>
                  <span>
                    {data.youtubeQuota.units.toLocaleString('pt-BR')} de {data.youtubeQuota.limit.toLocaleString('pt-BR')} unidades
                  </span>
                </div>
                <div className="yt-quota-bar">
                  <i
                    style={{ width: `${Math.min(100, (data.youtubeQuota.units / data.youtubeQuota.limit) * 100)}%` }}
                    className={data.youtubeQuota.units / data.youtubeQuota.limit > 0.8 ? 'hot' : ''}
                  />
                </div>
                <small className="muted">
                  {data.youtubeQuota.sends}/{data.youtubeQuota.sendLimit} mensagens do bot (20 cada) · {data.youtubeQuota.streams} chats abertos (5 cada) · {data.youtubeQuota.checks} buscas de live (1
                  cada). Zera às 4h–5h de Brasília. Estimativa desde o último deploy.
                </small>
              </div>
            )}
          </div>
        </Card>
        <KickDiag />
      </div>

      <div style={{ marginTop: 20 }}>
        <Card title="Canais conectados" subtitle="Atualiza a cada 10 segundos · clique no canal para ver a auditoria (minigames, horários, lives)">
          {data?.channels.length ? (
            <div className="scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Canal</th>
                    <th>Plano</th>
                    <th>Plataformas</th>
                    <th>Chat</th>
                    <th>OBS</th>
                    <th className="num" title="Minigames nos últimos 7 dias">
                      Jogos 7d
                    </th>
                    <th>Última atividade</th>
                    <th>Desde</th>
                    <th aria-label="Ações" />
                  </tr>
                </thead>
                <tbody>
                  {data.channels.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link className="admin-chan" to={`/app/admin/canal/${encodeURIComponent(c.id)}`} title="Ver auditoria">
                          <b>{c.displayName}</b>
                          <small>{c.login} · ver auditoria →</small>
                        </Link>
                        {c.email ? (
                          <a className="admin-mail" href={`mailto:${c.email}`} title={`${c.email} · e-mail para os avisos da assinatura`}>
                            {c.email}
                          </a>
                        ) : (
                          c.billing.status === 'active' && !c.billing.courtesy && <small className="admin-mail none">sem e-mail: avise por fora</small>
                        )}
                      </td>
                      <td>
                        <PlanCell b={c.billing} />
                        {c.referredBy && <small className="admin-mail none">indicado por {c.referredBy}</small>}
                        {c.remindersSent.length > 0 && (
                          <small className="admin-mail none" title="Avisos de vencimento enviados por e-mail neste período">
                            ✉️ avisado: {[...c.remindersSent].sort((a, b) => b - a).map((d) => (d === 0 ? 'no dia' : `${d} dias antes`)).join(', ')}
                          </small>
                        )}
                      </td>
                      <td>{c.platforms.map((p) => (p === 'twitch' ? 'Twitch' : 'Kick')).join(' + ') || '—'}</td>
                      <td>
                        <Status tone={c.chatListening ? 'ok' : 'wait'}>{c.chatListening ? 'Ouvindo' : 'Fora'}</Status>
                      </td>
                      <td>
                        <Status tone={c.overlays ? 'ok' : ''}>{c.overlays ? 'Aberto' : 'Fechado'}</Status>
                      </td>
                      <td className="num">{nf.format(c.games7d)}</td>
                      <td>
                        {c.lastActiveAt ? (
                          <span title={new Date(c.lastActiveAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}>
                            {Date.now() - c.lastActiveAt < 90_000 ? 'agora' : ago(c.lastActiveAt)}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>{new Date(c.connectedAt).toLocaleDateString('pt-BR')}</td>
                      <td>
                        <select
                          className="row-select"
                          value=""
                          aria-label={`Ações para ${c.displayName}`}
                          onChange={(e) => {
                            if (e.target.value) void act(c.id, e.target.value);
                          }}
                        >
                          <option value="">Ações…</option>
                          <option value="monthly">Completo: pagamento mensal</option>
                          <option value="yearly">Completo: pagamento anual</option>
                          <option value="ess-monthly">Essencial: pagamento mensal</option>
                          <option value="ess-yearly">Essencial: pagamento anual</option>
                          <option value="pass24h">Passe de 24 horas</option>
                          <option value="pass7d">Passe de 7 dias</option>
                          <option value="courtesy">Cortesia (1 mês)</option>
                          <option value="trial7">+7 dias de teste</option>
                          <option value="expire">Encerrar acesso agora</option>
                          {c.billing.lastPayment?.status === 'approved' && <option value="refund">Último pagamento devolvido (desconta o período)</option>}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">Nenhum canal conectado ainda.</p>
          )}
        </Card>
      </div>
      <PartnersCard data={data} onChange={load} />
      <p className="muted foot-note">
        Pagamentos pela InfinitePay entram sozinhos (💳 na coluna do plano). Use as ações só para pagamentos feitos por fora: o período soma ao que já existe e os 10 primeiros pagantes viram
        Fundadores automaticamente. Devolveu um pagamento no app da InfinitePay? Marque aqui "Último pagamento devolvido" para descontar o período.
      </p>
    </>
  );
}

const FUNNEL_COLS: { step: FunnelStep; label: string; hint: string }[] = [
  { step: 'visita', label: 'Visitas', hint: 'Abriram a página inicial, um link de parceiro ou a tela de login' },
  { step: 'demo', label: 'Demo', hint: 'Abriram a demonstração' },
  { step: 'entrar', label: 'Tela de login', hint: 'Abriram a tela de login' },
  { step: 'levar', label: 'Levaram o link', hint: 'Abriram no navegador, enviaram ou copiaram o link' },
  { step: 'login', label: 'Tocaram em entrar', hint: 'Escolheram Twitch, Kick ou YouTube' },
  { step: 'conta', label: 'Contas novas', hint: 'Contas criadas' },
];
const FUNNEL_FILTERS: { id: FunnelSource | 'todos'; label: string }[] = [
  { id: 'todos', label: 'Tudo' },
  { id: 'meta', label: 'Instagram e Facebook' },
  { id: 'link', label: 'Link do celular' },
  { id: 'outros', label: 'Outros' },
];

/** Do site até a conta criada, por dia. Não depende do aviso de cookies. */
function FunnelCard({ days }: { days: FunnelDay[] }) {
  const [src, setSrc] = useState<FunnelSource | 'todos'>('todos');
  const shown = days.slice(0, 14);
  const total = (d: FunnelDay, step: FunnelStep) => (src === 'todos' ? Object.values(d.counts) : [d.counts[src]]).reduce((a, c) => a + (c?.[step] ?? 0), 0);
  return (
    <div style={{ marginBottom: 20 }}>
      <Card title="Do site até a conta" subtitle="Últimos 14 dias com movimento · só totais, sem cookies">
        <div className="seg funnel-seg" role="radiogroup" aria-label="Origem">
          {FUNNEL_FILTERS.map((f) => (
            <button key={f.id} role="radio" aria-checked={src === f.id} className={src === f.id ? 'on' : ''} onClick={() => setSrc(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
        {shown.length ? (
          <div className="scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Dia</th>
                  {FUNNEL_COLS.map((c) => (
                    <th key={c.step} className="num" title={c.hint}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <b>Total</b>
                  </td>
                  {FUNNEL_COLS.map((c) => (
                    <td key={c.step} className="num">
                      <b>{nf.format(shown.reduce((a, d) => a + total(d, c.step), 0))}</b>
                    </td>
                  ))}
                </tr>
                {shown.map((d) => (
                  <tr key={d.day}>
                    <td>{d.day.split('-').reverse().slice(0, 2).join('/')}</td>
                    {FUNNEL_COLS.map((c) => (
                      <td key={c.step} className="num">
                        {nf.format(total(d, c.step))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">Nenhuma visita contada ainda.</p>
        )}
        <p className="muted foot-note">
          Conta aberturas de página, não pessoas: quem volta soma de novo. "Instagram e Facebook" junta anúncio e link comum aberto nesses aplicativos. Robôs e contas logadas ficam de fora.
        </p>
      </Card>
    </div>
  );
}

/** Convidar parceiros e acompanhar as vendas de cada um. */
function PartnersCard({ data, onChange }: { data: AdminOverview | null; onChange: () => Promise<void> }) {
  const { toast, refresh } = useApp();
  const [id, setId] = useState('');
  const [code, setCode] = useState('');
  const partners = data?.partners ?? [];
  const active = new Set(partners.filter((p) => p.active).map((p) => p.channelId));
  const free = [...(data?.channels ?? [])].filter((c) => !active.has(c.id)).sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR'));

  async function send(body: { channelId: string; action: 'invite' | 'remove'; code?: string }, done: string) {
    try {
      await api('/api/admin/partner', body);
      toast(done, 'ok');
      setId('');
      setCode('');
      void onChange();
      void refresh();
    } catch (err) {
      toast((err as Error).message, 'err');
    }
  }

  return (
    <div style={{ marginTop: 20 }}>
      <Card title="Parceiros" subtitle="A sua conta de admin já tem a aba Parceiros; os outros só veem depois do seu convite. A pessoa precisa ter entrado na plataforma pelo menos uma vez">
        <form
          className="partner-invite"
          onSubmit={(e) => {
            e.preventDefault();
            void send({ channelId: id, action: 'invite', code }, 'Convite enviado: a aba Parceiros já aparece no painel dessa conta.');
          }}
        >
          <select className="input" value={id} aria-label="Canal para convidar" onChange={(e) => setId(e.target.value)}>
            <option value="">Escolha o canal…</option>
            {free.map((c) => (
              <option key={c.id} value={c.id}>
                {c.displayName}
              </option>
            ))}
          </select>
          <input className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Código (vazio = nome do canal)" aria-label="Código do parceiro" maxLength={20} />
          <button className="btn primary" disabled={!id}>
            Convidar
          </button>
        </form>
        {partners.length ? (
          <div className="scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Parceiro</th>
                  <th>Código</th>
                  <th className="num">Visitas</th>
                  <th className="num">Contas</th>
                  <th>Assinaturas</th>
                  <th className="num">Dias ganhos</th>
                  <th aria-label="Ações" />
                </tr>
              </thead>
              <tbody>
                {partners.map((p) => (
                  <tr key={p.channelId} className={p.active ? '' : 'off'}>
                    <td>
                      <b>{p.name}</b>
                      <small className="admin-mail none">{!p.active ? 'parceria encerrada' : p.acceptedAt ? `desde ${new Date(p.acceptedAt).toLocaleDateString('pt-BR')}` : 'convite enviado, ainda não aceitou'}</small>
                    </td>
                    <td>
                      <code>{p.code}</code>
                    </td>
                    <td className="num">{nf.format(p.clicks)}</td>
                    <td className="num">{nf.format(p.signups)}</td>
                    <td>
                      {p.sales.length
                        ? p.sales.slice(0, 5).map((s) => (
                            <small key={s.at} className="admin-mail none">
                              {s.name} · {TIER_INFO[s.plan].name} {s.cycle === 'yearly' ? 'anual' : 'mensal'} · {new Date(s.at).toLocaleDateString('pt-BR')}
                              {s.status === 'refunded' ? ' · devolvida' : ''}
                            </small>
                          ))
                        : '—'}
                      {p.sales.length > 5 && <small className="admin-mail none">e mais {p.sales.length - 5}</small>}
                    </td>
                    <td className="num">{nf.format(p.daysEarned)}</td>
                    <td>
                      {p.active ? (
                        <button className="btn sm" onClick={() => void send({ channelId: p.channelId, action: 'remove' }, 'Parceria encerrada. O link parou de dar desconto.')}>
                          Encerrar
                        </button>
                      ) : (
                        <button className="btn sm" onClick={() => void send({ channelId: p.channelId, action: 'invite' }, 'Parceria reativada.')}>
                          Reativar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">Nenhum parceiro ainda.</p>
        )}
      </Card>
    </div>
  );
}

interface KickDiagData {
  webhook: { lastAt: number; ok: number; badSignature: number };
  serverStartedAt: number;
  channels: { name: string; slug: string; events: string[]; missing: string[]; lastEventAt: number | null; live: boolean | null; error: string | null }[];
}

const ago = (t: number) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 60 ? `há ${s}s` : s < 3600 ? `há ${Math.round(s / 60)} min` : s < 86400 ? `há ${Math.round(s / 3600)} h` : `há ${Math.round(s / 86400)} dias`;
};

/** Diagnóstico da Kick: webhooks chegando? Eventos inscritos em cada canal? */
function KickDiag() {
  const { toast } = useApp();
  const [d, setD] = useState<KickDiagData | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async (fix = false) => {
    setBusy(true);
    try {
      setD(await api<KickDiagData>(`/api/admin/kick${fix ? '?fix=1' : ''}`));
      if (fix) toast('Inscrições da Kick conferidas e recriadas onde faltava.', 'ok');
    } catch (err) {
      toast((err as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const w = d?.webhook;
  return (
    <Card
      title="Diagnóstico da Kick"
      subtitle="A Kick manda o chat por webhook para o servidor"
      right={
        <button className="btn sm" disabled={busy} onClick={() => void load(true)}>
          {busy ? 'Conferindo…' : 'Conferir e recriar inscrições'}
        </button>
      }
    >
      {d && (
        <>
          <div className={`kick-diag ${w && w.ok > 0 ? 'ok' : 'bad'}`}>
            <b>{w && w.lastAt ? `Último webhook da Kick: ${ago(w.lastAt)}` : `Nenhum webhook da Kick desde que o servidor ligou (${ago(d.serverStartedAt)})`}</b>
            <span>{w ? `${w.ok} recebidos${w.badSignature ? ` · ${w.badSignature} com assinatura inválida` : ''}` : ''}</span>
          </div>
          {!w?.lastAt && (
            <p className="muted foot-note">
              Se alguém já escreveu no chat de um canal conectado e nada chegou, confira no app da Kick (kick.com → Settings → Developer → seu app): <b>Enable Webhooks</b> ligado e a URL{' '}
              <code>https://servidor-do-jogo-production.up.railway.app/api/webhooks/kick</code>.
            </p>
          )}
          <ul className="kick-diag-list">
            {d.channels.map((c) => (
              <li key={c.slug}>
                <span>
                  <b>{c.name}</b>
                  <small>
                    {c.live === true ? 'ao vivo · ' : ''}
                    {c.lastEventAt ? `último evento ${ago(c.lastEventAt)}` : 'nenhum evento recebido'}
                  </small>
                </span>
                <em className={c.error || c.missing.length ? 'bad' : 'ok'}>
                  {c.error ? c.error : c.missing.length ? `faltam ${c.missing.length} de ${c.events.length + c.missing.length} eventos` : `${c.events.length} eventos inscritos`}
                </em>
              </li>
            ))}
            {!d.channels.length && <li className="muted">Nenhum canal com Kick conectada.</li>}
          </ul>
        </>
      )}
    </Card>
  );
}

function PlanCell({ b }: { b: BillingView }) {
  const until = b.status === 'active' ? b.periodEnd : b.trialEndsAt;
  const label = b.status === 'active' ? (b.courtesy ? 'Cortesia' : `${TIER_INFO[b.plan ?? 'completo'].name} ${b.cycle === 'yearly' ? 'anual' : 'mensal'}`) : b.status === 'trial' ? 'Teste' : 'Grátis';
  return (
    <div className="plan-cell">
      <span className={`plan-chip ${b.status}`}>{label}</span>
      {b.founderNumber != null && <FounderBadge n={b.founderNumber} small />}
      <small>{b.status === 'expired' ? 'Pescaria + Boss' : `até ${new Date(until!).toLocaleDateString('pt-BR')}`}</small>
      {b.legacy && <small>preço antigo</small>}
      {b.plan === 'essencial' && b.picks.length > 0 && <small>{b.picks.map((g) => LOOP_GAME_INFO[g].emoji).join(' ')}</small>}
      {b.passUntil && <small>⚡ Passe até {new Date(b.passUntil).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small>}
      {b.lastPayment && (
        <small title={`Pagamento ${b.lastPayment.id} na InfinitePay`}>
          💳 {b.lastPayment.amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} em {new Date(b.lastPayment.at).toLocaleDateString('pt-BR')}
          {b.lastPayment.status !== 'approved' ? ' · devolvido' : ''}
          {b.lastPayment.test ? ' · teste' : ''}
        </small>
      )}
    </div>
  );
}
