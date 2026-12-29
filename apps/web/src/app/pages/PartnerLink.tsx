import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { GAMES, PARTNER_DISCOUNT, PARTNER_LINK_DAYS, TRIAL_DAYS, type BillingCycle, type MeResponse, type PublicPartner } from '@clipei/shared';
import { api } from '../api.ts';
import { countStep } from '../visits.ts';
import { CycleToggle, TierCards } from '../components/plans.tsx';
import { Logo } from '../components/ui.tsx';

const PCT = `${Math.round(PARTNER_DISCOUNT * 100)}%`;
const SHOW = ['boss', 'race', 'kite', 'penalty', 'royale', 'defense'];

/** /p/<código> — quem chega pelo link de um parceiro. Abrir a página já guarda o desconto. */
export function PartnerLinkPage() {
  const { code = '' } = useParams();
  const [state, setState] = useState<{ partner: PublicPartner; problem: 'self' | 'paid' | 'invalid' | null } | null>(null);
  const [error, setError] = useState('');
  const [me, setMe] = useState<MeResponse | null>(null);
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  useEffect(() => {
    countStep('visita');
    api<{ partner: PublicPartner; problem: 'self' | 'paid' | 'invalid' | null }>(`/api/public/partner/${encodeURIComponent(code)}/visit`, {})
      .then(setState)
      .catch((e: Error) => setError(e.message));
    api<MeResponse>('/api/me')
      .then(setMe)
      .catch(() => {});
  }, [code]);
  const logged = Boolean(me?.channel);
  const discount = Boolean(state && !state.problem);
  // o código vai junto para o desconto não se perder se a pessoa continuar em outro navegador
  const go = logged ? '/app/plano' : discount ? `/entrar?p=${encodeURIComponent(state!.partner.code)}` : '/entrar';
  const name = state?.partner.name;

  return (
    <div className="landing plink">
      <header className="l-nav">
        <Link to="/" aria-label="Clipei Live Games">
          <Logo className="l-logo" />
        </Link>
        <Link className="btn" to="/">
          Conhecer o site
        </Link>
      </header>

      <section className="plink-hero">
        <div className="plink-copy">
          {state && (
            <span className="plink-who">
              {state.partner.avatar && <img src={state.partner.avatar} alt="" />}
              Indicação de <b>{name}</b>
            </span>
          )}
          {error ? (
            <>
              <h1>Este link não está mais ativo</h1>
              <p>Sem problema: você ainda pode testar tudo por {TRIAL_DAYS} dias, sem cartão.</p>
            </>
          ) : (
            <>
              <h1>
                {PCT} de desconto para o seu chat <span>controlar a live</span>
              </h1>
              <p>
                Minigames na tela da sua live que o público comanda pelo chat da Twitch, da Kick ou do YouTube. Teste {TRIAL_DAYS} dias grátis, sem cartão. Se assinar, o primeiro pagamento sai com{' '}
                {PCT} de desconto.
              </p>
            </>
          )}
          <div className="l-cta">
            <Link className="btn primary lg" to={go}>
              {logged ? 'Ver planos com desconto' : 'Começar o teste grátis'}
            </Link>
          </div>
          {state?.problem === 'paid' && <p className="plink-note">Esta conta já assinou antes, e o desconto vale só no primeiro pagamento.</p>}
          {state?.problem === 'self' && <p className="plink-note">Este é o seu próprio link. Compartilhe com quem faz live: o desconto não vale para a sua conta.</p>}
          {discount && (
            <p className="plink-note ok">
              ✓ Desconto guardado por {PARTNER_LINK_DAYS} dias neste navegador. Vai assinar em outro aparelho? Digite o código <b>{state!.partner.code.toUpperCase()}</b> na página do Plano.
            </p>
          )}
        </div>
        <div className="plink-shots" aria-hidden="true">
          <img src="/games/kite.webp" alt="" width={960} height={540} />
          <img src="/games/race.webp" alt="" width={960} height={540} />
          <img src="/games/boss.webp" alt="" width={960} height={540} />
        </div>
      </section>

      <section className="l-band">
        <h2>O chat digita, a live se mexe</h2>
        <div className="plink-games">
          {SHOW.map((id) => {
            const g = GAMES.find((x) => x.id === id)!;
            return (
              <figure key={id}>
                <img src={`/games/${id}.webp`} alt={`${g.name} rodando numa live`} width={960} height={540} loading="lazy" decoding="async" />
                <figcaption>
                  <b>{g.name}</b>
                  <span>{g.tagline}</span>
                </figcaption>
              </figure>
            );
          })}
        </div>
      </section>

      <section className="l-band">
        <h2>{discount ? `Planos com os seus ${PCT}` : 'Planos'}</h2>
        <div className="plans-head center">
          <CycleToggle cycle={cycle} onChange={setCycle} />
        </div>
        <TierCards
          cycle={cycle}
          discounted={(me?.founderSlotsLeft ?? 0) > 0}
          partner={discount}
          action={(t) => (
            <Link className={`btn ${t === 'completo' ? 'primary' : ''} block`} to={go}>
              {logged ? 'Ver na minha conta' : t === 'gratis' ? 'Criar conta grátis' : `Testar ${TRIAL_DAYS} dias grátis`}
            </Link>
          )}
        />
      </section>

      <footer className="l-foot">
        <Logo className="l-foot-logo" />
        <span>Publicidade: {name ? `${name} tem parceria com a Clipei e ganha benefícios quando alguém assina por este link.` : 'página de indicação da Clipei Studio Digital.'}</span>
        <nav className="l-foot-links" aria-label="Institucional">
          <Link to="/privacidade">Privacidade</Link>
          <Link to="/termos">Termos</Link>
          <Link to="/entrar">Entrar</Link>
        </nav>
      </footer>
    </div>
  );
}
