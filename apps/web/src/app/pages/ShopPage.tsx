import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SHOP_ITEMS, SHOP_RARITY, SHOP_SLOTS, shopPrice, type EconomyConfig, type ShopItem, type ShopSlot, type WalletRow } from '@clipei/shared';
import { api, nf } from '../api.ts';
import { Card, Check, Options, Switch } from '../components/ui.tsx';
import { ShopItemArt } from '../components/ShopItemArt.tsx';
import { useApp } from '../state.tsx';

const TABS = [
  { id: 'ganhos', label: 'Como ganhar' },
  { id: 'loja', label: 'Itens e preços' },
  { id: 'carteiras', label: 'Carteiras' },
  { id: 'comandos', label: 'Comandos' },
] as const;
type Tab = (typeof TABS)[number]['id'];

interface WalletsResponse {
  rows: WalletRow[];
  viewers: number;
  coins: number;
  items: number;
  shopUrl: string;
}

export function ShopPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.id === params.get('aba')) ? params.get('aba') : 'ganhos') as Tab;
  const { me, saveSettings, toast } = useApp();
  const cfg = me!.settings.economy;
  const avatarsOn = me!.settings.avatars.enabled;
  const shopUrl = `${location.origin}/loja/${encodeURIComponent((me!.channel?.login ?? '').toLowerCase())}`;
  return (
    <>
      <section className="hero">
        <div>
          <p className="crumbs">
            <Link to="/app/jogos">Minigames</Link> / Moedas e Loja
          </p>
          <h1>
            Moedas e <span>Loja</span>
          </h1>
          <p>
            Uma moeda só para todos os minigames: seu chat ganha {cfg.emoji} {cfg.currency} assistindo, conversando, apoiando, pescando e na Expedição, e gasta em chapéus, pets, capas e efeitos para o avatar e em iscas e varas para a pescaria. Tudo pelo chat, com !comprar.
          </p>
        </div>
        <div className="shop-hero">
          <label className="av-toggle">
            <Switch
              checked={cfg.enabled}
              onChange={async (v) => {
                await saveSettings({ economy: { enabled: v } });
                toast(v ? `Loja aberta! O chat já começa a juntar ${cfg.currency} ${cfg.emoji}` : 'Loja fechada. As moedas continuam guardadas.', v ? 'ok' : undefined);
              }}
              label="Moedas e Loja"
            />
            <b>{cfg.enabled ? 'Ligada' : 'Desligada'}</b>
          </label>
          {me!.channel && (
            <div className="shop-link">
              <span>Vitrine para o chat</span>
              <a href={shopUrl} target="_blank" rel="noreferrer">
                {shopUrl.replace(/^https?:\/\//, '')}
              </a>
              <button
                className="btn sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(shopUrl).catch(() => undefined);
                  toast('Link da loja copiado!', 'ok');
                }}
              >
                Copiar
              </button>
            </div>
          )}
        </div>
      </section>
      {cfg.enabled && !avatarsOn && (
        <div className="banner warn">
          <div className="grow">
            <b>Os itens aparecem nos Avatares do Chat</b>
            <span>As moedas funcionam sem eles, mas é nos avatares que o chat vê o que comprou.</span>
          </div>
          <Link className="btn" to="/app/jogos/avatars">
            Ligar avatares
          </Link>
        </div>
      )}
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={`tab ${tab === t.id ? 'on' : ''}`} onClick={() => setParams({ aba: t.id })}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'ganhos' ? <EarnTab /> : tab === 'loja' ? <ItemsTab /> : tab === 'carteiras' ? <WalletsTab /> : <CommandsTab />}
    </>
  );
}

/** Campo numérico que só salva ao sair do campo (sem salvar a cada tecla). */
function NumField({ label, value, min, max, suffix, onSave, help }: { label: string; value: number; min: number; max: number; suffix?: string; onSave: (v: number) => void; help?: string }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commit = () => {
    const n = Math.max(min, Math.min(max, Math.round(Number(v)) || 0));
    setV(String(n));
    if (n !== value) onSave(n);
  };
  return (
    <label className="field shop-num">
      <span className="field-label">{label}</span>
      <span className="shop-num-row">
        <input className="input" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ''))} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
        {suffix && <em>{suffix}</em>}
      </span>
      {help && <small className="muted">{help}</small>}
    </label>
  );
}

