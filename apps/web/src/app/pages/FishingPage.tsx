import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  FISH_RARITIES,
  FISH_RARITY_EMOJI,
  FISH_RARITY_ORDER,
  FISH_SPECIES,
  MAX_CUSTOM_FISH,
  chanceText,
  fishCatalog,
  fishChances,
  fishRarityOdds,
  type CustomFish,
  type FishSpecies,
  type FishingConfig,
  type FishingCorner,
  type FishingRankPos,
  type FishingRankRow,
  type FishingStats,
} from "@clipei/shared";
import { api, nf } from "../api.ts";
import { Card, Check, Options, Switch } from "../components/ui.tsx";
import { GameSupportCard } from "../components/GameSupport.tsx";
import { BUSY_TEXT } from "../components/busy.ts";
import { useApp } from "../state.tsx";
import { CursesTab, PlayersTab, RewardsTab } from "./FishingExtras.tsx";

const TABS = [
  { id: "pescaria", label: "Pescaria" },
  { id: "ranking", label: "Ranking" },
  { id: "peixes", label: "Peixes" },
  { id: "maldicoes", label: "💀 Maldições" },
  { id: "pescadores", label: "Pescadores" },
  { id: "pontos", label: "◈ Pontos do canal" },
  { id: "apoios", label: "Apoios" },
  { id: "comandos", label: "Comandos" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const kg = (v: number) =>
  v < 1
    ? `${Math.round(v * 1000)} g`
    : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg`;

/** Ranking e coleção do canal (atualiza a cada 15 s com a página aberta). */
function useFishingStats() {
  const [stats, setStats] = useState<FishingStats | null>(null);
  const load = useCallback(() => {
    fetch("/api/fishing/stats", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: FishingStats | null) => s && setStats(s))
      .catch(() => {});
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [load]);
  return { stats, reload: load };
}

export function FishingPage() {
  const [params, setParams] = useSearchParams();
  const tab = (
    TABS.some((t) => t.id === params.get("aba"))
      ? params.get("aba")
      : "pescaria"
  ) as Tab;
  const { me, fishing } = useApp();
  const on = me?.settings.fishing.enabled;
  const { stats, reload } = useFishingStats();
  return (
    <>
      <section className="hero">
        <div>
          <p className="crumbs">
            <Link to="/app/jogos">Minigames</Link> / Pescaria
          </p>
          <h1>
            Pescaria da <span>Live</span>
          </h1>
          <p>
            {me?.settings.fishing.mode === "chat"
              ? "Pescaria só no chat: nada aparece na tela. O chat pesca quando quiser, o bot conta cada peixe, e todo mundo disputa o ranking da semana, que zera toda segunda."
              : "Um lago discreto num canto da tela. O chat pesca quando quiser, monta a coleção e disputa o ranking da semana, que zera toda segunda."}
          </p>
        </div>
        {on && (
          <div className="hero-live">
            <span className="pill live">
              {fishing?.paused ? "Pausada" : "Ligada"}
            </span>
            <b>{nf.format(fishing?.casters.length ?? 0)} pescando</b>
            <small>
              {fishing?.paused
                ? "volta quando o outro jogo acabar"
                : fishing?.shoalUntil
                  ? "🐟 cardume no lago"
                  : `${nf.format(stats?.totalCatches ?? 0)} peixes no total`}
            </small>
            {stats?.publicUrl && (
              <a
                className="btn sm"
                href={stats.publicUrl}
                target="_blank"
                rel="noreferrer"
              >
                Página pública ↗
              </a>
            )}
          </div>
        )}
      </section>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={`tab ${tab === t.id ? "on" : ""}`}
            onClick={() => setParams({ aba: t.id })}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "pescaria" ? (
        <MainTab reload={reload} />
      ) : tab === "ranking" ? (
        <RankingTab stats={stats} />
      ) : tab === "peixes" ? (
        <FishTab stats={stats} />
      ) : tab === "maldicoes" ? (
        <CursesTab />
      ) : tab === "pescadores" ? (
        <PlayersTab />
      ) : tab === "pontos" ? (
        <RewardsTab />
      ) : tab === "apoios" ? (
        <div className="grid one">
          <GameSupportCard game="fishing" />
        </div>
      ) : (
        <CommandsTab />
      )}
    </>
  );
}

function MainTab({ reload }: { reload: () => void }) {
  const { me, fishing, status, toast, saveSettings } = useApp();
  const cfg = me!.settings.fishing;
  const set = (patch: Partial<FishingConfig>) =>
    saveSettings({ fishing: patch });
  const busy = status?.game ?? null;
  return (
    <div className="grid">
      <div className="col">
        <Card
          title="Pescaria no ar"
          right={
            <Switch
              label="Pescaria ligada"
              checked={cfg.enabled}
              onChange={(v) => set({ enabled: v })}
            />
          }
        >
          <div className="field">
            <span className="field-label">Onde a pescaria acontece</span>
            <Options
              name="fmode"
              value={cfg.mode}
              onChange={(v) => set({ mode: v })}
              options={[
                {
                  value: "screen" as const,
                  label: "🖥️ Na tela e no chat",
                  hint: "Lago no OBS; o bot anuncia só os peixes raros",
                },
                {
                  value: "chat" as const,
                  label: "💬 Só no chat",
                  hint: "Nada na tela; o bot conta cada pesca no chat",
                },
              ]}
            />
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            {!cfg.enabled
              ? "Desligada. Ligue para deixar o chat pescar a live inteira (seus mods também ligam com !pescaria ligar)."
              : cfg.mode === "chat"
                ? "Ligada só no chat: nada aparece no OBS e ela continua rodando mesmo com outro minigame na tela. Pescas que saem juntas vão numa mensagem só, para não lotar o chat."
                : "Ligada: o lago aparece no OBS quando alguém pesca. Se você abrir outro minigame, ela pausa sozinha e volta quando ele terminar."}
          </p>
          {cfg.enabled && busy && cfg.mode !== "chat" && (
            <p className="chat-error">
              {BUSY_TEXT[busy]} A pescaria está pausada até ele terminar.
            </p>
          )}
          {cfg.enabled && (
            <div className="actions">
              <button
                className="btn primary"
                disabled={!!busy || !!fishing?.shoalUntil}
                onClick={async () => {
                  try {
                    await api("/api/fishing/shoal", {});
                    toast("Cardume solto no lago! 🐟", "ok");
                    reload();
                  } catch (err) {
                    toast((err as Error).message, "err");
                  }
                }}
              >
                🐟 {fishing?.shoalUntil ? "Cardume no lago" : "Soltar cardume"}
              </button>
            </div>
          )}
          <p className="muted foot-note">
            Cardume: peixes raros e pontos em dobro e espera pela metade por
            alguns minutos. Também vem com raid, e os mods soltam com !cardume.
          </p>
        </Card>
        {cfg.mode === "chat" ? (
          <ChatPreview />
        ) : (
          <Card
            title="Onde aparece"
            subtitle="Escolha o que mover e clique no lugar da tela"
          >
            <ScreenMap cfg={cfg} set={set} />
            <div className="field">
              <span className="field-label">Fundo do lago</span>
              <Options
                tight
                name="fscene"
                value={cfg.scene}
                onChange={(v) => set({ scene: v })}
                options={[
                  { value: "transparent" as const, label: "Transparente" },
                  { value: "full" as const, label: "Cenário completo" },
                ]}
              />
              <small className="muted">
                Transparente mostra só a água por cima do jogo. Cenário completo
                é um cartão com céu e mata.
              </small>
            </div>
            <div className="field">
              <span className="field-label">Pessoas no ranking</span>
              <Options
                tight
                name="ftop"
                value={cfg.rankTop}
                onChange={(v) => set({ rankTop: v })}
                options={[3, 5, 10].map((v) => ({
                  value: v as 3 | 5 | 10,
                  label: `Top ${v}`,
                }))}
              />
            </div>
            <Check checked={cfg.hint} onChange={(v) => set({ hint: v })}>
              Mostrar o lembrete "🎣 !pescar" quando ninguém está pescando
            </Check>
          </Card>
        )}
      </div>
      <div className="col">
        <Card title="Regras">
          <div className="field">
            <span className="field-label">
              Espera entre lançamentos (por pessoa)
            </span>
            <Options
              tight
              name="fcool"
              value={cfg.cooldownSec}
              onChange={(v) => set({ cooldownSec: v })}
              options={[30, 60, 120, 300].map((v) => ({
                value: v,
                label: v < 60 ? `${v}s` : `${v / 60} min`,
              }))}
            />
            <small className="muted">
              Espera menor = mais pesca e mais movimento no chat.
            </small>
          </div>
          <div className="field">
            <span className="field-label">
              {cfg.mode === "chat"
                ? "Mensagem de destaque (só para o peixe) a partir de"
                : "O bot anuncia no chat"}
            </span>
            <Options
              tight
              name="fann"
              value={cfg.announce}
              onChange={(v) => set({ announce: v })}
              options={[
                { value: "raro" as const, label: "Raro ou melhor" },
                { value: "epico" as const, label: "Épico ou melhor" },
                { value: "lendario" as const, label: "Só lendário" },
                { value: "nunca" as const, label: "Nunca" },
              ]}
            />
          </div>
          <Odds cfg={cfg} />
          <p className="muted foot-note">
            Chances de cada pesca sem isca rara nem cardume. Peixe mais pesado
            vale mais pontos.
          </p>
          <CoinsNote />
        </Card>
      </div>
    </div>
  );
}

const CELLS: (FishingRankPos | null)[] = [
  "tl",
  "tc",
  "tr",
  "ml",
  null,
  "mr",
  "bl",
  "bc",
  "br",
];
const CORNERS: FishingCorner[] = ["tl", "tr", "bl", "br"];
const POS_LABEL: Record<string, string> = {
  tl: "no canto superior esquerdo",
  tc: "no topo, ao centro",
  tr: "no canto superior direito",
  ml: "na lateral esquerda",
  mr: "na lateral direita",
  bl: "no canto inferior esquerdo",
  bc: "embaixo, ao centro",
  br: "no canto inferior direito",
};

/** Mapa da tela do OBS: o streamer escolhe onde ficam o lago e o ranking clicando. */
function ScreenMap({
  cfg,
  set,
}: {
  cfg: FishingConfig;
  set: (p: Partial<FishingConfig>) => void;
}) {
  const [moving, setMoving] = useState<"lake" | "rank">("rank");
  const rankAt = cfg.rankPos === cfg.corner ? "lake" : cfg.rankPos;
  return (
    <div className="screen-map-wrap">
      <div className="sm-seg" role="radiogroup" aria-label="O que mover">
        <button
          role="radio"
          aria-checked={moving === "rank"}
          className={moving === "rank" ? "on" : ""}
          onClick={() => setMoving("rank")}
        >
          🏆 Ranking
        </button>
        <button
          role="radio"
          aria-checked={moving === "lake"}
          className={moving === "lake" ? "on" : ""}
          onClick={() => setMoving("lake")}
        >
          🎣 Lago
        </button>
      </div>
      <div className="screen-map" aria-label="Tela do OBS">
        {CELLS.map((c, i) => {
          if (!c)
            return (
              <span key={i} className="sm-cell sm-game">
                seu jogo
              </span>
            );
          const lake = cfg.corner === c;
          const rank =
            rankAt === c ||
            (lake && rankAt === "lake" && cfg.rankPos !== "off");
          const can = moving === "rank" || CORNERS.includes(c as FishingCorner);
          return (
            <button
              key={c}
              className={`sm-cell ${lake ? "has-lake" : ""} ${rank && !lake ? "has-rank" : ""} ${can ? "" : "is-off"}`}
              disabled={!can}
              title={
                can
                  ? `${moving === "rank" ? "Ranking" : "Lago"} ${POS_LABEL[c]}`
                  : "O lago só fica nos cantos"
              }
              onClick={() =>
                moving === "rank"
                  ? set({ rankPos: lake ? "lake" : c })
                  : set({ corner: c as FishingCorner })
              }
            >
              {lake && <b>🎣 Lago{rank ? " + 🏆" : ""}</b>}
              {rank && !lake && <b>🏆 Ranking</b>}
            </button>
          );
        })}
      </div>
      <div className="sm-foot">
        <small className="muted">
          {cfg.rankPos === "off"
            ? "Ranking escondido no OBS (o chat ainda vê com !ranking)."
            : rankAt === "lake"
              ? "Ranking embaixo do lago, só aparece quando alguém pesca."
              : `Ranking fixo ${POS_LABEL[rankAt]}, sempre visível com a pescaria ligada.`}
        </small>
        {moving === "rank" && (
          <button
            className="btn sm"
            onClick={() =>
              set({ rankPos: cfg.rankPos === "off" ? "lake" : "off" })
            }
          >
            {cfg.rankPos === "off" ? "Mostrar ranking" : "Esconder ranking"}
          </button>
        )}
      </div>
    </div>
  );
}

function RankTable({ rows, empty }: { rows: FishingRankRow[]; empty: string }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  return (
    <ol className="race-leaders fish-rank">
      {rows.map((r) => (
        <li key={r.name}>
          <i style={{ background: r.color }} />
          {r.name}
          <em>
            {nf.format(r.points)} pts · {nf.format(r.catches)}{" "}
            {r.catches === 1 ? "peixe" : "peixes"}
          </em>
        </li>
      ))}
    </ol>
  );
}

function RankingTab({ stats }: { stats: FishingStats | null }) {
  return (
    <div className="grid">
      <Card
        title="Ranking da semana"
        subtitle={
          stats
            ? `Semana ${stats.week.split("-W")[1]} · zera toda segunda à meia-noite`
            : ""
        }
      >
        <RankTable
          rows={stats?.weekTop ?? []}
          empty="Ninguém pescou nesta semana ainda."
        />
      </Card>
      <div className="col">
        {stats?.publicUrl && <PublicLinkCard url={stats.publicUrl} />}
        <Card title="Pódio da semana passada">
          <RankTable
            rows={stats?.lastWeekTop ?? []}
            empty="Ainda não teve uma semana completa."
          />
        </Card>
        <Card
          title="De todos os tempos"
          subtitle={
            stats
              ? `${nf.format(stats.players)} pescadores · ${nf.format(stats.totalCatches)} peixes`
              : ""
          }
        >
          <RankTable rows={stats?.allTime ?? []} empty="Sem pescas ainda." />
          {stats?.biggest && (
            <p className="muted foot-note">
              🏆 Maior peixe do canal:{" "}
              {stats.biggest.fishName ??
                FISH_SPECIES.find((f) => f.id === stats.biggest!.fish)
                  ?.name}{" "}
              de {kg(stats.biggest.kg)}, de {stats.biggest.name}
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}

/** Chances de cada raridade com o catálogo atual (raridade sem peixe não sai). */
function Odds({ cfg }: { cfg: FishingConfig }) {
  const odds = fishRarityOdds(fishCatalog(cfg));
  return (
    <div className="fish-odds">
      {FISH_RARITY_ORDER.map((r) => (
        <span
          key={r}
          className={odds[r] ? "" : "is-off"}
          style={{ ["--rc" as string]: FISH_RARITIES[r].color }}
        >
          <b>{FISH_RARITIES[r].label}</b>{" "}
          {odds[r] ? `${odds[r].toLocaleString("pt-BR")}%` : "sem peixe"} ·{" "}
          {FISH_RARITIES[r].points ? `${FISH_RARITIES[r].points} pts` : "0 pts"}
        </span>
      ))}
    </div>
  );
}

/** Loja única: o que a pescaria rende de moedas e o que dá para comprar. */
function CoinsNote() {
  const { me } = useApp();
  const eco = me!.settings.economy;
  if (!eco.enabled)
    return (
      <p className="fish-coins is-off">
        🪙 Ligue as <Link to="/app/loja">Moedas e Loja</Link> para cada peixe
        render moedas e o chat comprar Isca rara, Vara de ouro, Linha turbo e
        Cardume.
      </p>
    );
  return (
    <p className="fish-coins">
      {eco.emoji} Cada peixe rende <b>{eco.fishPct}%</b> dos pontos em{" "}
      {eco.currency} (mesma moeda dos avatares). Iscas, varas e cardume ficam na{" "}
      <Link to="/app/loja?aba=loja">loja do canal</Link>.
    </p>
  );
}

/** Como as pescas aparecem no chat (modo só no chat). */
function ChatPreview() {
  return (
    <Card title="Como fica no chat" subtitle="Exemplos das mensagens do bot">
      <div className="fish-chat">
        <p>
          <b>Ana</b> !pescar
        </p>
        <p className="bot">
          🎣 Ana pescou 🔵 Tucunaré (Raro) de 3,2 kg · +86 pts · NOVO na
          coleção!
        </p>
        <p className="bot">
          🎣 Beto: ⚪ Tilápia 800 g +9 · Caio: 🗑️ Bota velha · Duda: 🟢 Pacu 2,4
          kg +27
        </p>
        <p className="bot">
          🌟🎣 Ana pescou Dourado Rei LENDÁRIO de 31,5 kg! +570 pts
        </p>
        <p>
          <b>Beto</b> !pescar
        </p>
        <p className="bot">⏳ Beto, sua linha volta em 42 s.</p>
      </div>
      <p className="muted foot-note">
        Pescas que saem juntas viram uma mensagem só (até 5 por vez). Épicos e
        lendários ganham mensagem própria.
      </p>
    </Card>
  );
}

function FishIcon({
  f,
}: {
  f: Pick<FishSpecies, "rarity" | "color" | "emoji">;
}) {
  return (
    <span
      className="fish-icon"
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

const EMPTY_FISH: CustomFish = {
  id: "",
  name: "",
  rarity: "raro",
  min: 1,
  max: 5,
  color: FISH_RARITIES.raro.color,
  emoji: "",
  chance: null,
};
const EMOJIS = [
  "🐟",
  "🐠",
  "🐡",
  "🦈",
  "🐙",
  "🦑",
  "🦀",
  "🦞",
  "🦐",
  "🐢",
  "🐊",
  "🐋",
  "🐬",
  "🧜",
  "👑",
  "💎",
  "🪙",
  "🧦",
  "🥾",
  "🍕",
];

function FishTab({ stats }: { stats: FishingStats | null }) {
  const { me, saveSettings, toast } = useApp();
  const cfg = me!.settings.fishing;
  const catalog = fishCatalog(cfg);
  const chances = fishChances(catalog);
  const [form, setForm] = useState<CustomFish>(EMPTY_FISH);
  // chance que o peixe do formulário teria (simulando o catálogo com ele)
  const previewChance = (() => {
    const draft = {
      ...form,
      id: form.id || "c-__novo",
      name: form.name || "x",
    };
    const list = form.id
      ? cfg.customFish.map((f) => (f.id === form.id ? draft : f))
      : [...cfg.customFish, draft];
    return (
      fishChances(fishCatalog({ ...cfg, customFish: list }))[draft.id] ?? 0
    );
  })();
  const fixedSum =
    cfg.customFish
      .filter((f) => f.chance && f.id !== form.id)
      .reduce((a, f) => a + (f.chance ?? 0), 0) + (form.chance ?? 0);
  const editing = !!form.id;
  const set = (p: Partial<CustomFish>) => setForm((f) => ({ ...f, ...p }));
  const missing = FISH_RARITY_ORDER.filter(
    (r) => r !== "lixo" && !catalog.some((f) => f.rarity === r),
  );

  async function saveFish() {
    const name = form.name.trim();
    if (!name) return toast("Dê um nome para o peixe.", "err");
    const min = Number(form.min);
    const max = Number(form.max);
    if (!(min > 0) || !(max > 0))
      return toast("O peso precisa ser maior que zero.", "err");
    const list = editing
      ? cfg.customFish.map((f) => (f.id === form.id ? { ...form, name } : f))
      : [...cfg.customFish, { ...form, id: "", name }];
    if (!editing && cfg.customFish.length >= MAX_CUSTOM_FISH)
      return toast(`Dá para criar até ${MAX_CUSTOM_FISH} peixes.`, "err");
    await saveSettings({ fishing: { customFish: list } });
    toast(editing ? "Peixe atualizado." : `${name} entrou no lago! 🎣`, "ok");
    setForm(EMPTY_FISH);
  }

  async function removeFish(id: string) {
    const f = cfg.customFish.find((x) => x.id === id);
    if (
      !f ||
      !window.confirm(
        `Tirar "${f.name}" do lago? Quem já pescou continua com ele no histórico.`,
      )
    )
      return;
    await saveSettings({
      fishing: { customFish: cfg.customFish.filter((x) => x.id !== id) },
    });
    setForm(EMPTY_FISH);
    toast("Peixe removido.", "ok");
  }

  return (
    <>
      <div className="grid">
        <Card
          title={editing ? "Editar peixe" : "Criar peixe"}
          subtitle="Peixes com a cara do seu canal: piadas internas, membros da comunidade, o que quiser"
        >
          <div className="fish-form">
            <div className="field">
              <label className="field-label" htmlFor="fname">
                Nome
              </label>
              <input
                id="fname"
                className="input"
                maxLength={40}
                placeholder="Ex.: Tilápia do Mod, Peixe-Raid, Bagre Dourado"
                value={form.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </div>
            <div className="field">
              <span className="field-label">Raridade</span>
              <div
                className="fish-rar-pick"
                role="radiogroup"
                aria-label="Raridade"
              >
                {FISH_RARITY_ORDER.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={form.rarity === r}
                    className={form.rarity === r ? "on" : ""}
                    style={{ ["--rc" as string]: FISH_RARITIES[r].color }}
                    onClick={() =>
                      set({
                        rarity: r,
                        ...(form.color === FISH_RARITIES[form.rarity].color
                          ? { color: FISH_RARITIES[r].color }
                          : {}),
                      })
                    }
                  >
                    {FISH_RARITY_EMOJI[r]} {FISH_RARITIES[r].label}
                  </button>
                ))}
              </div>
              <small className="muted">
                {FISH_RARITIES[form.rarity].label} vale{" "}
                {FISH_RARITIES[form.rarity].points} pts (mais se vier pesado).
                {form.rarity === "lixo"
                  ? " Lixo não vale ponto: bom para piadas."
                  : ""}
              </small>
            </div>
            <div className="fish-form-row">
              <div className="field">
                <label className="field-label" htmlFor="fmin">
                  Peso mínimo (kg)
                </label>
                <input
                  id="fmin"
                  className="input"
                  type="number"
                  min={0.01}
                  step={0.1}
                  value={form.min}
                  onChange={(e) => set({ min: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="fmax">
                  Peso máximo (kg)
                </label>
                <input
                  id="fmax"
                  className="input"
                  type="number"
                  min={0.01}
                  step={0.1}
                  value={form.max}
                  onChange={(e) => set({ max: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="fcolor">
                  Cor
                </label>
                <input
                  id="fcolor"
                  className="input fish-color"
                  type="color"
                  value={form.color}
                  onChange={(e) => set({ color: e.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <span className="field-label">Chance de sair</span>
              <div className="fish-chance">
                <div
                  className="sm-seg"
                  role="radiogroup"
                  aria-label="Tipo de chance"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={form.chance === null}
                    className={form.chance === null ? "on" : ""}
                    onClick={() => set({ chance: null })}
                  >
                    Automática
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={form.chance !== null}
                    className={form.chance !== null ? "on" : ""}
                    onClick={() =>
                      set({
                        chance:
                          form.chance ??
                          Math.max(
                            0.1,
                            Math.round(previewChance * 10) / 10 || 1,
                          ),
                      })
                    }
                  >
                    Eu escolho
                  </button>
                </div>
                {form.chance !== null && (
                  <label className="fish-chance-input">
                    <input
                      className="input"
                      type="number"
                      min={0.01}
                      max={100}
                      step={0.1}
                      value={form.chance}
                      onChange={(e) =>
                        set({
                          chance:
                            e.target.value === ""
                              ? 0.01
                              : Number(e.target.value),
                        })
                      }
                      aria-label="Chance em porcentagem"
                    />
                    <span>% por pesca</span>
                  </label>
                )}
              </div>
              <small className="muted">
                {form.chance === null
                  ? `Pela raridade: hoje ficaria com ${chanceText(previewChance)} de chance em cada pesca.`
                  : `${chanceText(previewChance)} de chance em cada pesca (1 a cada ${Math.max(1, Math.round(100 / Math.max(previewChance, 0.0001))).toLocaleString("pt-BR")} pescas, em média). Isca e vara de ouro aumentam a dos raros.`}
                {fixedSum > 100
                  ? " Seus peixes com chance escolhida passam de 100% juntos: eles dividem os 100%."
                  : ""}
              </small>
            </div>
            <div className="field">
              <span className="field-label">Emoji (opcional)</span>
              <div className="fish-emojis">
                <button
                  type="button"
                  className={!form.emoji ? "on" : ""}
                  onClick={() => set({ emoji: "" })}
                  title="Sem emoji: usa o desenho de peixe na cor escolhida"
                >
                  <FishIcon f={{ rarity: form.rarity, color: form.color }} />
                </button>
                {EMOJIS.map((e) => (
                  <button
                    type="button"
                    key={e}
                    className={form.emoji === e ? "on" : ""}
                    onClick={() => set({ emoji: e })}
                  >
                    {e}
                  </button>
                ))}
                <input
                  className="input sm"
                  aria-label="Outro emoji"
                  placeholder="outro"
                  maxLength={8}
                  value={EMOJIS.includes(form.emoji) ? "" : form.emoji}
                  onChange={(e) => set({ emoji: e.target.value })}
                />
              </div>
            </div>
            <div
              className="fish-preview"
              style={{ ["--rc" as string]: FISH_RARITIES[form.rarity].color }}
            >
              <FishIcon f={form} />
              <span>
                <b>{form.name.trim() || "Nome do peixe"}</b>
                <small>
                  {FISH_RARITIES[form.rarity].label} ·{" "}
                  {kg(Math.min(form.min, form.max) || 0)}–
                  {kg(Math.max(form.min, form.max) || 0)} ·{" "}
                  {chanceText(previewChance)}
                </small>
              </span>
              <code>
                🎣 Ana pescou {form.emoji || FISH_RARITY_EMOJI[form.rarity]}{" "}
                {form.name.trim() || "Peixe"}
              </code>
            </div>
            <div className="actions">
              <button className="btn primary" onClick={() => void saveFish()}>
                {editing ? "Salvar alterações" : "+ Adicionar ao lago"}
              </button>
              {editing && (
                <>
                  <button className="btn" onClick={() => setForm(EMPTY_FISH)}>
                    Cancelar
                  </button>
                  <button
                    className="btn danger"
                    onClick={() => void removeFish(form.id)}
                  >
                    Excluir
                  </button>
                </>
              )}
            </div>
          </div>
        </Card>
        <div className="col">
          <Card
            title="Peixes do lago"
            subtitle={`${catalog.length} peixes · ${cfg.customFish.length} criados por você`}
          >
            <Check
              checked={cfg.defaultFish}
              onChange={(v) =>
                void saveSettings({ fishing: { defaultFish: v } })
              }
            >
              Usar os {FISH_SPECIES.length} peixes padrão (água doce do Brasil e
              lixo do fundo do lago)
            </Check>
            {!cfg.defaultFish && !cfg.customFish.length && (
              <p className="chat-error">
                Sem nenhum peixe criado, o lago continua com os padrão.
              </p>
            )}
            <Odds cfg={cfg} />
            {missing.length > 0 && (
              <p className="muted foot-note">
                Sem peixe{" "}
                {missing.map((r) => FISH_RARITIES[r].label).join(", ")}: essas
                raridades não saem e as outras ficam mais prováveis.
              </p>
            )}
          </Card>
          {stats?.publicUrl && <PublicLinkCard url={stats.publicUrl} />}
        </div>
      </div>
      <Card
        title="Coleção do lago"
        subtitle="Quantas vezes cada peixe já saiu no seu canal e o maior de cada um. Clique num peixe seu para editar."
      >
        <div className="fish-grid">
          {[...catalog]
            .sort(
              (a, b) =>
                FISH_RARITY_ORDER.indexOf(b.rarity) -
                  FISH_RARITY_ORDER.indexOf(a.rarity) ||
                Number(!!b.custom) - Number(!!a.custom),
            )
            .map((f) => {
              const n = stats?.species[f.id] ?? 0;
              const r = FISH_RARITIES[f.rarity];
              const rec = stats?.records[f.id];
              const custom = cfg.customFish.find((c) => c.id === f.id);
              const body = (
                <>
                  <FishIcon f={f} />
                  <b>{f.name}</b>
                  <small>
                    {r.label} · {kg(f.min)}–{kg(f.max)}
                  </small>
                  <span
                    className={`fish-chance-tag ${f.chance ? "is-fixed" : ""}`}
                    title={
                      f.chance
                        ? "Chance escolhida por você"
                        : "Chance pela raridade"
                    }
                  >
                    {f.chance ? "🎯 " : ""}
                    {chanceText(chances[f.id] ?? 0)}
                  </span>
                  <em>
                    {n
                      ? `${nf.format(n)}× · recorde ${rec ? kg(rec.kg) : "—"}`
                      : "ninguém pegou"}
                  </em>
                  {custom && <span className="fish-tag">seu</span>}
                </>
              );
              return custom ? (
                <button
                  key={f.id}
                  className={`fish-cell is-custom ${n ? "" : "is-new"} ${form.id === f.id ? "on" : ""}`}
                  style={{ ["--rc" as string]: r.color }}
                  onClick={() => setForm(custom)}
                >
                  {body}
                </button>
              ) : (
                <div
                  key={f.id}
                  className={`fish-cell ${n ? "" : "is-new"}`}
                  style={{ ["--rc" as string]: r.color }}
                >
                  {body}
                </div>
              );
            })}
        </div>
      </Card>
    </>
  );
}

/** Link da página pública da pescaria. */
function PublicLinkCard({ url }: { url: string }) {
  const { toast } = useApp();
  return (
    <Card
      title="Página pública"
      subtitle="Ranking, recordes e peixes para o chat ver fora da live"
    >
      <div className="copy-row">
        <input
          className="input"
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Link da página pública"
        />
        <button
          className="btn"
          onClick={async () => {
            await navigator.clipboard.writeText(url).catch(() => undefined);
            toast("Link copiado!", "ok");
          }}
        >
          Copiar
        </button>
        <a className="btn" href={url} target="_blank" rel="noreferrer">
          Abrir ↗
        </a>
      </div>
      <p className="muted foot-note">
        O bot manda esse link quando alguém digita !ranking. Bom para colocar no
        painel da Twitch, no Discord e na bio.
      </p>
    </Card>
  );
}

function CommandsTab() {
  return (
    <div className="grid">
      <Card title="Para o chat" subtitle="Mostre isso para o seu público">
        <div className="cmds">
          <div className="cmd">
            <kbd>!pescar</kbd>
            <p>
              Lança a linha. Em alguns segundos sai um peixe (ou uma bota
              velha). Depois é só esperar para lançar de novo.
            </p>
          </div>
          <div className="cmd">
            <kbd>!peixes</kbd>
            <p>
              O bot responde com seus pontos da semana, posição, coleção e o
              maior peixe que você já pegou.
            </p>
          </div>
          <div className="cmd">
            <kbd>!ranking</kbd>
            <p>
              Top 3 da semana no chat, com o link da página pública (ranking
              completo e todos os peixes).
            </p>
          </div>
          <div className="cmd">
            <kbd>!comprar isca rara</kbd>
            <p>
              Com as Moedas e Loja ligadas: Isca rara, Vara de ouro, Linha turbo
              (lança na hora), Chamar cardume e Amuleto (contra maldições),
              pagos com as moedas do canal.
            </p>
          </div>
        </div>
      </Card>
      <Card title="Para você e seus mods">
        <div className="cmds">
          <div className="cmd">
            <kbd>!pescaria ligar</kbd>
            <p>
              Liga a pescaria (<kbd>!pescaria desligar</kbd> desliga).
            </p>
          </div>
          <div className="cmd">
            <kbd>!cardume</kbd>
            <p>
              Solta um cardume: peixes raros e pontos em dobro por alguns
              minutos.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
