import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_CURSES,
  FISH_RARITIES,
  FISH_REWARD_TYPES,
  FISH_REWARD_TYPE_IDS,
  MAX_CURSES,
  curseText,
  fishCatalog,
  fishRewardText,
  type FishCurse,
  type FishReward,
  type FishRewardType,
  type FisherDetail,
  type FisherRow,
} from "@clipei/shared";
import { nf } from "../api.ts";
import { Card, Options, Switch } from "../components/ui.tsx";
import { useApp } from "../state.tsx";

/** fetch com qualquer método (o `api` do painel só faz GET/POST). */
async function send<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(path, {
    method,
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw Object.assign(
      new Error((data as { error?: string }).error ?? `Erro ${res.status}`),
      { data },
    );
  return data as T;
}

const platformIcon = (p: string) =>
  p === "kick" ? "🟢" : p === "youtube" ? "▶️" : "💜";

// ─── Maldições ───────────────────────────────────────────────

const CURSE_EMOJIS = [
  "💀",
  "🐙",
  "👻",
  "🥾",
  "🦴",
  "🕸️",
  "🧟",
  "🐍",
  "🦈",
  "⚰️",
  "🔥",
  "🌀",
  "🪦",
  "😈",
  "🧪",
  "🦂",
];
const EMPTY_CURSE: FishCurse = {
  id: "",
  name: "",
  emoji: "💀",
  coins: 0,
  pct: 10,
  points: 0,
};

export function CursesTab() {
  const { me, saveSettings, toast } = useApp();
  const cfg = me!.settings.fishing;
  const curses = cfg.curses;
  const eco = me!.settings.economy;
  const [form, setForm] = useState<FishCurse>(EMPTY_CURSE);
  const [chance, setChance] = useState(curses.chance);
  useEffect(() => setChance(curses.chance), [curses.chance]);
  const editing = !!form.id;
  const set = (p: Partial<FishCurse>) => setForm((f) => ({ ...f, ...p }));
  const save = (patch: Partial<typeof curses>) =>
    saveSettings({ fishing: { curses: { ...curses, ...patch } } });
  const oneIn = Math.max(1, Math.round(100 / Math.max(0.1, chance)));

  async function saveCurse() {
    const name = form.name.trim();
    if (!name) return toast("Dê um nome para a maldição.", "err");
    if (!editing && curses.list.length >= MAX_CURSES)
      return toast(`Dá para ter até ${MAX_CURSES} maldições.`, "err");
    const list = editing
      ? curses.list.map((c) => (c.id === form.id ? { ...form, name } : c))
      : [...curses.list, { ...form, id: "", name }];
    await save({ list });
    toast(
      editing
        ? "Maldição atualizada."
        : `${form.emoji} ${name} agora assombra o lago!`,
      "ok",
    );
    setForm(EMPTY_CURSE);
  }

  async function removeCurse(c: FishCurse) {
    if (!window.confirm(`Tirar "${c.name}" do lago?`)) return;
    await save({ list: curses.list.filter((x) => x.id !== c.id) });
    if (form.id === c.id) setForm(EMPTY_CURSE);
    toast("Maldição removida.", "ok");
  }

  const preview = { ...form, name: form.name.trim() || "Sua maldição" };
  const sampleLoss = Math.min(
    1000,
    preview.coins + Math.floor((1000 * preview.pct) / 100),
  );

  return (
    <div className="grid">
      <div className="col">
        <Card
          title="Maldições do lago"
          subtitle="De vez em quando, em vez de peixe, vem uma maldição: a pessoa perde moedas e/ou pontos da semana"
          right={
            <Switch
              label="Maldições ligadas"
              checked={curses.enabled}
              onChange={(v) => void save({ enabled: v })}
            />
          }
        >
          <div className="field">
            <label className="field-label" htmlFor="curse-chance">
              <span>
                Chance de vir maldição: <b>{chance.toLocaleString("pt-BR")}%</b>{" "}
                <span className="muted">
                  · ≈ 1 em cada {nf.format(oneIn)} pescas
                </span>
              </span>
            </label>
            <input
              id="curse-chance"
              type="range"
              className="range"
              min={0.5}
              max={20}
              step={0.5}
              value={Math.min(20, chance)}
              onChange={(e) => setChance(Number(e.target.value))}
              onMouseUp={() => void save({ chance })}
              onTouchEnd={() => void save({ chance })}
              onKeyUp={() => void save({ chance })}
            />
            <div className="range-legend">
              <span>raro</span>
              <span>3% (recomendado)</span>
              <span>caótico</span>
            </div>
          </div>
          <ul className="curse-rules">
            <li>
              🧿 O <b>Amuleto</b> protege por 30 min: aparece na loja quando as
              maldições estão ligadas.
            </li>
            <li>
              🎣 Vara de ouro e Isca rara também diminuem a chance de maldição.
            </li>
            <li>💬 Maldição sempre aparece no chat, mesmo no modo na tela.</li>
            {!eco.enabled && (
              <li className="warn">
                🪙 A loja está desligada: as maldições só tiram pontos da
                semana.
              </li>
            )}
          </ul>
        </Card>
        <Card
          title={editing ? "Editar maldição" : "Criar maldição"}
          subtitle="Perda fixa, porcentagem do saldo, pontos, ou tudo junto"
        >
          <div className="fish-form">
            <div className="field">
              <label className="field-label" htmlFor="cname">
                Nome
              </label>
              <input
                id="cname"
                className="input"
                maxLength={40}
                placeholder="Ex.: Caveira do Mod, Polvo Ladrão"
                value={form.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </div>
            <div className="field">
              <span className="field-label">Emoji</span>
              <div
                className="fish-emojis"
                role="radiogroup"
                aria-label="Emoji da maldição"
              >
                {CURSE_EMOJIS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    role="radio"
                    aria-checked={form.emoji === e}
                    className={form.emoji === e ? "on" : ""}
                    onClick={() => set({ emoji: e })}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </div>
            <div className="curse-nums">
              <label className="field">
                <span className="field-label">% das {eco.currency}</span>
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={form.pct}
                  onChange={(e) => set({ pct: Number(e.target.value) })}
                />
              </label>
              <label className="field">
                <span className="field-label">{eco.currency} fixas</span>
                <input
                  className="input"
                  type="number"
                  min={0}
                  step={10}
                  value={form.coins}
                  onChange={(e) => set({ coins: Number(e.target.value) })}
                />
              </label>
              <label className="field">
                <span className="field-label">Pontos da semana</span>
                <input
                  className="input"
                  type="number"
                  min={0}
                  step={5}
                  value={form.points}
                  onChange={(e) => set({ points: Number(e.target.value) })}
                />
              </label>
            </div>
            <div className="curse-preview" aria-label="Prévia no chat">
              <span className="curse-preview-tag">Prévia no chat</span>
              <p>
                {preview.emoji} MALDIÇÃO! <b>ana</b> fisgou {preview.name}
                {eco.enabled && sampleLoss > 0
                  ? ` e perdeu ${nf.format(sampleLoss)} ${eco.emoji}`
                  : ""}
                {preview.points > 0
                  ? ` (-${nf.format(preview.points)} pts)`
                  : ""}
              </p>
              <small className="muted">
                com 1.000 {eco.currency} na carteira ·{" "}
                {curseText(preview, eco.currency)}
              </small>
            </div>
            <div className="row-actions">
              <button className="btn primary" onClick={() => void saveCurse()}>
                {editing ? "Salvar maldição" : "Criar maldição"}
              </button>
              {editing && (
                <button className="btn" onClick={() => setForm(EMPTY_CURSE)}>
                  Cancelar
                </button>
              )}
            </div>
          </div>
        </Card>
      </div>
      <div className="col">
        <Card
          title="Maldições no lago"
          subtitle={`${curses.list.length} de ${MAX_CURSES} · todas têm a mesma chance entre si`}
          right={
            <button
              className="btn sm"
              onClick={() => {
                if (
                  window.confirm(
                    "Voltar para as 4 maldições padrão? As suas serão apagadas.",
                  )
                )
                  void save({ list: DEFAULT_CURSES });
              }}
            >
              Restaurar padrão
            </button>
          }
        >
          {curses.list.length ? (
            <ul className="curse-list">
              {curses.list.map((c) => (
                <li key={c.id} className={form.id === c.id ? "on" : ""}>
                  <span className="curse-emoji" aria-hidden>
                    {c.emoji}
                  </span>
                  <div>
                    <b>{c.name}</b>
                    <small>{curseText(c, eco.currency)}</small>
                  </div>
                  <div className="curse-actions">
                    <button className="btn sm" onClick={() => setForm(c)}>
                      Editar
                    </button>
                    <button
                      className="btn sm ghost danger"
                      aria-label={`Remover ${c.name}`}
                      onClick={() => void removeCurse(c)}
                    >
                      ✕
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">
              Sem maldições: mesmo ligado, o lago só dá peixe.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}

// ─── Pescadores ──────────────────────────────────────────────

export function PlayersTab() {
  const { me, toast } = useApp();
  const cfg = me!.settings.fishing;
  const eco = me!.settings.economy;
  const catalog = useMemo(() => fishCatalog(cfg), [cfg]);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<FisherRow[] | null>(null);
  const [sel, setSel] = useState<FisherDetail | null>(null);
  const [coins, setCoins] = useState(100);
  const [points, setPoints] = useState(50);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    send<{ rows: FisherRow[] }>(
      "GET",
      `/api/fishing/players?q=${encodeURIComponent(q.trim())}`,
    )
      .then((r) => setRows(r.rows))
      .catch(() => setRows([]));
  }, [q]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  async function open(key: string) {
    try {
      setSel(
        await send<FisherDetail>(
          "GET",
          `/api/fishing/player?key=${encodeURIComponent(key)}`,
        ),
      );
      // no celular o detalhe fica embaixo da lista
      if (window.innerWidth < 900)
        setTimeout(
          () =>
            document
              .getElementById("fisher-detail")
              ?.scrollIntoView({ behavior: "smooth", block: "start" }),
          50,
        );
    } catch (err) {
      toast((err as Error).message, "err");
    }
  }

  async function adjust(
    change: {
      coins?: number;
      points?: number;
      species?: { id: string; delta: number };
      reset?: "week" | "all";
    },
    ok: string,
  ) {
    if (!sel) return;
    setBusy(true);
    try {
      const r = await send<{ player: FisherDetail | null }>(
        "POST",
        "/api/fishing/player/adjust",
        { key: sel.key, ...change },
      );
      setSel(r.player);
      toast(ok, "ok");
      load();
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  const species = sel
    ? Object.entries(sel.species)
        .map(([id, n]) => ({ id, n, f: catalog.find((x) => x.id === id) }))
        .sort((a, b) => b.n - a.n)
    : [];

  return (
    <div className="grid players-grid">
      <Card
        title="Quem já pescou"
        subtitle="Procure pelo nome no chat e clique para ver e mexer"
      >
        <input
          className="input"
          type="search"
          placeholder="Buscar pescador…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Buscar pescador"
        />
        {rows === null ? (
          <p className="muted">Carregando…</p>
        ) : rows.length ? (
          <ul className="player-list">
            {rows.map((r) => (
              <li key={r.key}>
                <button
                  className={sel?.key === r.key ? "on" : ""}
                  onClick={() => void open(r.key)}
                >
                  <span
                    className="player-dot"
                    style={{ background: r.color }}
                    aria-hidden
                  />
                  <span className="player-name">
                    <b>{r.name}</b>
                    <small>
                      {platformIcon(r.platform)} {nf.format(r.catches)} peixes
                      {r.curses ? ` · ${nf.format(r.curses)} 💀` : ""}
                    </small>
                  </span>
                  <span className="player-pts">
                    <b>{nf.format(r.week)}</b>
                    <small>pts semana</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">
            {q
              ? "Ninguém com esse nome."
              : "Ninguém pescou no seu canal ainda."}
          </p>
        )}
      </Card>
      {sel ? (
        <Card
          id="fisher-detail"
          title={sel.name}
          subtitle={`${platformIcon(sel.platform)} ${sel.weekPos ? `${sel.weekPos}º da semana` : "fora do ranking da semana"} · ${nf.format(sel.catches)} peixes · ${nf.format(sel.curses)} ${sel.curses === 1 ? "maldição" : "maldições"}`}
          right={
            <button
              className="btn sm ghost"
              onClick={() => setSel(null)}
              aria-label="Fechar"
            >
              ✕
            </button>
          }
        >
          <div className="player-stats">
            <div>
              <small>Pontos da semana</small>
              <b>{nf.format(sel.week)}</b>
            </div>
            <div>
              <small>Pontos no total</small>
              <b>{nf.format(sel.total)}</b>
            </div>
            <div>
              <small>{eco.currency}</small>
              <b>
                {sel.coins === null
                  ? "—"
                  : `${eco.emoji} ${nf.format(sel.coins)}`}
              </b>
            </div>
          </div>
          <div className="player-adjust">
            {sel.coins !== null && (
              <div className="adjust-row">
                <span>{eco.emoji} Moedas</span>
                <input
                  className="input"
                  type="number"
                  min={1}
                  value={coins}
                  onChange={(e) =>
                    setCoins(Math.max(1, Number(e.target.value)))
                  }
                  aria-label="Quantidade de moedas"
                />
                <button
                  className="btn sm danger"
                  disabled={busy}
                  onClick={() =>
                    void adjust(
                      { coins: -coins },
                      `Tirou ${nf.format(coins)} ${eco.currency} de ${sel.name}.`,
                    )
                  }
                >
                  − Tirar
                </button>
                <button
                  className="btn sm"
                  disabled={busy}
                  onClick={() =>
                    void adjust(
                      { coins },
                      `Deu ${nf.format(coins)} ${eco.currency} para ${sel.name}.`,
                    )
                  }
                >
                  + Dar
                </button>
              </div>
            )}
            <div className="adjust-row">
              <span>🏆 Pontos</span>
              <input
                className="input"
                type="number"
                min={1}
                value={points}
                onChange={(e) => setPoints(Math.max(1, Number(e.target.value)))}
                aria-label="Quantidade de pontos"
              />
              <button
                className="btn sm danger"
                disabled={busy}
                onClick={() =>
                  void adjust(
                    { points: -points },
                    `Tirou ${nf.format(points)} pts de ${sel.name}.`,
                  )
                }
              >
                − Tirar
              </button>
              <button
                className="btn sm"
                disabled={busy}
                onClick={() =>
                  void adjust(
                    { points },
                    `Deu ${nf.format(points)} pts para ${sel.name}.`,
                  )
                }
              >
                + Dar
              </button>
            </div>
          </div>
          <h3 className="sub-h">Coleção</h3>
          {species.length ? (
            <ul className="player-fish">
              {species.map(({ id, n, f }) => (
                <li
                  key={id}
                  style={{
                    ["--rc" as string]: f
                      ? FISH_RARITIES[f.rarity].color
                      : "#888",
                  }}
                >
                  <span className="fish-emoji" aria-hidden>
                    {f?.emoji ?? "🐟"}
                  </span>
                  <span>
                    <b>{f?.name ?? "Peixe removido"}</b>
                    <small>
                      {f ? FISH_RARITIES[f.rarity].label : "—"} · {nf.format(n)}
                      ×
                    </small>
                  </span>
                  <button
                    className="btn sm ghost"
                    disabled={busy}
                    title="Tirar 1 deste peixe"
                    onClick={() =>
                      void adjust(
                        { species: { id, delta: -1 } },
                        `Tirou 1 ${f?.name ?? "peixe"} de ${sel.name}.`,
                      )
                    }
                  >
                    −1
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Coleção vazia.</p>
          )}
          <div className="danger-zone">
            <button
              className="btn sm"
              disabled={busy}
              onClick={() =>
                window.confirm(`Zerar os pontos da semana de ${sel.name}?`) &&
                void adjust({ reset: "week" }, `Semana de ${sel.name} zerada.`)
              }
            >
              Zerar semana
            </button>
            <button
              className="btn sm danger"
              disabled={busy}
              onClick={() =>
                window.confirm(
                  `Apagar ${sel.name} da pescaria? Some do ranking e perde toda a coleção (as moedas continuam).`,
                ) &&
                void adjust(
                  { reset: "all" },
                  `${sel.name} foi apagado da pescaria.`,
                ).then(() => setSel(null))
              }
            >
              Apagar da pescaria
            </button>
          </div>
        </Card>
      ) : (
        <Card title="Nenhum pescador aberto">
          <div className="empty-hint">
            <span aria-hidden>🎣</span>
            <p>
              Escolha alguém na lista para tirar ou dar moedas e pontos, mexer
              na coleção ou apagar da pescaria. Bom para punir quem burla,
              desfazer bugs ou premiar alguém.
            </p>
          </div>
        </Card>
      )}
    </div>
  );
}

// ─── Pontos do canal (Twitch) ────────────────────────────────

export const REWARD_COLORS: Record<FishRewardType, string> = {
  gold: "#F5B700",
  luck: "#E0A82E",
  bait: "#C2185B",
  turbo: "#1E88E5",
  shoal: "#00ACC1",
  points2x: "#7E57C2",
  coins: "#43A047",
  shield: "#6A1B9A",
};

interface RewardsInfo {
  rewards: FishReward[];
  twitch: { connected: boolean; scope: boolean; login: string };
  max: number;
  demo?: boolean;
}

const COOLDOWNS = [
  { value: 0, label: "Sem espera" },
  { value: 60, label: "1 min" },
  { value: 300, label: "5 min" },
  { value: 600, label: "10 min" },
  { value: 1800, label: "30 min" },
  { value: 3600, label: "1 h" },
];

function draftFrom(
  type: FishRewardType,
): Omit<FishReward, "id" | "twitchId"> & { id?: string } {
  const d = FISH_REWARD_TYPES[type];
  return {
    type,
    title: d.title,
    cost: d.cost,
    minutes: d.minutes,
    amount: d.amount,
    scope: "me",
    enabled: true,
    cooldownSec: type === "shoal" ? 600 : 0,
  };
}

export function RewardsTab() {
  const { me, toast } = useApp();
  const eco = me!.settings.economy;
  const curses = me!.settings.fishing.curses.enabled;
  const fishingOn = me!.settings.fishing.enabled;
  const [info, setInfo] = useState<RewardsInfo | null>(null);
  const [form, setForm] = useState<ReturnType<typeof draftFrom> | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    send<RewardsInfo>("GET", "/api/fishing/rewards")
      .then(setInfo)
      .catch(() =>
        setInfo({
          rewards: [],
          twitch: { connected: false, scope: false, login: "" },
          max: 12,
        }),
      );
  }, []);
  useEffect(load, [load]);

  const ready =
    !!info && info.twitch.connected && info.twitch.scope && !info.demo;
  const set = (p: Partial<NonNullable<typeof form>>) =>
    setForm((f) => (f ? { ...f, ...p } : f));

  async function save() {
    if (!form) return;
    if (!form.title.trim())
      return toast("Dê um nome para a recompensa.", "err");
    setBusy(true);
    try {
      const r = form.id
        ? await send<RewardsInfo>(
            "PATCH",
            `/api/fishing/rewards/${form.id}`,
            form,
          )
        : await send<RewardsInfo>("POST", "/api/fishing/rewards", form);
      setInfo(r);
      toast(
        form.id
          ? "Recompensa atualizada na Twitch."
          : "Recompensa criada no seu canal da Twitch! 🎉",
        "ok",
      );
      setForm(null);
    } catch (err) {
      toast((err as Error).message, "err");
      const data = (err as { data?: RewardsInfo }).data;
      if (data?.rewards) setInfo(data);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(r: FishReward) {
    setBusy(true);
    try {
      setInfo(
        await send<RewardsInfo>("PATCH", `/api/fishing/rewards/${r.id}`, {
          enabled: !r.enabled,
        }),
      );
      toast(
        r.enabled
          ? "Recompensa escondida do chat."
          : "Recompensa visível de novo.",
        "ok",
      );
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  async function remove(r: FishReward) {
    if (!window.confirm(`Apagar "${r.title}" do seu canal da Twitch?`)) return;
    setBusy(true);
    try {
      setInfo(
        await send<RewardsInfo>("DELETE", `/api/fishing/rewards/${r.id}`),
      );
      if (form?.id === r.id) setForm(null);
      toast("Recompensa apagada da Twitch.", "ok");
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  const types = FISH_REWARD_TYPE_IDS.filter(
    (t) => t !== "shield" || curses,
  ).filter((t) => t !== "coins" || eco.enabled);

  return (
    <>
      {info && !ready && (
        <div className="notice warn">
          {info.demo || !info.twitch.connected ? (
            <p>
              <b>Conecte a sua Twitch</b> para criar recompensas de pontos do
              canal direto daqui.
            </p>
          ) : (
            <p>
              <b>Falta uma permissão da Twitch</b> (gerenciar recompensas de
              pontos). Reconecte para liberar.
            </p>
          )}
          <a className="btn twitch sm" href="/api/auth/twitch/login">
            {info.twitch.connected ? "Reconectar Twitch" : "Conectar Twitch"}
          </a>
        </div>
      )}
      <div className="grid">
        <div className="col">
          <Card
            title="Modelos"
            subtitle="Escolha um efeito: a gente cria a recompensa no seu canal da Twitch e o chat resgata com pontos do canal"
          >
            <div className="reward-templates">
              {types.map((t) => {
                const d = FISH_REWARD_TYPES[t];
                return (
                  <button
                    key={t}
                    className={`reward-tpl ${form?.type === t && !form.id ? "on" : ""}`}
                    style={{ ["--rw" as string]: REWARD_COLORS[t] }}
                    disabled={!ready}
                    onClick={() => {
                      setForm(draftFrom(t));
                      if (window.innerWidth < 900)
                        setTimeout(
                          () =>
                            document
                              .getElementById("reward-form")
                              ?.scrollIntoView({
                                behavior: "smooth",
                                block: "start",
                              }),
                          50,
                        );
                    }}
                  >
                    <span className="reward-tpl-emoji" aria-hidden>
                      {d.emoji}
                    </span>
                    <b>{d.name}</b>
                    <small>{d.desc}</small>
                  </button>
                );
              })}
            </div>
            <p className="muted foot-note">
              Só canais <b>Afiliados ou Parceiros</b> têm pontos do canal. Os
              resgates entram na hora; se a pescaria estiver desligada ou não
              der para usar, os pontos voltam sozinhos para a pessoa.
            </p>
          </Card>
          {form && (
            <Card
              id="reward-form"
              title={
                form.id
                  ? "Editar recompensa"
                  : `Nova: ${FISH_REWARD_TYPES[form.type].name}`
              }
              subtitle={fishRewardText(form, eco.currency)}
            >
              <div className="reward-form">
                <div className="field">
                  <label className="field-label" htmlFor="rw-title">
                    Nome na Twitch{" "}
                    <span className="muted">({form.title.length}/45)</span>
                  </label>
                  <input
                    id="rw-title"
                    className="input"
                    maxLength={45}
                    value={form.title}
                    onChange={(e) => set({ title: e.target.value })}
                  />
                </div>
                <div className="curse-nums">
                  <label className="field">
                    <span className="field-label">Custo (pontos do canal)</span>
                    <input
                      className="input"
                      type="number"
                      min={1}
                      step={100}
                      value={form.cost}
                      onChange={(e) => set({ cost: Number(e.target.value) })}
                    />
                  </label>
                  {FISH_REWARD_TYPES[form.type].uses === "minutes" && (
                    <label className="field">
                      <span className="field-label">Duração (min)</span>
                      <input
                        className="input"
                        type="number"
                        min={1}
                        max={form.type === "shoal" ? 10 : 180}
                        value={form.minutes}
                        onChange={(e) =>
                          set({ minutes: Number(e.target.value) })
                        }
                      />
                    </label>
                  )}
                  {FISH_REWARD_TYPES[form.type].uses === "amount" && (
                    <label className="field">
                      <span className="field-label">
                        {form.type === "coins"
                          ? `${eco.currency} que ganha`
                          : "Lançamentos"}
                      </span>
                      <input
                        className="input"
                        type="number"
                        min={1}
                        value={form.amount}
                        onChange={(e) =>
                          set({ amount: Number(e.target.value) })
                        }
                      />
                    </label>
                  )}
                  <label className="field">
                    <span className="field-label">Espera entre resgates</span>
                    <select
                      className="input"
                      value={form.cooldownSec}
                      onChange={(e) =>
                        set({ cooldownSec: Number(e.target.value) })
                      }
                    >
                      {COOLDOWNS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {FISH_REWARD_TYPES[form.type].scope && (
                  <div className="field">
                    <span className="field-label">Quem ganha</span>
                    <Options
                      name="rw-scope"
                      value={form.scope}
                      onChange={(v) => set({ scope: v })}
                      options={[
                        {
                          value: "me" as const,
                          label: "🙋 Quem resgatou",
                          hint: "Bônus individual",
                        },
                        {
                          value: "all" as const,
                          label: "🎉 O chat todo",
                          hint: "Evento coletivo: vale um custo maior",
                        },
                      ]}
                    />
                  </div>
                )}
                <div
                  className="tw-reward-preview"
                  style={{ ["--rw" as string]: REWARD_COLORS[form.type] }}
                  aria-label="Prévia na Twitch"
                >
                  <span className="tw-reward-icon" aria-hidden>
                    {FISH_REWARD_TYPES[form.type].emoji}
                  </span>
                  <b>{form.title || "Sem nome"}</b>
                  <span className="tw-reward-cost">
                    ◈ {nf.format(form.cost || 0)}
                  </span>
                </div>
                <div className="row-actions">
                  <button
                    className="btn primary"
                    disabled={busy || !ready}
                    onClick={() => void save()}
                  >
                    {busy
                      ? "Enviando para a Twitch…"
                      : form.id
                        ? "Salvar na Twitch"
                        : "Criar na Twitch"}
                  </button>
                  <button className="btn" onClick={() => setForm(null)}>
                    Cancelar
                  </button>
                </div>
              </div>
            </Card>
          )}
        </div>
        <div className="col">
          <Card
            title="Suas recompensas"
            subtitle={
              info
                ? `${info.rewards.length} de ${info.max} · ${fishingOn ? "aparecem para o chat" : "pausadas: a pescaria está desligada"}`
                : "Carregando…"
            }
          >
            {info?.rewards.length ? (
              <ul className="reward-list">
                {info.rewards.map((r) => (
                  <li
                    key={r.id}
                    style={{ ["--rw" as string]: REWARD_COLORS[r.type] }}
                    className={`${r.enabled ? "" : "is-off"} ${form?.id === r.id ? "on" : ""}`}
                  >
                    <span className="reward-icon" aria-hidden>
                      {FISH_REWARD_TYPES[r.type].emoji}
                    </span>
                    <div className="reward-info">
                      <b>{r.title}</b>
                      <small>{fishRewardText(r, eco.currency)}</small>
                      <span className="reward-chips">
                        <span className="rw-chip">◈ {nf.format(r.cost)}</span>
                        {r.cooldownSec > 0 && (
                          <span className="rw-chip">
                            ⏱{" "}
                            {COOLDOWNS.find((c) => c.value === r.cooldownSec)
                              ?.label ??
                              `${Math.round(r.cooldownSec / 60)} min`}
                          </span>
                        )}
                        {r.error ? (
                          <span className="rw-chip err" title={r.error}>
                            ⚠ {r.error}
                          </span>
                        ) : !r.enabled ? (
                          <span className="rw-chip">Escondida</span>
                        ) : !fishingOn ? (
                          <span className="rw-chip">Pausada</span>
                        ) : (
                          <span className="rw-chip ok">● Na Twitch</span>
                        )}
                      </span>
                    </div>
                    <div className="reward-actions">
                      <Switch
                        label={`${r.title} visível`}
                        checked={r.enabled}
                        onChange={() => void toggle(r)}
                      />
                      <button
                        className="btn sm"
                        disabled={busy}
                        onClick={() => {
                          setForm({ ...r });
                          setTimeout(
                            () =>
                              document
                                .getElementById("reward-form")
                                ?.scrollIntoView({
                                  behavior: "smooth",
                                  block: "start",
                                }),
                            50,
                          );
                        }}
                      >
                        Editar
                      </button>
                      <button
                        className="btn sm ghost danger"
                        disabled={busy}
                        aria-label={`Apagar ${r.title}`}
                        onClick={() => void remove(r)}
                      >
                        ✕
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="empty-hint">
                <span aria-hidden>◈</span>
                <p>
                  Nenhuma recompensa ainda. Comece pelo{" "}
                  <b>Ouro em dobro para o chat todo</b>: vira um evento na live
                  e faz todo mundo pescar ao mesmo tempo.
                </p>
              </div>
            )}
            {info?.rewards.some((r) => r.error) && (
              <button
                className="btn sm"
                disabled={busy}
                onClick={() =>
                  void send<RewardsInfo>(
                    "POST",
                    "/api/fishing/rewards/sync",
                  ).then(setInfo)
                }
              >
                Tentar sincronizar de novo
              </button>
            )}
          </Card>
          <Card title="Como funciona">
            <ul className="curse-rules">
              <li>
                ◈ As recompensas aparecem no menu de pontos do canal da sua
                Twitch, com o nome e o custo que você escolher.
              </li>
              <li>
                ⚡ O efeito entra na hora e o bot avisa no chat (ex.: “ouro em
                dobro para todo mundo por 15 min”).
              </li>
              <li>
                ↩️ Pescaria desligada? As recompensas ficam pausadas na Twitch.
                Se algo não puder ser usado, os pontos voltam.
              </li>
              <li>🟢 Kick e YouTube ainda não têm pontos do canal por aqui.</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