function EarnTab() {
  const { me, saveSettings } = useApp();
  const cfg = me!.settings.economy;
  const set = (p: Partial<EconomyConfig>) => saveSettings({ economy: p });
  const [name, setName] = useState(cfg.currency);
  const [emoji, setEmoji] = useState(cfg.emoji);
  useEffect(() => {
    setName(cfg.currency);
    setEmoji(cfg.emoji);
  }, [cfg.currency, cfg.emoji]);
  const hour = Math.floor(60 / cfg.watchMin) * cfg.perWatch;
  const talk = Math.floor(3600 / cfg.messageCooldownSec) * cfg.perMessage;
  return (
    <div className="grid">
      <div className="col">
        <Card title="A moeda do canal">
          <div className="shop-currency">
            <label className="field">
              <span className="field-label">Emoji</span>
              <input className="input" value={emoji} maxLength={8} onChange={(e) => setEmoji(e.target.value)} onBlur={() => emoji !== cfg.emoji && set({ emoji })} />
            </label>
            <label className="field">
              <span className="field-label">Nome (no plural)</span>
              <input className="input" value={name} maxLength={20} placeholder="moedas" onChange={(e) => setName(e.target.value)} onBlur={() => name !== cfg.currency && set({ currency: name })} />
            </label>
          </div>
          <div className="shop-ideas">
            {[
              ['🪙', 'moedas'],
              ['💎', 'cristais'],
              ['🍪', 'biscoitos'],
              ['⭐', 'estrelas'],
              ['🔥', 'brasas'],
            ].map(([e, n]) => (
              <button key={n} className="chip" onClick={() => set({ emoji: e, currency: n })}>
                {e} {n}
              </button>
            ))}
          </div>
        </Card>
        <Card title="Quanto rende" subtitle="Estimativa para quem fica 1 hora na live">
          <div className="shop-estimate">
            <div>
              <b>
                {cfg.emoji} {nf.format(hour)}
              </b>
              <span>só assistindo</span>
            </div>
            <div>
              <b>
                {cfg.emoji} {nf.format(hour + talk)}
              </b>
              <span>assistindo e falando</span>
            </div>
            <div>
              <b>
                {cfg.emoji} {nf.format((hour + talk) * cfg.subMultiplier)}
              </b>
              <span>sendo sub</span>
            </div>
          </div>
          <p className="muted foot-note">Os itens custam de 150 a 3.000. Com os valores padrão, um espectador fiel compra algo legal em 1 ou 2 lives.</p>
        </Card>
      </div>
      <div className="col">
        <Card title="Ganhos">
          <div className="shop-nums">
            <NumField label="Assistindo: a cada" value={cfg.watchMin} min={1} max={60} suffix="min" onSave={(v) => set({ watchMin: v })} />
            <NumField label="ganha" value={cfg.perWatch} min={0} max={10000} suffix={cfg.currency} onSave={(v) => set({ perWatch: v })} />
            <NumField label="Por mensagem" value={cfg.perMessage} min={0} max={1000} suffix={cfg.currency} onSave={(v) => set({ perMessage: v })} />
            <NumField label="No máximo uma a cada" value={cfg.messageCooldownSec} min={5} max={600} suffix="seg" onSave={(v) => set({ messageCooldownSec: v })} help="Evita ganhar com spam." />
            <NumField label="Bônus por sub ou presente" value={cfg.subBonus} min={0} max={100000} suffix={cfg.currency} onSave={(v) => set({ subBonus: v })} />
            <NumField label="Bônus a cada 100 bits / Kicks" value={cfg.bitsPer100} min={0} max={100000} suffix={cfg.currency} onSave={(v) => set({ bitsPer100: v })} />
          </div>
          <div className="field">
            <span className="field-label">Subs ganham</span>
            <Options tight name="submul" value={cfg.subMultiplier} onChange={(v) => set({ subMultiplier: v })} options={[1, 2, 3].map((v) => ({ value: v, label: v === 1 ? 'Igual' : `${v}× mais` }))} />
          </div>
          <div className="av-checks">
            <Check checked={cfg.onlyLive} onChange={(v) => set({ onlyLive: v })}>
              Só ganha com a live no ar
            </Check>
            <Check checked={cfg.gifts} onChange={(v) => set({ gifts: v })}>
              Espectadores podem doar entre si (!doar @fulano 50)
            </Check>
          </div>
          <p className="muted foot-note">"Assistindo" conta quem está no chat: na Twitch, até quem não fala (com a permissão de ver quem está no chat); na Kick e no YouTube, quem falou nos últimos minutos.</p>
        </Card>
        <MinigamesEarnCard />
      </div>
    </div>
  );
}

