import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { ConnectionHealth, HealthCheck, HealthTone } from '@clipei/shared';
import { useApp, useTick } from '../state.tsx';
import { Icon } from './icons.tsx';

const SUMMARY: Record<HealthTone, { label: string; hint: string }> = {
  ok: { label: 'Tudo certo', hint: 'O jogo está lendo e respondendo o seu chat.' },
  warn: { label: 'Atenção', hint: 'Funciona, mas tem algo para conferir.' },
  error: { label: 'Precisa de você', hint: 'Algo parou de funcionar. Veja abaixo como resolver.' },
  off: { label: 'Desligado', hint: 'Conecte uma plataforma para começar.' },
};

function Logo({ id }: { id: HealthCheck['id'] }) {
  if (id === 'obs')
    return (
      <div className="conn-logo bot" aria-hidden="true">
        <Icon name="overlay" size={18} />
      </div>
    );
  const cls = id === 'youtube' ? 'yt' : id;
  return (
    <div className={`conn-logo ${cls}`} aria-hidden="true">
      {id === 'twitch' ? 'T' : id === 'kick' ? 'K' : '▶'}
    </div>
  );
}

function ago(at: number) {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  return s < 5 ? 'agora' : s < 60 ? `há ${s} s` : `há ${Math.round(s / 60)} min`;
}

/** Card "Status da conexão": uma linha por plataforma, com o que fazer quando algo dá errado. */
export function ConnectionStatus({ health }: { health: ConnectionHealth | null }) {
  const { refreshHealth } = useApp();
  const [busy, setBusy] = useState(false);
  useTick(5000);
  if (!health) return null;
  const sum = SUMMARY[health.tone];
  const problems = health.checks.filter((c) => c.tone === 'error' || c.tone === 'warn').length;

  return (
    <section className={`card health tone-${health.tone}`} aria-labelledby="health-title" id="status">
      <div className="health-head">
        <div className={`health-badge ${health.tone}`} aria-hidden="true">
          {health.tone === 'ok' ? '✓' : health.tone === 'off' ? '–' : '!'}
        </div>
        <div className="grow">
          <h2 id="health-title">
            Status da conexão <span className={`health-pill ${health.tone}`}>{problems > 1 ? `${problems} alertas` : sum.label}</span>
          </h2>
          <p>{sum.hint}</p>
        </div>
        <button
          className="btn sm ghost"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await refreshHealth();
            setBusy(false);
          }}
          aria-label="Conferir de novo"
        >
          {busy ? 'Conferindo…' : `Conferido ${ago(health.checkedAt)}`}
        </button>
      </div>

      <ul className="health-list">
        {health.checks.map((c) => (
          <li key={c.id} className={`health-row ${c.tone}`}>
            <Logo id={c.id} />
            <div className="health-info">
              <div className="health-title">
                <i className={`health-dot ${c.tone}`} aria-hidden="true" />
                <b>{c.label}</b>
                <span>{c.title}</span>
              </div>
              {c.detail && <p>{c.detail}</p>}
              {c.action && c.tone !== 'ok' && (
                <Link className={`btn sm health-action ${c.tone === 'error' ? 'primary' : ''}`} to={c.action.to}>
                  {c.action.label} →
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="health-foot">
        <span aria-hidden="true">💾</span> Jogos e sorteios em andamento ficam salvos: se o servidor da Clipei reiniciar, eles continuam de onde pararam.
      </p>
    </section>
  );
}

const dismissKey = (c: HealthCheck) => `clipei-health-ok:${c.id}:${c.title}`;
const hidden = new Set<string>();
const dismissed = (c: HealthCheck) => {
  if (hidden.has(dismissKey(c))) return true;
  try {
    return Boolean(sessionStorage.getItem(dismissKey(c)));
  } catch {
    return false;
  }
};

/** Faixa no topo das outras páginas quando uma conexão quebra (o início já mostra o card inteiro). */
export function ConnectionBanner() {
  const { health } = useApp();
  const { pathname } = useLocation();
  const [, force] = useState(0);
  if (!health || ['/app', '/app/', '/app/conexoes'].includes(pathname)) return null;
  const issue = health.checks.find((c) => c.tone === 'error' && !dismissed(c));
  if (!issue) return null;
  return (
    <div className="banner error health-banner" role="alert">
      <div className="grow">
        <b>
          {issue.label}: {issue.title}
        </b>
        {issue.detail && <span>{issue.detail}</span>}
      </div>
      {issue.action && (
        <Link className="btn primary" to={issue.action.to}>
          {issue.action.label}
        </Link>
      )}
      <button
        className="btn ghost"
        onClick={() => {
          try {
            sessionStorage.setItem(dismissKey(issue), '1');
          } catch {
            /* sem armazenamento: some só até recarregar */
          }
          hidden.add(dismissKey(issue));
          force((x) => x + 1);
        }}
      >
        Entendi
      </button>
    </div>
  );
}
