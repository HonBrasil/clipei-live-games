import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  FISH_RARITIES,
  FISH_RARITY_ORDER,
  SHOP_RARITY,
  chanceText,
  curseText,
  type FishSpecies,
  type FishingRankRow,
  type PublicFisher,
  type PublicFishing,
} from "@clipei/shared";
import { ShopItemArt } from "../components/ShopItemArt.tsx";
import { Logo } from "../components/ui.tsx";

const nf = new Intl.NumberFormat("pt-BR");
const kg = (v: number) =>
  v < 1
    ? `${Math.round(v * 1000)} g`
    : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg`;
const MEDALS = ["🥇", "🥈", "🥉"];

type View = "ranking" | "peixes" | "colecao";

function FishIcon({
  f,
  locked = false,
}: {
  f: Pick<FishSpecies, "rarity" | "color" | "emoji">;
  locked?: boolean;
}) {
  return (
    <span
      className={`fish-icon ${locked ? "is-dark" : ""}`}
      aria-hidden="true"
      style={{ ["--fc" as string]: f.color }}
    >
      {f.emoji ? (
        <span className="fish-emoji">{f.emoji}</span>
      ) : f.rarity === "lixo" ? (
        "🗑️"
      ) : (
        <i />
      )}
    </span>
  );
}

function Rank({
  rows,
  empty,
  big = false,
}: {
  rows: FishingRankRow[];
  empty: string;
  big?: boolean;
}) {
  if (!rows.length) return <p className="pfish-empty-line">{empty}</p>;
  return (
    <ol className={`pfish-rank ${big ? "is-big" : ""}`}>
      {rows.map((r, i) => (
        <li key={`${r.name}-${i}`} className={i < 3 ? `top${i + 1}` : ""}>
          <span className="pos">{i < 3 ? MEDALS[i] : `${i + 1}º`}</span>
          <i style={{ background: r.color }} />
          <b>{r.name}</b>
          <em>
            {nf.format(r.points)} pts{" "}
            <small>
              · {nf.format(r.catches)} {r.catches === 1 ? "peixe" : "peixes"}
            </small>
          </em>
        </li>
      ))}
    </ol>
  );
}

/** Página pública da pescaria: o link que o bot manda no !ranking. */
export function PublicFishingPage() {
  const { login = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const view = (
    ["ranking", "peixes", "colecao"].includes(params.get("ver") ?? "")
      ? params.get("ver")
      : "ranking"
  ) as View;
  const [data, setData] = useState<PublicFishing | null>(null);
  const [error, setError] = useState("");
  const [rankBy, setRankBy] = useState<"week" | "all">("week");
  const [q, setQ] = useState(params.get("nome") ?? "");
  const [fisher, setFisher] = useState<PublicFisher | null>(null);
  const [fisherErr, setFisherErr] = useState("");
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    fetch(`/api/public/fishing/${encodeURIComponent(login)}`)
      .then(async (r) => {
        if (!r.ok)
          throw new Error(
            r.status === 404
              ? "Não achamos esse canal."
              : "Não deu para abrir a pescaria agora.",
          );
        return (await r.json()) as PublicFishing;
      })
      .then((d) => {
        setData(d);
        document.title = `Pescaria de ${d.channel.name} · Clipei`;
      })
      .catch((e: Error) => setError(e.message));
  }, [login]);

  async function search(name: string) {
    const n = name.trim().replace(/^@/, "");
    if (!n) return;
    setSearching(true);
    setFisherErr("");
    try {
      const r = await fetch(
        `/api/public/fishing/${encodeURIComponent(login)}/pescador?nome=${encodeURIComponent(n)}`,
      );
      if (!r.ok)
        throw new Error(
          r.status === 404
            ? "Ninguém com esse nome pescou neste canal ainda. Confira se escreveu igual ao chat."
            : "Não deu para buscar agora.",
        );
      setFisher((await r.json()) as PublicFisher);
      setParams({ ver: "colecao", nome: n }, { replace: true });
    } catch (e) {
      setFisher(null);
      setFisherErr((e as Error).message);
    } finally {
      setSearching(false);
    }
  }
  useEffect(() => {
    const n = params.get("nome");
    if (n && view === "colecao" && !fisher) void search(n);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const catalog = useMemo(
    () =>
      [...(data?.stats.catalog ?? [])].sort(
        (a, b) =>
          FISH_RARITY_ORDER.indexOf(b.rarity) -
            FISH_RARITY_ORDER.indexOf(a.rarity) || a.name.localeCompare(b.name),
      ),
    [data],
  );
  const real = catalog.filter((f) => f.rarity !== "lixo");
  const discovered = real.filter(
    (f) => (data?.stats.species[f.id] ?? 0) > 0,
  ).length;

  return (
    <div className="pshop pfish">
      <header className="pshop-top">
        <Link to="/" aria-label="Clipei Live Games">
          <Logo className="legal-logo" />
        </Link>
        <span className="pshop-tag">🎣 Pescaria da live</span>
      </header>

      {error ? (
        <main className="pshop-empty">
          <h1>Ops!</h1>
          <p>{error}</p>
        </main>
      ) : !data ? (
        <main className="pshop-empty">
          <p>Jogando a rede…</p>
        </main>
      ) : (
        <main>
          <section className="pshop-hero pfish-hero">
            <div className="pfish-water" aria-hidden="true">
              <span>🐟</span>
              <span>🐠</span>
              <span>🎣</span>
            </div>
            <h1>
              Pescaria de <span>{data.channel.name}</span>
            </h1>
            <p>
              Na live, digite <code>!pescar</code> no chat e veja o que vem na
              linha. Cada peixe vale pontos, o ranking da semana zera toda
              segunda e cada pessoa monta a própria coleção.
            </p>
            {!data.enabled && (
              <p className="pshop-closed">
                A pescaria deste canal está desligada no momento.
              </p>
            )}
            <div className="pshop-how">
              <div>
                <b>{nf.format(data.stats.players)}</b>
                <span>pescadores</span>
              </div>
              <div>
                <b>{nf.format(data.stats.totalCatches)}</b>
                <span>peixes pescados</span>
              </div>
              <div>
                <b>
                  {discovered}/{real.length}
                </b>
                <span>peixes já descobertos</span>
              </div>
              {data.shop.on && data.shop.pct > 0 && (
                <div>
                  <b>
                    {data.shop.emoji} {data.shop.pct}%
                  </b>
                  <span>
                    dos pontos de cada peixe viram {data.shop.currency}
                  </span>
                </div>
              )}
              {data.stats.biggest && (
                <div>
                  <b>{kg(data.stats.biggest.kg)}</b>
                  <span>
                    maior peixe: {data.stats.biggest.fishName} de{" "}
                    {data.stats.biggest.name}
                  </span>
                </div>
              )}
            </div>
          </section>

          <nav className="pshop-filter pfish-tabs" aria-label="Seções">
            {(
              [
                ["ranking", "🏆 Ranking"],
                ["peixes", "🐟 Peixes do lago"],
                ["colecao", "📖 Minha coleção"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                className={`chip ${view === id ? "on" : ""}`}
                onClick={() =>
                  setParams(
                    id === "colecao" && fisher
                      ? { ver: id, nome: fisher.name }
                      : { ver: id },
                    { replace: true },
                  )
                }
              >
                {label}
              </button>
            ))}
          </nav>

          {view === "ranking" && (
            <section className="pfish-grid2">
              <div className="pfish-card">
                <div className="pfish-card-head">
                  <h2>
                    {rankBy === "week"
                      ? "Ranking da semana"
                      : "De todos os tempos"}
                  </h2>
                  <div
                    className="pfish-seg"
                    role="radiogroup"
                    aria-label="Período"
                  >
                    <button
                      role="radio"
                      aria-checked={rankBy === "week"}
                      className={rankBy === "week" ? "on" : ""}
                      onClick={() => setRankBy("week")}
                    >
                      Semana
                    </button>
                    <button
                      role="radio"
                      aria-checked={rankBy === "all"}
                      className={rankBy === "all" ? "on" : ""}
                      onClick={() => setRankBy("all")}
                    >
                      Sempre
                    </button>
                  </div>
                </div>
                {rankBy === "week" && (
                  <p className="pfish-sub">
                    Semana {data.stats.week.split("-W")[1]} · zera toda segunda
                    à meia-noite
                  </p>
                )}
                <Rank
                  big
                  rows={
                    rankBy === "week" ? data.stats.weekTop : data.stats.allTime
                  }
                  empty={
                    rankBy === "week"
                      ? "Ninguém pescou nesta semana ainda. Seja a primeira pessoa!"
                      : "Sem pescas ainda."
                  }
                />
              </div>
              <div className="pfish-side">
                <div className="pfish-card">
                  <h2>Pódio da semana passada</h2>
                  <Rank
                    rows={data.stats.lastWeekTop}
                    empty="Ainda não teve uma semana completa."
                  />
                </div>
                <div className="pfish-card">
                  <h2>Recordes</h2>
                  {Object.keys(data.stats.records).length === 0 ? (
                    <p className="pfish-empty-line">
                      Os maiores peixes de cada espécie aparecem aqui.
                    </p>
                  ) : (
                    <ul className="pfish-records">
                      {catalog
                        .filter(
                          (f) =>
                            data.stats.records[f.id] && f.rarity !== "lixo",
                        )
                        .slice(0, 8)
                        .map((f) => {
                          const r = data.stats.records[f.id];
                          return (
                            <li
                              key={f.id}
                              style={{
                                ["--rc" as string]:
                                  FISH_RARITIES[f.rarity].color,
                              }}
                            >
                              <FishIcon f={f} />
                              <span>
                                <b>{f.name}</b>
                                <small>{r.name}</small>
                              </span>
                              <em>{kg(r.kg)}</em>
                            </li>
                          );
                        })}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          )}

          {view === "peixes" && (
            <section>
              <div className="pfish-odds">
                {FISH_RARITY_ORDER.filter((r) => data.odds[r] > 0).map((r) => (
                  <span
                    key={r}
                    style={{ ["--rc" as string]: FISH_RARITIES[r].color }}
                  >
                    <b>{FISH_RARITIES[r].label}</b>{" "}
                    {data.odds[r].toLocaleString("pt-BR")}% ·{" "}
                    {FISH_RARITIES[r].points} pts
                  </span>
                ))}
              </div>
              <div className="fish-grid pfish-fishes">
                {catalog.map((f) => {
                  const n = data.stats.species[f.id] ?? 0;
                  const r = FISH_RARITIES[f.rarity];
                  const rec = data.stats.records[f.id];
                  const hidden =
                    !n && (f.rarity === "epico" || f.rarity === "lendario");
                  return (
                    <div
                      key={f.id}
                      className={`fish-cell ${n ? "" : "is-new"}`}
                      style={{ ["--rc" as string]: r.color }}
                    >
                      <FishIcon f={f} locked={hidden} />
                      <b>{hidden ? "???" : f.name}</b>
                      <small>
                        {r.label} · {kg(f.min)}–{kg(f.max)}
                      </small>
                      <span className="fish-chance-tag">
                        {chanceText(data.chances[f.id] ?? 0)} de chance
                      </span>
                      <em>
                        {n
                          ? `${nf.format(n)}× · recorde ${rec ? kg(rec.kg) : "—"}`
                          : hidden
                            ? "ninguém achou ainda"
                            : "ninguém pegou ainda"}
                      </em>
                    </div>
                  );
                })}
              </div>
              <p className="pfish-note">
                Peixe mais pesado vale mais pontos. Épicos e lendários ficam
                escondidos até alguém pescar o primeiro.
              </p>
            </section>
          )}

          {view === "colecao" && (
            <section className="pfish-card pfish-me">
              <form
                className="pfish-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  void search(q);
                }}
              >
                <label htmlFor="pfnick">Seu nome no chat</label>
                <div>
                  <input
                    id="pfnick"
                    className="input"
                    placeholder="ex.: ana_gamer"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    autoComplete="off"
                  />
                  <button
                    className="btn primary"
                    disabled={searching || !q.trim()}
                  >
                    {searching ? "Buscando…" : "Ver coleção"}
                  </button>
                </div>
              </form>
              {fisherErr && <p className="pfish-err">{fisherErr}</p>}
              {fisher && (
                <>
                  <div className="pfish-me-head">
                    <i style={{ background: fisher.color }} />
                    <h2>{fisher.name}</h2>
                  </div>
                  <div className="pshop-how pfish-me-stats">
                    <div>
                      <b>{nf.format(fisher.week)}</b>
                      <span>
                        pts na semana
                        {fisher.weekPos ? ` · ${fisher.weekPos}º` : ""}
                      </span>
                    </div>
                    <div>
                      <b>{nf.format(fisher.total)}</b>
                      <span>pts de sempre</span>
                    </div>
                    <div>
                      <b>{nf.format(fisher.catches)}</b>
                      <span>pescas</span>
                    </div>
                    <div>
                      <b>
                        {real.filter((f) => fisher.species[f.id]).length}/
                        {real.length}
                      </b>
                      <span>coleção</span>
                    </div>
                  </div>
                  {fisher.curses > 0 && (
                    <p className="pfish-sub">
                      💀 Já fisgou {nf.format(fisher.curses)}{" "}
                      {fisher.curses === 1 ? "maldição" : "maldições"}
                    </p>
                  )}
                  {fisher.best && (
                    <p className="pfish-sub">
                      🏆 Maior peixe: {fisher.best.fishName} de{" "}
                      {kg(fisher.best.kg)}
                    </p>
                  )}
                  <div className="fish-grid pfish-fishes">
                    {catalog.map((f) => {
                      const n = fisher.species[f.id] ?? 0;
                      const r = FISH_RARITIES[f.rarity];
                      // épico e lendário que ninguém do canal achou ainda continuam secretos
                      const secret =
                        !n &&
                        !data.stats.species[f.id] &&
                        (f.rarity === "epico" || f.rarity === "lendario");
                      return (
                        <div
                          key={f.id}
                          className={`fish-cell ${n ? "is-got" : "is-locked"}`}
                          style={{ ["--rc" as string]: r.color }}
                        >
                          <FishIcon f={f} locked={!n} />
                          <b>{secret ? "???" : f.name}</b>
                          <small>{r.label}</small>
                          <em>{n ? `${nf.format(n)}×` : "falta"}</em>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
              {!fisher && !fisherErr && (
                <p className="pfish-empty-line">
                  Digite o nome que você usa no chat para ver seus peixes,
                  pontos e o que falta na coleção.
                </p>
              )}
            </section>
          )}

          {data.curses?.enabled && data.curses.list.length > 0 && (
            <section className="pfish-curses">
              <div className="pfish-card-head">
                <h2>💀 Maldições do lago</h2>
                <span className="pfish-curse-odds">
                  {chanceText(data.curses.chance)} por pesca
                </span>
              </div>
              <p className="pfish-sub">
                Às vezes, em vez de peixe, vem uma maldição.
                {data.shop.on
                  ? " O Amuleto da loja protege por 30 minutos."
                  : ""}
              </p>
              <ul className="pfish-curse-list">
                {data.curses.list.map((c) => (
                  <li key={c.id}>
                    <span aria-hidden>{c.emoji}</span>
                    <b>{c.name}</b>
                    <small>{curseText(c, data.shop.currency)}</small>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.shop.on && data.shop.items.length > 0 && (
            <section className="pfish-shop">
              <div className="pfish-card-head">
                <h2>Loja da pescaria</h2>
                <a className="btn sm" href={data.shop.url}>
                  Loja completa do canal ↗
                </a>
              </div>
              <p className="pfish-sub">
                Pague com as {data.shop.emoji} {data.shop.currency} do canal (as
                mesmas dos avatares). Use na hora com{" "}
                <code>!comprar nome-do-item</code>.
              </p>
              <div className="pshop-grid">
                {data.shop.items.map((i) => (
                  <article
                    key={i.id}
                    className="shop-item"
                    style={{ ["--rar" as string]: SHOP_RARITY[i.rarity].color }}
                  >
                    <div className="shop-art">
                      <ShopItemArt item={i} />
                    </div>
                    <div className="shop-item-info">
                      <b>{i.name}</b>
                      <small className="shop-desc">{i.desc}</small>
                    </div>
                    <div className="pshop-price">
                      {data.shop.emoji} {nf.format(i.price)}
                    </div>
                    <code className="shop-cmd">!comprar {i.id}</code>
                  </article>
                ))}
              </div>
            </section>
          )}

          <section className="pshop-tips">
            <h2>Comandos no chat</h2>
            <p>
              <code>!pescar</code> lança a linha (de novo a cada{" "}
              {data.cooldownSec < 60
                ? `${data.cooldownSec} s`
                : `${Math.round(data.cooldownSec / 60)} min`}
              ) · <code>!peixes</code> mostra seus pontos e coleção ·{" "}
              <code>!ranking</code> top 3 da semana
            </p>
          </section>

          <footer className="pshop-foot">
            Minigames do chat por <Link to="/">Clipei Live Games</Link>. Quer
            isso na sua live? <Link to="/entrar">Teste grátis</Link>.
          </footer>
        </main>
      )}
    </div>
  );
}