/** Loja única: o que os minigames rendem de moedas. */
function MinigamesEarnCard() {
  const { me, saveSettings } = useApp();
  const cfg = me!.settings.economy;
  const fishing = me!.settings.fishing;
  const exp = me!.settings.expedition;
  return (
    <Card title="Nos minigames" subtitle="Uma moeda só para tudo: o que o chat ganha jogando gasta na mesma loja">
      <div className="earn-games">
        <div className={`earn-game ${fishing.enabled ? '' : 'is-off'}`}>
          <span className="earn-ico">🎣</span>
          <div>
            <b>Pescaria</b>
            <small>{fishing.enabled ? `Cada peixe dá ${cfg.fishPct}% dos pontos em ${cfg.currency} (comum ≈ ${Math.round((10 * cfg.fishPct) / 100)}, lendário ≈ ${Math.round((500 * cfg.fishPct) / 100)}). Iscas e varas à venda na loja.` : 'Desligada. Ligue para o chat ganhar moedas pescando e comprar iscas e varas.'}</small>
          </div>
          {fishing.enabled ? (
            <NumField label="% dos pontos" value={cfg.fishPct} min={0} max={500} suffix="%" onSave={(v) => saveSettings({ economy: { fishPct: v } })} />
          ) : (
            <Link className="btn sm" to="/app/jogos/fishing">
              Abrir
            </Link>
          )}
        </div>
        <div className={`earn-game ${exp.enabled ? '' : 'is-off'}`}>
          <span className="earn-ico">⚔️</span>
          <div>
            <b>Expedição do Chat</b>
            <small>{exp.enabled ? `${exp.coinsPerKill} ${cfg.currency} por monstro para cada herói presente (chefe vale 10×).` : 'Desligada.'}</small>
          </div>
          <Link className="btn sm" to="/app/jogos/expedition?aba=regras">
            {exp.enabled ? 'Ajustar' : 'Abrir'}
          </Link>
        </div>
      </div>
    </Card>
  );
}

function ItemsTab() {
  const { me, saveSettings, toast } = useApp();
  const cfg = me!.settings.economy;
  const [slot, setSlot] = useState<ShopSlot | 'all'>('all');
  const items = useMemo(() => SHOP_ITEMS.filter((i) => slot === 'all' || i.slot === slot), [slot]);
  const custom = Object.keys(cfg.items).length;
  return (
    <>
      <div className="shop-filter">
        <button className={`chip ${slot === 'all' ? 'on' : ''}`} onClick={() => setSlot('all')}>
          Tudo ({SHOP_ITEMS.length})
        </button>
        {SHOP_SLOTS.map((s) => (
          <button key={s.id} className={`chip ${slot === s.id ? 'on' : ''}`} onClick={() => setSlot(s.id)}>
            {s.emoji} {s.name}
          </button>
        ))}
        {custom > 0 && (
          <button
            className="link-btn"
            onClick={async () => {
              await saveSettings({ economy: { items: Object.fromEntries(SHOP_ITEMS.map((i) => [i.id, { price: i.price, off: false }])) } });
              toast('Preços e itens voltaram ao padrão.');
            }}
          >
            Voltar tudo ao padrão
          </button>
        )}
      </div>
      {(slot === 'pesca' || slot === 'all') && !me!.settings.fishing.enabled && (
        <p className="muted foot-note">🎣 Os itens de pescaria só aparecem para o chat com a <Link to="/app/jogos/fishing">Pescaria</Link> ligada.</p>
      )}
      <div className="shop-grid">
        {items.map((i) => (
          <ItemCard key={i.id} item={i} cfg={cfg} onChange={(p) => saveSettings({ economy: { items: { [i.id]: p } } })} />
        ))}
      </div>
    </>
  );
}

function ItemCard({ item, cfg, onChange }: { item: ShopItem; cfg: EconomyConfig; onChange: (p: { price?: number; off?: boolean }) => void }) {
  const { price, off } = shopPrice(cfg, item);
  const r = SHOP_RARITY[item.rarity];
  const [v, setV] = useState(String(price));
  useEffect(() => setV(String(price)), [price]);
  return (
    <div className={`shop-item ${off ? 'is-off' : ''}`} style={{ ['--rar' as string]: r.color }}>
      <div className="shop-art">
        <ShopItemArt item={item} />
      </div>
      <div className="shop-item-info">
        <b>{item.name}</b>
        <span className="shop-rar">{r.name}</span>
        {item.desc && <small className="shop-desc">{item.desc}</small>}
      </div>
      <div className="shop-item-price">
        <span>{cfg.emoji}</span>
        <input
          className="input sm"
          inputMode="numeric"
          aria-label={`Preço de ${item.name}`}
          value={v}
          onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ''))}
          onBlur={() => {
            const n = Math.max(0, Math.min(1_000_000, Number(v) || 0));
            if (n !== price) onChange({ price: n });
          }}
        />
        <Switch checked={!off} onChange={(on) => onChange({ off: !on })} label={`${item.name} à venda`} />
      </div>
      <code className="shop-cmd">!comprar {item.id}</code>
    </div>
  );
}

