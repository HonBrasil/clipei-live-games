import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { AUDIT_KIND_INFO, AUDIT_SOURCE_LABEL, LOOP_GAME_INFO, auditEmoji, auditTitle, type AdminAudit as AuditData, type AuditEvent, type AuditKind } from '@clipei/shared';
import { api, nf } from '../api.ts';
import { Card } from '../components/ui.tsx';
import { useApp } from '../state.tsx';

const TZ = 'America/Sao_Paulo';
const DAY = 86_400_000;
const PERIODS = [
  { id: 1, label: 'Hoje' },
  { id: 7, label: '7 dias' },
  { id: 30, label: '30 dias' },
  { id: 90, label: '90 dias' },
] as const;
const FILTERS: { id: 'all' | AuditKind; label: string }[] = [
  { id: 'all', label: 'Tudo' },
  { id: 'game', label: '🎮 Minigames' },
  { id: 'fishing', label: '🎣 Pescaria' },
  { id: 'giveaway', label: '🎁 Sorteios' },
  { id: 'expedition', label: '🗺️ Expedição' },
  { id: 'live', label: '🔴 Lives' },
  { id: 'obs', label: '🖥️ OBS' },
  { id: 'panel', label: '🧭 Painel' },
  { id: 'login', label: '🔑 Entradas' },
];
/** O que conta como "usou a plataforma" (heatmap e dias ativos). */
const USE_KINDS: AuditKind[] = ['game', 'fishing', 'giveaway', 'expedition'];
const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const fmtTime = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const fmtDay = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const fmtDateTime = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' });
const partsFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' });
const WD: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** dia da semana, hora e chave do dia no horário de Brasília */
function sp(t: number) {
  const p = Object.fromEntries(partsFmt.formatToParts(t).map((x) => [x.type, x.value]));
  return { wd: WD[p.weekday] ?? 0, hour: Number(p.hour) % 24, day: `${p.year}-${p.month}-${p.day}` };
}

