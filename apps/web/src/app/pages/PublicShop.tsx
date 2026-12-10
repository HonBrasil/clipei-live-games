import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SHOP_RARITY, SHOP_SLOTS, type PublicShop, type ShopSlot } from '@clipei/shared';
import { Logo } from '../components/ui.tsx';
import { ShopItemArt } from '../components/ShopItemArt.tsx';

const nf = new Intl.NumberFormat('pt-BR');

/** Vitrine pública: o link que o bot manda quando alguém digita !loja. */
export function PublicShopPage() {
  const { login = '' } = useParams();
  const [shop, setShop] = useState<PublicShop | null>(null);
  const [error, setError] = useState('');
  const [slot, setSlot] = useState<ShopSlot | 'all'>('all');
  const [copied, setCopied] = useState('');

  useEffect(() => {
    fetch(`/api/public/shop/${encodeURIComponent(login)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 404 ? 'Não achamos esse canal.' : 'Não deu para abrir a loja agora.');
        return (await r.json()) as PublicShop;
      })
      .then((s) => {
        setShop(s);
        document.title = `Loja de ${s.channel.name} · Clipei`;
      })
      .catch((e: Error) => setError(e.message));
  }, [login]);

  const items = useMemo(() => (shop?.items ?? []).filter((i) => slot === 'all' || i.slot === slot).sort((a, b) => a.price - b.price), [shop, slot]);

  async function copy(cmd: string) {
    await navigator.clipboard.writeText(cmd).catch(() => undefined);
    setCopied(cmd);
    window.setTimeout(() => setCopied((c) => (c === cmd ? '' : c)), 1600);
  }

  return (
    <div className="pshop">
      <header className="pshop-top">
        <Link to="/" aria-label="Clipei Live Games">
          <Logo className="legal-logo" />
        </Link>
        <span className="pshop-tag">Loja do chat</span>
      </header>

      {error ? (
        <main className="pshop-empty">
          <h1>Ops!</h1>
          <p>{error}</p>
        </main>
      ) : !shop ? (
        <main className="pshop-empty">
          <p>Abrindo a loja…</p>
        </main>
      ) : (
        <main>
          <section className="pshop-hero">
            <h1>
              Loja de <span>{shop.channel.name}</span>
            </h1>
            <p>
              Junte {shop.emoji} {shop.currency} na live{shop.fishing.on || shop.expedition.on ? ' (assistindo, conversando e jogando os minigames)' : ''} e gaste em itens para o seu avatar{shop.fishing.on ? ' e na pescaria' : ''}. Uma moeda só para tudo: compre no chat do canal com <code>!comprar nome-do-item</code>.
            </p>
            {!shop.enabled && <p className="pshop-closed">A loja deste canal está fechada no momento.</p>}
            <div className="pshop-how">
              <div>
                <b>
                  {shop.emoji} {nf.format(shop.perWatch)}
                </b>
                <span>a cada {shop.watchMin} min assistindo</span>
              </div>
              <div>
                <b>
                  {shop.emoji} {nf.format(shop.perMessage)}
                </b>
                <span>por mensagem no chat</span>
              </div>
              {shop.fishing.on && (
                <div>
                  <b>🎣 {shop.fishing.pct}%</b>
                  <span>
                    dos pontos de cada peixe na <a href={shop.fishing.url}>pescaria</a>
                  </span>
                </div>
              )}
              {shop.expedition.on && shop.expedition.perKill > 0 && (
                <div>
                  <b>
                    ⚔️ {shop.emoji} {nf.format(shop.expedition.perKill)}
                  </b>
                  <span>por monstro na expedição</span>
                </div>
              )}
              <div>
                <b>!moedas</b>
                <span>mostra o seu saldo</span>
              </div>
            </div>
          </section>

          <nav className="pshop-filter" aria-label="Categorias">
            <button className={`chip ${slot === 'all' ? 'on' : ''}`} onClick={() => setSlot('all')}>
              Tudo
            </button>
            {SHOP_SLOTS.filter((s) => s.id !== 'pesca' || shop.fishing.on).map((s) => (
              <button key={s.id} className={`chip ${slot === s.id ? 'on' : ''}`} onClick={() => setSlot(s.id)}>
                {s.emoji} {s.name}
              </button>
            ))}
          </nav>

          <section className="pshop-grid">
            {items.map((i) => {
              const r = SHOP_RARITY[i.rarity];
              const cmd = `!comprar ${i.id}`;
              return (
                <article key={i.id} className="shop-item" style={{ ['--rar' as string]: r.color }}>
                  <div className="shop-art">
                    <ShopItemArt item={i} />
                  </div>
                  <div className="shop-item-info">
                    <b>{i.name}</b>
                    <span className="shop-rar">{r.name}</span>
                    {i.desc && <small className="shop-desc">{i.desc}</small>}
                  </div>
                  <div className="pshop-price">
                    {shop.emoji} {nf.format(i.price)}
                  </div>
                  <button className="pshop-copy" onClick={() => void copy(cmd)}>
                    {copied === cmd ? 'Copiado! Cole no chat' : cmd}
                  </button>
                </article>
              );
            })}
          </section>

          {shop.top.length > 0 && (
            <section className="pshop-top10">
              <h2>Mais {shop.currency} no canal</h2>
              <ol>
                {shop.top.map((t, i) => (
                  <li key={`${t.name}-${i}`}>
                    <span>{i + 1}</span>
                    <b>{t.name}</b>
                    <em>
                      {shop.emoji} {nf.format(t.coins)}
                    </em>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="pshop-tips">
            <h2>Comandos</h2>
            <p>
              {shop.fishing.on && (
                <>
                  <code>!comprar isca rara</code> usa na hora na pescaria ·{' '}
                </>
              )}
              <code>!itens</code> mostra o que você tem · <code>!usar espada</code> troca o item · <code>!tirar chapéu</code> tira (ou <code>!tirar tudo</code>) · <code>!avatar mago</code> escolhe o personagem
            </p>
          </section>

          <footer className="pshop-foot">
            Minigames e avatares do chat por <Link to="/">Clipei Live Games</Link>. Quer isso na sua live? <Link to="/entrar">Teste grátis</Link>.
          </footer>
        </main>
      )}
    </div>
  );
}
