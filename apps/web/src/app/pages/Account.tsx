import { useEffect, useState } from 'react';
import { TIER_INFO, cleanEmail } from '@clipei/shared';
import { Link } from 'react-router-dom';
import { api, fmtLeft } from '../api.ts';
import { Card } from '../components/ui.tsx';
import { FounderBadge } from '../components/plans.tsx';
import { useApp } from '../state.tsx';

export function Account() {
  const { me } = useApp();
  if (!me) return null;
  const ch = me.channel;
  return (
    <>
      <section className="hero">
        <div>
          <h1>
            Con<span>ta</span>
          </h1>
          <p>Seus dados na Clipei.</p>
        </div>
      </section>
      <div className="narrow account-cards">
        {ch ? (
          <Card title="Perfil">
            <div className="profile">
              {ch.avatar && <img src={ch.avatar} alt="" />}
              <div>
                <b>{ch.displayName}</b>
                <span>{me.primary === 'kick' ? `kick.com/${ch.login}` : me.primary === 'youtube' ? `YouTube · ${ch.displayName}` : `twitch.tv/${ch.login}`}</span>
              </div>
            </div>
            <dl className="facts">
              <dt>Plataforma de login</dt>
              <dd>{me.primary === 'kick' ? 'Kick' : me.primary === 'youtube' ? 'YouTube' : 'Twitch'}</dd>
              <dt>Plano</dt>
              <dd>
                {me.billing?.status === 'active'
                  ? me.billing.courtesy
                    ? 'Cortesia (Completo)'
                    : `${TIER_INFO[me.billing.plan ?? 'completo'].name} ${me.billing.cycle === 'yearly' ? 'anual' : 'mensal'}`
                  : me.billing?.status === 'trial'
                    ? `Teste grátis (faltam ${fmtLeft(me.billing.trialEndsAt - Date.now())})`
                    : 'Grátis'}
                {me.billing?.passUntil ? ' + Passe' : ''} · <Link to="/app/plano">gerenciar</Link>
              </dd>
              {me.billing?.founderNumber != null && (
                <>
                  <dt>Selo</dt>
                  <dd>
                    <FounderBadge n={me.billing.founderNumber} small />
                  </dd>
                </>
              )}
              <dt>Lutas jogadas</dt>
              <dd>{me.history.length}</dd>
            </dl>
            <div className="divider" />
            <button
              className="btn danger"
              onClick={async () => {
                await api('/api/auth/logout', {});
                location.href = '/';
              }}
            >
              Sair da conta
            </button>
          </Card>
        ) : (
          <Card title="Você está no modo demo">
            <p className="muted">Entre com a Twitch para salvar suas configurações e jogar com o seu chat.</p>
            <Link className="btn twitch" to="/entrar">
              Entrar
            </Link>
          </Card>
        )}
        {ch && <EmailCard />}
        {ch && (
          <Card title="Seus dados" subtitle="Privacidade e exclusão">
            <p className="muted">
              Veja o que guardamos na <Link to="/privacidade">Política de Privacidade</Link>. Para tirar o acesso da Clipei a uma plataforma, desconecte em <Link to="/app/conexoes">Conexões</Link>.
            </p>
            <button
              className="btn danger"
              style={{ marginTop: 12 }}
              onClick={async () => {
                const typed = window.prompt('Isso apaga sua conta na Clipei: conexões, configurações, clips, histórico e assinatura. Não dá para desfazer.\n\nDigite EXCLUIR para confirmar:');
                if (typed?.trim().toUpperCase() !== 'EXCLUIR') return;
                await api('/api/account/delete', { confirm: 'EXCLUIR' });
                location.href = '/';
              }}
            >
              Excluir minha conta
            </button>
          </Card>
        )}
      </div>
    </>
  );
}

/** E-mail para os avisos da assinatura: vem do login (Twitch/Kick) ou é digitado aqui. */
function EmailCard() {
  const { me, refresh, toast } = useApp();
  const saved = me?.contact?.email ?? '';
  const source = me?.contact?.source ?? null;
  const [value, setValue] = useState(saved);
  const [busy, setBusy] = useState(false);
  useEffect(() => setValue(saved), [saved]);
  const typed = value.trim();
  const valid = typed === '' || cleanEmail(typed) !== null;
  const changed = typed.toLowerCase() !== saved;

  async function save(email: string) {
    setBusy(true);
    try {
      await api('/api/account/email', { email });
      await refresh();
      toast(email ? 'E-mail salvo' : 'E-mail removido: você não recebe mais os avisos', 'ok');
    } catch (err) {
      toast((err as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="E-mail de contato" subtitle="Avisos da assinatura">
      <p className="muted">
        O pagamento não é automático. Avisamos por e-mail 5 dias antes, 2 dias antes e no dia em que a assinatura vence, para você não voltar ao plano Grátis sem querer. Não mandamos propaganda.
      </p>
      <form
        className="email-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && changed && !busy) void save(typed);
        }}
      >
        <label className="field">
          <span className="field-label">Seu e-mail</span>
          <input className="input" type="email" inputMode="email" autoComplete="email" maxLength={254} placeholder="voce@exemplo.com" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <button className="btn primary" type="submit" disabled={!valid || !changed || busy || typed === ''}>
          Salvar
        </button>
        {saved && (
          <button className="btn ghost" type="button" disabled={busy} onClick={() => void save('')}>
            Remover
          </button>
        )}
      </form>
      {!valid && <p className="email-note err">Esse e-mail não parece válido.</p>}
      {valid && saved && !changed && (
        <p className="email-note">{source === 'twitch' ? 'Veio da sua conta da Twitch. Pode trocar por outro se preferir.' : source === 'kick' ? 'Veio da sua conta da Kick. Pode trocar por outro se preferir.' : 'Os avisos vão para este e-mail.'}</p>
      )}
      {valid && !saved && !changed && <p className="email-note">{source === 'manual' ? 'Você removeu o e-mail: os avisos de vencimento aparecem só no painel.' : 'Sem e-mail, os avisos de vencimento aparecem só no painel.'}</p>}
    </Card>
  );
}
