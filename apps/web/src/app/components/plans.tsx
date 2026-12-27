import type { ReactNode } from 'react';
import { brl, FOUNDER_DISCOUNT, FOUNDER_SLOTS, offerPrice, PARTNER_DISCOUNT, PASS_IDS, PASSES, PLAN_OFFERS, TIER_INFO, type AccessTier, type BillingCycle, type PassId } from '@clipei/shared';

/** Selo dos 10 primeiros assinantes. */
export function FounderBadge({ n, small }: { n?: number | null; small?: boolean }) {
  return (
    <span className={`founder-badge ${small ? 'sm' : ''}`} title="Um dos 10 primeiros assinantes da Clipei">
      ★ Fundador{n ? ` #${n}` : ''}
    </span>
  );
}

/** Faixa com as vagas de Fundador que restam (some quando acabam). */
export function FounderStrip({ left }: { left: number }) {
  if (left <= 0) return null;
  const used = FOUNDER_SLOTS - left;
  return (
    <div className="founder-strip">
      <FounderBadge />
      <div className="grow">
        <b>{left === 1 ? 'Última vaga' : `Restam ${left} de ${FOUNDER_SLOTS} vagas`} de Fundador</b>
        <span>
          Os {FOUNDER_SLOTS} primeiros assinantes ganham o selo para sempre e {Math.round(FOUNDER_DISCOUNT * 100)}% de desconto em todas as renovações.
        </span>
      </div>
      <div className="slots" aria-label={`${used} de ${FOUNDER_SLOTS} vagas ocupadas`}>
        {Array.from({ length: FOUNDER_SLOTS }, (_, i) => (
          <i key={i} className={i < used ? 'taken' : ''} />
        ))}
      </div>
    </div>
  );
}

/** Mensal / Anual, igual para os dois planos pagos. */
export function CycleToggle({ cycle, onChange }: { cycle: BillingCycle; onChange: (c: BillingCycle) => void }) {
  return (
    <div className="seg cycle-toggle" role="radiogroup" aria-label="Forma de pagamento">
      {PLAN_OFFERS.map((o) => (
        <button key={o.id} role="radio" aria-checked={cycle === o.id} className={cycle === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.name}
          {o.id === 'yearly' && <em>2 meses grátis</em>}
        </button>
      ))}
    </div>
  );
}

const TIERS: AccessTier[] = ['gratis', 'essencial', 'completo'];

/**
 * Os três planos lado a lado. O botão de cada card vem de quem usa.
 * `discounted` = preço de Fundador; `legacy` = preço antigo do Completo (quem já assinava);
 * `partner` = primeiro pagamento de quem veio pelo link de um parceiro.
 */
export function TierCards({
  cycle,
  discounted,
  legacy = false,
  partner = false,
  current,
  action,
}: {
  cycle: BillingCycle;
  discounted: boolean;
  legacy?: boolean;
  partner?: boolean;
  current?: AccessTier | null;
  action: (tier: AccessTier) => ReactNode;
}) {
  const months = cycle === 'yearly' ? 12 : 1;
  return (
    <div className="l-plans tier-cards">
      {TIERS.map((t) => {
        const info = TIER_INFO[t];
        const paid = t !== 'gratis';
        const full = paid ? offerPrice(cycle, false, t, false) : 0;
        const price = paid ? offerPrice(cycle, discounted, t, legacy && t === 'completo', partner) : 0;
        const after = paid ? offerPrice(cycle, discounted, t, legacy && t === 'completo') : 0;
        const hl = t === 'completo';
        return (
          <article key={t} className={`l-plan tier-card tier-${t} ${hl ? 'hl' : ''} ${current === t ? 'current' : ''}`}>
            {hl && <span className="tier-ribbon">Mais completo</span>}
            <div className="plan-top">
              <h3>{info.name}</h3>
              {current === t && <span className="tag active">Seu plano</span>}
            </div>
            <p className="tier-tagline">{info.tagline}</p>
            <div className="l-price">
              {paid && price < full && <s>{brl(full)}</s>}
              {paid ? brl(price) : 'R$ 0'}
              <small>{paid ? (months === 1 ? '/mês' : '/ano') : ' para sempre'}</small>
            </div>
            <p className="plan-sub">
              {!paid ? 'Sem cartão, sem prazo' : months > 1 ? `Equivale a ${brl(price / 12)} por mês` : 'Sem fidelidade'}
              {paid && legacy && t === 'completo' ? ' · seu preço de assinante antigo' : paid && discounted ? ` · ${Math.round(FOUNDER_DISCOUNT * 100)}% off de Fundador` : ''}
            </p>
            {paid && partner && (
              <p className="tier-partner">
                {Math.round(PARTNER_DISCOUNT * 100)}% off no primeiro pagamento. Depois, {brl(after)}.
              </p>
            )}
            <ul>
              {info.features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <div className="tier-action">{action(t)}</div>
          </article>
        );
      })}
    </div>
  );
}

/** Passes: pagamento único que libera o Completo por um tempo. */
export function PassCards({ action }: { action: (pass: PassId) => ReactNode }) {
  return (
    <div className="pass-cards">
      {PASS_IDS.map((id) => {
        const p = PASSES[id];
        return (
          <article key={id} className="pass-card">
            <span className="pass-icon" aria-hidden>
              {id === 'pass24h' ? '⚡' : '🎟️'}
            </span>
            <div className="grow">
              <b>{p.name}</b>
              <span>
                {p.note}: tudo do Completo liberado por {p.short}. Pagamento único, sem assinatura.
              </span>
            </div>
            <div className="pass-price">{brl(p.price)}</div>
            {action(id)}
          </article>
        );
      })}
    </div>
  );
}
