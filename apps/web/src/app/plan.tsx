import { Link } from 'react-router-dom';
import { featureName, tierCan, tierFor, TIER_INFO, type AccessTier, type PlanFeature } from '@clipei/shared';
import { useApp } from './state.tsx';

/** O que o plano da conta libera (o modo demo mostra tudo). */
export function useAccess() {
  const { me } = useApp();
  const b = me?.channel ? me.billing : null;
  const tier: AccessTier = b?.tier ?? 'completo';
  const picks = b?.picks ?? [];
  return { tier, picks, can: (f: PlanFeature) => tierCan(tier, picks, f), billing: b };
}

/** Faixa no topo da página de um recurso fora do plano, com o caminho para liberar. */
export function PlanLock({ feature }: { feature: PlanFeature }) {
  const { can, tier } = useAccess();
  if (can(feature)) return null;
  const need = tierFor(feature);
  const name = featureName(feature);
  const text =
    need === 'essencial'
      ? tier === 'essencial'
        ? `${name} não está entre os seus minigames do Essencial. Troque um deles (a cada 30 dias), assine o Completo ou use um Passe para liberar tudo por um tempo.`
        : `${name} está no Essencial (você escolhe 3 minigames) e no Completo. Um Passe libera tudo por 24 horas ou 7 dias.`
      : `${name} é do plano Completo. Um Passe também libera tudo por 24 horas ou 7 dias.`;
  return (
    <div className="banner plan-lock" role="status">
      <span className="plan-lock-icon" aria-hidden>
        🔒
      </span>
      <div className="grow">
        <b>
          {name} não faz parte do plano {TIER_INFO[tier].name}
        </b>
        <span>{text} Você pode configurar tudo agora: as configurações ficam salvas.</span>
      </div>
      <Link className="btn primary" to={`/app/plano?liberar=${feature}`}>
        Ver planos
      </Link>
    </div>
  );
}

/** Selo curto para cards de jogo: "🔒 Completo" / "🔒 Essencial". */
export function lockLabel(f: PlanFeature) {
  const need = tierFor(f);
  return `🔒 ${TIER_INFO[need === 'gratis' ? 'completo' : need].name}`;
}