function WalletsTab() {
  const { me, toast } = useApp();
  const cfg = me!.settings.economy;
  const [q, setQ] = useState('');
  const [data, setData] = useState<WalletsResponse | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const load = (query = q) =>
    api<WalletsResponse>(`/api/economy/wallets?q=${encodeURIComponent(query)}`)
      .then(setData)
      .catch(() => undefined);
  useEffect(() => {
    const t = window.setTimeout(() => void load(q), 250);
    return () => window.clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  async function adjust(row: WalletRow, amount: number) {
    try {
      await api('/api/economy/adjust', { key: row.key, amount });
      toast(`${row.name} ${amount > 0 ? 'ganhou' : 'perdeu'} ${nf.format(Math.abs(amount))} ${cfg.currency}.`, 'ok');
      void load();
    } catch (err) {
      toast((err as Error).message, 'err');
    }
  }
  return (
    <div className="grid one">
      <div className="shop-stats">
        <div>
          <b>{nf.format(data?.viewers ?? 0)}</b>
          <span>espectadores com carteira</span>
        </div>
        <div>
          <b>
            {cfg.emoji} {nf.format(data?.coins ?? 0)}
          </b>
          <span>{cfg.currency} em circulação</span>
        </div>
        <div>
          <b>{nf.format(data?.items ?? 0)}</b>
          <span>itens comprados</span>
        </div>
      </div>
      <Card title="Ranking" right={<input className="input sm" placeholder="Buscar nome…" value={q} onChange={(e) => setQ(e.target.value)} />}>
        {data?.rows.length ? (
          <div className="shop-table" role="table">
            {data.rows.map((r, i) => (
              <div key={r.key} className="shop-row" role="row">
                <span className="shop-pos">{i + 1}</span>
                <span className="shop-name">
                  <b>{r.name}</b>
                  <small>
                    {r.platform} · {r.items} {r.items === 1 ? 'item' : 'itens'} · ganhou {nf.format(r.total)} no total
                  </small>
                </span>
                <span className="shop-coins">
                  {cfg.emoji} {nf.format(r.coins)}
                </span>
                <span className="shop-adj">
                  <button className="icon-btn" aria-label={`Tirar 100 de ${r.name}`} onClick={() => void adjust(r, -100)}>
                    −
                  </button>
                  <button className="icon-btn" aria-label={`Dar 100 para ${r.name}`} onClick={() => void adjust(r, 100)}>
                    +
                  </button>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">{q ? 'Ninguém com esse nome.' : 'Ninguém juntou moedas ainda. Elas começam a contar com a loja ligada e a live no ar.'}</p>
        )}
        <p className="muted foot-note">Os botões dão ou tiram 100. No chat, você e seus mods podem usar !darmoedas @fulano 500.</p>
      </Card>
      <Card title="Zerar tudo" subtitle="Apaga saldos e itens de todo mundo (para começar uma temporada nova)">
        {confirmReset ? (
          <div className="actions">
            <button className="btn" onClick={() => setConfirmReset(false)}>
              Cancelar
            </button>
            <button
              className="btn danger"
              onClick={async () => {
                await api('/api/economy/reset', {});
                setConfirmReset(false);
                toast('Carteiras zeradas.');
                void load();
              }}
            >
              Sim, zerar todas as carteiras
            </button>
          </div>
        ) : (
          <button className="btn" onClick={() => setConfirmReset(true)}>
            Zerar carteiras…
          </button>
        )}
      </Card>
    </div>
  );
}

function CommandsTab() {
  const { me } = useApp();
  const cfg = me!.settings.economy;
  const rows: [string, string][] = [
    ['!moedas', `Mostra quantas ${cfg.currency} a pessoa tem.`],
    ['!loja', 'O bot manda o link da vitrine com todos os itens e preços.'],
    ['!comprar cartola', 'Compra o item e já coloca no avatar.'],
    ['!usar espada', 'Usa um item que a pessoa já comprou.'],
    ['!tirar chapéu', 'Tira o item (chapéu, mão, capa, pet, efeito, nome ou tudo).'],
    ['!itens', 'Lista os itens da pessoa.'],
    ['!topmoedas', `Os 5 com mais ${cfg.currency}.`],
  ];
  if (cfg.gifts) rows.push(['!doar @fulano 50', `Dá ${cfg.currency} para outra pessoa.`]);
  return (
    <div className="grid">
      <Card title="Para o chat">
        <div className="cmds">
          {rows.map(([k, d]) => (
            <div className="cmd" key={k}>
              <kbd>{k}</kbd>
              <p>{d}</p>
            </div>
          ))}
        </div>
      </Card>
      <Card title="Para você e seus mods">
        <div className="cmds">
          <div className="cmd">
            <kbd>!darmoedas @fulano 500</kbd>
            <p>Dá {cfg.currency} (prêmio de sorteio, evento…). A pessoa precisa ter falado no chat antes.</p>
          </div>
          <div className="cmd">
            <kbd>!tirarmoedas @fulano 500</kbd>
            <p>Tira {cfg.currency}.</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
