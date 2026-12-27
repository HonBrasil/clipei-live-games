import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  brl,
  ESSENCIAL_PICKS,
  featureName,
  LOOP_GAME_INFO,
  LOOP_GAMES,
  PASSES,
  PARTNER_DISCOUNT,
  planOffer,
  TIER_INFO,
  tierCan,
  tierFor,
  TRIAL_DAYS,
  type AccessTier,
  type BillingCycle,
  type BillingView,
  type LoopGameId,
  type PassId,
  type PlanFeature,
  type PlanId,
} from '@clipei/shared';
import { api, fmtLeft } from '../api.ts';
import { trackCheckout } from '../pixel.ts';
import { Card } from '../components/ui.tsx';
import { CycleToggle, FounderBadge, FounderStrip, PassCards, TierCards } from '../components/plans.tsx';
import { useApp, useTick } from '../state.tsx';

const fmtDate = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
const PAY_METHOD: Record<string, string> = {
  pix: 'Pix',
  credit_card: 'cartão de crédito',
};

const fmtDateTime = (t: number) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function PlanPage() {
  const { me, toast, clockOffset, refresh } = useApp();
  const [params, setParams] = useSearchParams();
  const [pending, setPending] = useState(false);

  // volta da InfinitePay: /app/plano?pagamento=retorno&order_nsu=…&transaction_nsu=…&slug=…&receipt_url=…
  useEffect(() => {
    if (!params.get('pagamento') && !params.get('order_nsu')) return;
    const body = {
      order_nsu: params.get('order_nsu') ?? '',
      transaction_nsu: params.get('transaction_nsu') ?? '',
      slug: params.get('slug') ?? '',
      receipt_url: params.get('receipt_url') ?? '',
    };
    setParams({}, { replace: true });
    if (!body.order_nsu || !body.transaction_nsu) return;
    setPending(true);
    api<{ result: string; billing: BillingView | null }>('/api/billing/confirm', body)
      .then((r) => {
        if (r.result === 'activated' || r.result === 'already') {
          toast('Pagamento aprovado! Seu plano está ativo 🎉', 'ok');
          setPending(false);
          void refresh();
        }
      })
      .catch((err) => toast((err as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useTick(60_000);
  const [busy, setBusy] = useState<string | null>(null);
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [picks, setPicks] = useState<LoopGameId[]>([]);
  const [showPicks, setShowPicks] = useState(false);
  useEffect(() => setPicks(me?.billing?.picks ?? []), [me?.billing?.picks]);
  if (!me) return null;
  const b = me.billing;
  const paying = b?.status === 'active' && !b.courtesy;
  // Fundador paga com desconto; quem ainda não assinou também, enquanto houver vaga
  const discounted = b?.founderNumber != null || (me.founderSlotsLeft > 0 && !paying);
  const unlock = params.get('liberar') as PlanFeature | null;
  const passOn = b?.passUntil && b.passUntil > Date.now() + clockOffset ? b.passUntil : null;
  const picksLocked = b?.tier === 'essencial' && b.picksLockedUntil ? b.picksLockedUntil : null;
  const picksDirty = picks.join() !== (b?.picks ?? []).join();
  const picksOpen = showPicks || b?.tier === 'essencial' || b?.plan === 'essencial';

  async function checkout(body: { plan?: PlanId; cycle?: BillingCycle; pass?: PassId; test?: boolean }, key: string) {
    if (!me?.channel) return;
    setBusy(key);
    if (b && !body.test) {
      const item = body.pass ? { pass: body.pass } : { plan: body.plan ?? 'completo', cycle: body.cycle ?? 'monthly' };
      trackCheckout(me.channel.id, b, item, { founder: discounted, partner: !!me.referral });
    }
    try {
      const { url } = await api<{ url: string }>('/api/billing/checkout', body);
      location.href = url;
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function savePicks() {
    try {
      await api('/api/billing/picks', { picks });
      toast('Minigames do Essencial salvos.', 'ok');
      void refresh();
    } catch (err) {
      toast((err as Error).message);
    }
  }

  function buyEssencial() {
    if ((b?.picks.length ?? 0) < ESSENCIAL_PICKS || picksDirty) {
      setShowPicks(true);
      setTimeout(() => document.getElementById('essencial-picks')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      toast(`Escolha e salve os ${ESSENCIAL_PICKS} minigames do Essencial primeiro.`);
      return;
    }
    void checkout({ plan: 'essencial', cycle }, `essencial-${cycle}`);
  }

  const tierName = (t: AccessTier) => TIER_INFO[t].name;

  return (
    <>
      <section className="hero">
        <div>
          <h1>
            Pla<span>nos</span>
          </h1>
          <p>Comece grátis, pague só pelos minigames que usa no Essencial ou libere tudo no Completo.</p>
        </div>
        {b?.founderNumber != null && <FounderBadge n={b.founderNumber} />}
      </section>

      {unlock && b && !tierCan(b.tier, b.picks, unlock) && (
        <div className="banner plan-lock">
          <span className="plan-lock-icon" aria-hidden>
            🔒
          </span>
          <div className="grow">
            <b>Para liberar {featureName(unlock)}</b>
            <span>
              {tierFor(unlock) === 'essencial'
                ? `Escolha ${featureName(unlock)} entre os ${ESSENCIAL_PICKS} minigames do Essencial, assine o Completo ou compre um Passe.`
                : 'Assine o Completo ou compre um Passe de 24 horas ou 7 dias.'}
            </span>
          </div>
        </div>
      )}

      {!b ? (
        <div className="banner">
          <div className="grow">
            <b>Teste {TRIAL_DAYS} dias grátis, sem cartão</b>
            <span>Entre com a Twitch e o teste começa na hora, com todos os minigames liberados. Depois, continue no Grátis ou assine.</span>
          </div>
          <Link className="btn twitch" to="/entrar">
            Entrar com a Twitch
          </Link>
        </div>
      ) : (
        <div className="narrow-wide">
          <Card title="Sua assinatura">
            {b.status === 'trial' && (
              <div className="sub-state">
                <div className="sub-line">
                  <b>Teste grátis do Completo</b>
                  <span className="pill">Faltam {fmtLeft(b.trialEndsAt - (Date.now() + clockOffset))}</span>
                </div>
                <div className="meter" aria-hidden>
                  {/* parte do teste já usada, pelo relógio (não pelo dia arredondado) */}
                  <i style={{ width: `${Math.max(1, Math.min(100, (1 - (b.trialEndsAt - (Date.now() + clockOffset)) / (TRIAL_DAYS * 86_400_000)) * 100))}%` }} />
                </div>
                <span className="muted">Tudo liberado até {fmtDateTime(b.trialEndsAt)}. Não pedimos cartão: quando acabar, você continua no Grátis (Pescaria e Boss) ou assina.</span>
              </div>
            )}
            {b.status === 'active' && (
              <div className="sub-state">
                <div className="sub-line">
                  <b>{b.courtesy ? 'Cortesia da Clipei (Completo)' : `${tierName(b.plan ?? 'completo')} ${planOffer(b.cycle ?? 'monthly').name.toLowerCase()}`}</b>
                  <span className="pill ok">Ativo</span>
                </div>
                <span className="muted">
                  {b.courtesy ? `Liberado pela equipe até ${fmtDate(b.periodEnd!)}.` : `${brl(b.price ?? 0)} ${b.cycle === 'yearly' ? 'por ano' : 'por mês'} · válido até ${fmtDate(b.periodEnd!)}.`}
                  {b.legacy && ' Você mantém o preço de quando assinou.'}
                </span>
                {b.lastPayment && (
                  <span className="muted">
                    Último pagamento: {brl(b.lastPayment.amount)} em {fmtDate(b.lastPayment.at)}
                    {b.lastPayment.pass ? ` (${PASSES[b.lastPayment.pass].name})` : ''}
                    {b.lastPayment.method ? ` (${PAY_METHOD[b.lastPayment.method] ?? b.lastPayment.method}${b.lastPayment.installments > 1 ? ` em ${b.lastPayment.installments}x` : ''})` : ''}
                    {b.lastPayment.status !== 'approved' ? ' · devolvido' : ''}
                    {b.lastPayment.test ? ' · teste' : ''}.{' '}
                    {b.lastPayment.receiptUrl && (
                      <a href={b.lastPayment.receiptUrl} target="_blank" rel="noreferrer">
                        Ver comprovante
                      </a>
                    )}
                  </span>
                )}
                {!b.courtesy && b.daysLeft <= 7 && <span className="muted">Faltam {b.daysLeft} dias. Renove abaixo: renovar antes soma ao tempo que você já tem.</span>}
              </div>
            )}
            {b.status === 'expired' && (
              <div className="sub-state">
                <div className="sub-line">
                  <b>Plano Grátis</b>
                  <span className="pill">{b.periodEnd ? 'Assinatura vencida' : 'Teste encerrado'}</span>
                </div>
                <span className="muted">
                  Pescaria, Boss, sorteios, moedas e avatares continuam funcionando, com a marca da Clipei no overlay. Suas configurações dos outros minigames ficam salvas: ao assinar, tudo volta como
                  estava.
                </span>
              </div>
            )}
            {passOn && (
              <div className="sub-state pass-on">
                <div className="sub-line">
                  <b>⚡ Passe ativo: tudo do Completo liberado</b>
                  <span className="pill ok">até {fmtDateTime(passOn)}</span>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {pending && b?.status !== 'active' && !passOn && (
        <div className="banner">
          <div className="grow">
            <b>Pagamento em processamento</b>
            <span>Estamos conferindo o pagamento com a InfinitePay. Assim que ela confirmar, o plano ativa sozinho: pode fechar esta página.</span>
          </div>
        </div>
      )}
      {me.checkout.adminTest && (
        <div className="banner">
          <div className="grow">
            <b>🧪 Teste da integração (só admin)</b>
            <span>A InfinitePay não tem ambiente de teste. Este botão cria um pagamento real de R$ 1,00 que libera 1 mês do Completo na sua conta e aparece marcado como teste.</span>
          </div>
          <button className="btn" disabled={busy !== null} onClick={() => void checkout({ plan: 'completo', cycle: 'monthly', test: true }, 'test')}>
            Pagar R$ 1,00 de teste
          </button>
        </div>
      )}

      {!paying && <FounderStrip left={me.founderSlotsLeft} />}

      <div className="plans-head">
        <h2>Escolha seu plano</h2>
        <CycleToggle cycle={cycle} onChange={setCycle} />
      </div>
      <PartnerDiscount />
      <TierCards
        cycle={cycle}
        discounted={discounted}
        partner={!!me.referral}
        legacy={!!b?.legacy}
        current={b ? (passOn ? null : b.status === 'trial' ? null : b.tier) : null}
        action={(t) => {
          if (t === 'gratis')
            return (
              <button className="btn block" disabled>
                {b?.tier === 'gratis' ? 'Você está aqui' : 'Sempre disponível'}
              </button>
            );
          if (me.channel && !me.checkout.enabled)
            return (
              <button className="btn block" disabled>
                Pagamento online em breve
              </button>
            );
          if (!me.channel)
            return (
              <Link className={`btn ${t === 'completo' ? 'primary' : ''} block`} to="/entrar">
                Começar teste grátis
              </Link>
            );
          const key = `${t}-${cycle}`;
          const same = paying && (b?.plan ?? 'completo') === t;
          const label = busy === key ? 'Abrindo o pagamento…' : same ? `Renovar: +${cycle === 'monthly' ? '1 mês' : '12 meses'}` : paying ? `Mudar para ${tierName(t)}` : `Assinar ${tierName(t)}`;
          return (
            <button
              className={`btn ${t === 'completo' ? 'primary' : ''} block`}
              disabled={busy !== null}
              onClick={() => (t === 'essencial' ? buyEssencial() : void checkout({ plan: 'completo', cycle }, key))}
            >
              {label}
            </button>
          );
        }}
      />

      {me.channel && (
        <Card
          title={`Minigames do Essencial (${picks.length}/${ESSENCIAL_PICKS})`}
          subtitle={
            picksLocked
              ? `Você poderá trocar a partir de ${fmtDate(picksLocked)}. Completar a escolha é livre.`
              : `Escolha ${ESSENCIAL_PICKS}. Pescaria, Expedição, sorteios, moedas e avatares já vêm junto. Depois de completar, dá para trocar a cada 30 dias.`
          }
        >
          {picksOpen ? (
            <div id="essencial-picks">
              <div className="picks-grid" role="group" aria-label="Minigames do Essencial">
                {LOOP_GAMES.map((g) => {
                  const on = picks.includes(g);
                  const full = !on && picks.length >= ESSENCIAL_PICKS;
                  const fixed = !!picksLocked && (b?.picks ?? []).includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      aria-pressed={on}
                      className={`pick ${on ? 'on' : ''}`}
                      disabled={full || (fixed && on)}
                      title={fixed ? 'Troca liberada daqui a pouco' : undefined}
                      onClick={() => setPicks((p) => (on ? p.filter((x) => x !== g) : [...p, g]))}
                    >
                      <span aria-hidden>{LOOP_GAME_INFO[g].emoji}</span>
                      {LOOP_GAME_INFO[g].name}
                      {on && <i aria-hidden>✓</i>}
                    </button>
                  );
                })}
              </div>
              <div className="row-actions">
                <button className="btn primary" disabled={!picksDirty} onClick={() => void savePicks()}>
                  Salvar escolha
                </button>
                {picks.length === ESSENCIAL_PICKS && !picksDirty && b?.tier !== 'essencial' && (
                  <button className="btn" disabled={busy !== null} onClick={() => buyEssencial()}>
                    Assinar Essencial com esses
                  </button>
                )}
              </div>
            </div>
          ) : (
            <button className="btn" onClick={() => setShowPicks(true)}>
              Escolher os minigames do Essencial
            </button>
          )}
        </Card>
      )}

      <div className="plans-head">
        <h2>Passes</h2>
        <p className="muted">Live especial, subathon ou evento? Libere tudo por um tempo, sem assinar.</p>
      </div>
      <PassCards
        action={(pass) =>
          !me.channel ? (
            <Link className="btn" to="/entrar">
              Entrar
            </Link>
          ) : (
            <button className="btn" disabled={busy !== null || !me.checkout.enabled} onClick={() => void checkout({ pass }, pass)}>
              {busy === pass ? 'Abrindo…' : me.checkout.enabled ? 'Comprar' : 'Em breve'}
            </button>
          )
        }
      />
      <p className="muted foot-note">
        Pagamento por Pix ou cartão (até 12x) numa página segura da InfinitePay (a Clipei não vê os dados do cartão). Cada pagamento libera 1 mês ou 1 ano, sem cobrança automática: para continuar
        depois, é só renovar aqui. Renovar antes do fim soma ao tempo que você já tem. Mudou de plano no meio do período? Os dias que sobraram viram dias do plano novo, pelo valor de cada um. Passes
        somam ao passe que ainda estiver valendo.
      </p>
    </>
  );
}

/** Desconto do link de parceiro: mostra o que está valendo ou aceita o código (só antes do primeiro pagamento). */
function PartnerDiscount() {
  const { me, toast, refresh } = useApp();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  if (!me?.channel || !me.billing) return null;
  if (me.referral)
    return (
      <div className="partner-off">
        <span className="partner-off-pct">{Math.round(PARTNER_DISCOUNT * 100)}% OFF</span>
        <div className="grow">
          <b>Indicação de {me.referral.name}</b>
          <span>Desconto no primeiro pagamento do Essencial ou do Completo, até {fmtDate(me.referral.expiresAt)}. Não vale para os passes.</span>
        </div>
      </div>
    );
  // quem já pagou um plano não tem mais o desconto
  if (me.billing.periodEnd && !me.billing.courtesy) return null;
  if (!open)
    return (
      <button type="button" className="partner-ask" onClick={() => setOpen(true)}>
        Tem um código de parceiro?
      </button>
    );
  return (
    <form
      className="partner-form"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        api('/api/billing/referral', { code })
          .then(() => {
            toast('Código aplicado! O desconto já aparece nos planos.', 'ok');
            return refresh();
          })
          .catch((err: Error) => toast(err.message, 'err'))
          .finally(() => setBusy(false));
      }}
    >
      <input className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Código do parceiro" aria-label="Código do parceiro" maxLength={21} autoFocus autoComplete="off" />
      <button className="btn primary" disabled={busy || code.trim().length < 3}>
        Aplicar
      </button>
    </form>
  );
}