function dur(ms: number) {
  const m = Math.round(ms / 60_000);
  if (m < 1) return '< 1 min';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}h${String(m % 60).padStart(2, '0')}` : `${h}h`;
}

const hours = (ms: number) => (ms / 3_600_000).toLocaleString('pt-BR', { maximumFractionDigits: ms < 36_000_000 ? 1 : 0 });

/** início do dia de hoje em Brasília (para o filtro "Hoje") */
function startOfTodaySP(now: number) {
  const { hour } = sp(now);
  const d = new Date(now);
  return now - hour * 3_600_000 - d.getUTCMinutes() * 60_000 - d.getUTCSeconds() * 1000 - d.getUTCMilliseconds();
}

export function AdminAudit() {
  const { me } = useApp();
  const { id = '' } = useParams();
  const [data, setData] = useState<AuditData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<number>(7);
  const [filter, setFilter] = useState<'all' | AuditKind>('all');
  const [tests, setTests] = useState(false);
  const [limit, setLimit] = useState(120);

  useEffect(() => {
    if (!me?.admin) return;
    let alive = true;
    const load = () =>
      api<AuditData>(`/api/admin/audit/${encodeURIComponent(id)}`)
        .then((d) => alive && (setData(d), setError(null)))
        .catch((err: Error) => alive && setError(err.message));
    void load();
    const t = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [id, me?.admin]);

  useEffect(() => setLimit(120), [period, filter, tests]);

  const now = data?.now ?? Date.now();
  const since = period === 1 ? startOfTodaySP(now) : now - period * DAY;
  const inPeriod = useMemo(() => (data?.events ?? []).filter((e) => (e.end ?? now) >= since && (tests || !e.test)), [data, since, tests, now]);
  const stats = useMemo(() => summarize(inPeriod, since, now), [inPeriod, since, now]);
  const shown = useMemo(() => inPeriod.filter((e) => filter === 'all' || e.kind === filter), [inPeriod, filter]);
  const days = useMemo(() => groupByDay(shown.slice(0, limit)), [shown, limit]);

  if (me && !me.admin) return <Navigate to="/app" replace />;

  return (
    <>
      <section className="hero audit-hero">
        <div>
          <p className="crumbs">
            <Link to="/app/admin">Admin</Link> / Auditoria
          </p>
          <h1>{data ? data.channel.displayName : 'Auditoria'}</h1>
          <p>
            {data ? (
              <>
                @{data.channel.login} · {data.channel.platforms.map((p) => (p === 'twitch' ? 'Twitch' : p === 'kick' ? 'Kick' : 'YouTube')).join(' + ') || 'sem plataforma'} · conta desde{' '}
                {new Date(data.channel.connectedAt).toLocaleDateString('pt-BR')} · horários de Brasília
              </>
            ) : error ? (
              error
            ) : (
              'Carregando…'
            )}
          </p>
        </div>
      </section>

      <div className="audit-toolbar" role="toolbar" aria-label="Filtros da auditoria">
        <div className="seg" role="radiogroup" aria-label="Período">
          {PERIODS.map((p) => (
            <button key={p.id} role="radio" aria-checked={period === p.id} className={period === p.id ? 'on' : ''} onClick={() => setPeriod(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
        <label className="audit-check">
          <input type="checkbox" checked={tests} onChange={(e) => setTests(e.target.checked)} /> Incluir testes (chat simulado)
        </label>
        <button className="btn sm" disabled={!inPeriod.length} onClick={() => data && downloadCsv(data, inPeriod)}>
          ⬇ Exportar CSV
        </button>
      </div>

      <div className="audit-kpis">
        <Kpi label="Minigames" value={nf.format(stats.games)} hint={stats.games ? `${dur(stats.gameMs)} jogando` : 'nenhum no período'} />
        <Kpi label="Dias com uso" value={nf.format(stats.activeDays)} hint={stats.lastUse ? `último: ${fmtDateTime.format(stats.lastUse)}` : 'sem uso no período'} />
        <Kpi label="Pescaria" value={stats.fishingMs ? dur(stats.fishingMs) : '—'} hint={stats.fishingCasts ? `${nf.format(stats.fishingCasts)} pescas` : 'sem pescas'} />
        <Kpi label="Horas de live" value={stats.liveMs ? hours(stats.liveMs) : '—'} hint={stats.lives ? `${nf.format(stats.lives)} ${stats.lives === 1 ? 'live' : 'lives'}` : 'nenhuma detectada'} />
        <Kpi label="OBS aberto" value={stats.obsMs ? `${hours(stats.obsMs)} h` : '—'} hint={stats.panelMs ? `painel aberto ${dur(stats.panelMs)}` : 'painel não aberto'} />
      </div>

      <div className="grid audit-grid">
        <Card title="O que mais usou" subtitle="Minigames e sessões no período">
          {stats.usage.length ? (
            <ul className="audit-bars">
              {stats.usage.map((u) => (
                <li key={u.key} title={`${u.name}: ${nf.format(u.count)} ${u.unit} · ${dur(u.ms)}`}>
                  <span className="audit-bar-label">
                    <span aria-hidden>{u.emoji}</span> {u.name}
                  </span>
                  <span className="audit-bar-track">
                    <span className="audit-bar-fill" style={{ width: `${Math.max(3, (u.count / stats.usage[0].count) * 100)}%` }} />
                  </span>
                  <span className="audit-bar-val">
                    <b>{nf.format(u.count)}</b> <small>{dur(u.ms)}</small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Nada usado neste período.</p>
          )}
        </Card>
        <Card title="Horários de uso" subtitle={stats.peak ? `Mais ativo: ${WEEKDAYS[stats.peak.wd].toLowerCase()} às ${stats.peak.hour}h` : 'Minutos com minigame, pescaria, sorteio ou expedição'}>
          <Heatmap grid={stats.heat} />
        </Card>
      </div>

      <Card title="Linha do tempo" subtitle={`${nf.format(shown.length)} ${shown.length === 1 ? 'registro' : 'registros'} · guardamos os últimos ${data?.keepDays ?? 120} dias`}>
        <div className="audit-filters" role="tablist" aria-label="Tipo">
          {FILTERS.map((f) => {
            const n = f.id === 'all' ? inPeriod.length : inPeriod.filter((e) => e.kind === f.id).length;
            return (
              <button key={f.id} role="tab" aria-selected={filter === f.id} className={filter === f.id ? 'on' : ''} disabled={!n && f.id !== 'all'} onClick={() => setFilter(f.id)}>
                {f.label} <small>{nf.format(n)}</small>
              </button>
            );
          })}
        </div>
        {days.length ? (
          <div className="audit-days">
            {days.map((d) => (
              <section key={d.key} className="audit-day">
                <h3>
                  <span>{d.label}</span>
                  <small>{d.summary}</small>
                </h3>
                <ol className="audit-list">
                  {d.events.map((e, i) => (
                    <AuditRow key={`${e.kind}-${e.at}-${i}`} e={e} now={now} />
                  ))}
                </ol>
              </section>
            ))}
            {shown.length > limit && (
              <button className="btn" onClick={() => setLimit((l) => l + 200)}>
                Mostrar mais ({nf.format(shown.length - limit)})
              </button>
            )}
          </div>
        ) : (
          <p className="empty">{data ? 'Nenhum registro neste período.' : 'Carregando…'}</p>
        )}
      </Card>
      <p className="muted foot-note">
        A auditoria registra tudo desde 10/12/2026 às 10h51. Antes disso aparece só o que o sistema já guardava (marcado como “histórico”): bosses, sorteios, desafios e sessões de pescaria e expedição
        reconstruídas pelo último lance de cada pessoa. Duelos, corridas e os outros minigames anteriores não tinham registro. Live só é detectada em canais com Twitch, Kick ou YouTube conectados.
      </p>
    </>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="audit-kpi">
      <small>{label}</small>
      <b>{value}</b>
      <span>{hint}</span>
    </div>
  );
}

function AuditRow({ e, now }: { e: AuditEvent; now: number }) {
  const open = e.end === undefined && e.kind !== 'login';
  const end = e.end ?? now;
  const instant = e.kind === 'login' || (!open && end - e.at < 1000 && e.imported);
  const color = e.kind === 'game' ? AUDIT_KIND_INFO.game.color : AUDIT_KIND_INFO[e.kind].color;
  const people = e.people
    ? e.kind === 'live'
      ? `${nf.format(e.people)} no chat`
      : e.kind === 'giveaway'
        ? `${nf.format(e.people)} inscritos`
        : `${nf.format(e.people)} ${e.people === 1 ? 'pessoa' : 'pessoas'}`
    : null;
  const count = e.count && e.kind === 'fishing' ? `${nf.format(e.count)} pescas` : e.count && e.kind === 'live' ? `${nf.format(e.count)} mensagens` : null;
  return (
    <li className={`audit-row ${open ? 'is-open' : ''}`} style={{ ['--ak' as string]: color }}>
      <time dateTime={new Date(e.at).toISOString()} className="audit-time">
        {fmtTime.format(e.at)}
        {!instant && <small>{open ? 'agora' : fmtTime.format(end)}</small>}
      </time>
      <span className="audit-icon" aria-hidden>
        {auditEmoji(e)}
      </span>
      <div className="audit-what">
        <b>
          {auditTitle(e)}
          {e.kind === 'login' && e.detail ? ` ${e.detail}` : ''}
        </b>
        {e.detail && e.kind !== 'login' && <small>{e.detail}</small>}
        <span className="audit-tags">
          {open && <span className="audit-tag live">● acontecendo</span>}
          {!instant && <span className="audit-tag">⏱ {dur(end - e.at)}</span>}
          {people && <span className="audit-tag">👥 {people}</span>}
          {count && <span className="audit-tag">{count}</span>}
          {e.source && <span className="audit-tag">{AUDIT_SOURCE_LABEL[e.source]}</span>}
          {e.test && <span className="audit-tag warn">teste</span>}
          {e.imported && <span className="audit-tag">histórico</span>}
        </span>
      </div>
    </li>
  );
}

function Heatmap({ grid }: { grid: number[][] }) {
  const max = Math.max(1, ...grid.flat());
  const empty = grid.flat().every((v) => v === 0);
  return (
    <div className="audit-heat-wrap">
      <div className="audit-heat" role="table" aria-label="Minutos de uso por dia da semana e hora">
        <div role="row" className="audit-heat-row head">
          <span role="columnheader" />
          {Array.from({ length: 24 }, (_, h) => (
            <span key={h} role="columnheader" className="audit-heat-h">
              {h % 3 === 0 ? h : ''}
            </span>
          ))}
        </div>
        {grid.map((row, wd) => (
          <div role="row" key={wd} className="audit-heat-row">
            <span role="rowheader" className="audit-heat-wd">
              {WEEKDAYS[wd]}
            </span>
            {row.map((v, h) => (
              <span
                key={h}
                role="cell"
                className="audit-heat-cell"
                title={`${WEEKDAYS[wd]} ${h}h–${h + 1}h: ${v ? `${nf.format(Math.round(v))} min de uso` : 'sem uso'}`}
                aria-label={`${WEEKDAYS[wd]} ${h}h: ${Math.round(v)} min`}
                style={{ ['--a' as string]: v ? 0.18 + 0.82 * Math.sqrt(v / max) : 0 }}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="audit-heat-legend" aria-hidden>
        <span>menos</span>
        {[0.18, 0.4, 0.6, 0.8, 1].map((a) => (
          <i key={a} style={{ ['--a' as string]: a }} />
        ))}
        <span>mais</span>
      </div>
      {empty && <p className="muted audit-heat-empty">Sem uso registrado neste período.</p>}
    </div>
  );
}

// ─── Contas ──────────────────────────────────────────────────

function summarize(events: AuditEvent[], since: number, now: number) {
  const clip = (e: AuditEvent) => Math.max(0, Math.min(e.end ?? now, now) - Math.max(e.at, since));
  const sum = (k: AuditKind) => events.filter((e) => e.kind === k).reduce((a, e) => a + clip(e), 0);
  const games = events.filter((e) => e.kind === 'game');
  const fishing = events.filter((e) => e.kind === 'fishing');
  const use = events.filter((e) => USE_KINDS.includes(e.kind));

  // o que mais usou: cada minigame + pescaria, sorteio e expedição
  const usage = new Map<string, { key: string; name: string; emoji: string; count: number; ms: number; unit: string }>();
  for (const e of use) {
    const key = e.kind === 'game' ? `game:${e.game}` : e.kind;
    const u = usage.get(key) ?? {
      key,
      name: e.kind === 'game' && e.game ? LOOP_GAME_INFO[e.game].name : AUDIT_KIND_INFO[e.kind].name,
      emoji: auditEmoji(e),
      count: 0,
      ms: 0,
      unit: e.kind === 'game' ? 'partidas' : e.kind === 'giveaway' ? 'sorteios' : 'sessões',
    };
    u.count++;
    u.ms += clip(e);
    usage.set(key, u);
  }

  // minutos de uso por dia da semana × hora (Brasília)
  const heat = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  const activeDays = new Set<string>();
  const STEP = 5 * 60_000;
  for (const e of use) {
    const start = Math.max(e.at, since);
    const end = Math.min(e.end ?? now, now, start + DAY);
    activeDays.add(sp(start).day);
    if (end - start < STEP) {
      const s = sp(start);
      heat[s.wd][s.hour] += Math.max(1, (end - start) / 60_000);
      continue;
    }
    for (let t = start; t < end; t += STEP) {
      const s = sp(t);
      heat[s.wd][s.hour] += Math.min(STEP, end - t) / 60_000;
      activeDays.add(s.day);
    }
  }
  let peak: { wd: number; hour: number } | null = null;
  let best = 0;
  heat.forEach((row, wd) =>
    row.forEach((v, hour) => {
      if (v > best) {
        best = v;
        peak = { wd, hour };
      }
    }),
  );

  return {
    games: games.length,
    gameMs: games.reduce((a, e) => a + clip(e), 0),
    fishingMs: sum('fishing'),
    fishingCasts: fishing.reduce((a, e) => a + (e.count ?? 0), 0),
    liveMs: sum('live'),
    lives: events.filter((e) => e.kind === 'live').length,
    obsMs: sum('obs'),
    panelMs: sum('panel'),
    activeDays: activeDays.size,
    lastUse: use.length ? Math.max(...use.map((e) => e.end ?? now)) : null,
    usage: [...usage.values()].sort((a, b) => b.count - a.count || b.ms - a.ms),
    heat,
    peak: peak as { wd: number; hour: number } | null,
  };
}

function groupByDay(events: AuditEvent[]) {
  const out: { key: string; label: string; summary: string; events: AuditEvent[] }[] = [];
  for (const e of events) {
    const key = sp(e.at).day;
    let d = out[out.length - 1];
    if (!d || d.key !== key) {
      const label = fmtDay.format(e.at);
      d = { key, label: label.charAt(0).toUpperCase() + label.slice(1), summary: '', events: [] };
      out.push(d);
    }
    d.events.push(e);
  }
  for (const d of out) {
    const g = d.events.filter((e) => e.kind === 'game').length;
    const first = Math.min(...d.events.map((e) => e.at));
    const last = Math.max(...d.events.map((e) => e.end ?? e.at));
    d.summary = `${g ? `${g} ${g === 1 ? 'minigame' : 'minigames'} · ` : ''}${fmtTime.format(first)}–${fmtTime.format(last)}`;
  }
  return out;
}

function downloadCsv(data: AuditData, events: AuditEvent[]) {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [
    ['inicio', 'fim', 'duracao_min', 'tipo', 'minigame', 'origem', 'pessoas', 'contagem', 'detalhe', 'teste'],
    ...events.map((e) => [
      fmtDateTime.format(e.at),
      e.end ? fmtDateTime.format(e.end) : 'em andamento',
      e.end ? Math.round((e.end - e.at) / 60_000) : '',
      AUDIT_KIND_INFO[e.kind].name,
      e.kind === 'game' ? auditTitle(e) : '',
      e.source ? AUDIT_SOURCE_LABEL[e.source] : '',
      e.people ?? '',
      e.count ?? '',
      e.detail ?? '',
      e.test ? 'sim' : '',
    ]),
  ];
  const blob = new Blob(['﻿' + rows.map((r) => r.map(q).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `auditoria-${data.channel.login}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
