import {
  FISH_RARITIES,
  FISH_RARITY_EMOJI,
  FISH_RARITY_ORDER,
  FISH_SPECIES,
  defaultGameSupport,
  fishCatalog,
  normalizeFishingConfig,
  parseCommand,
  supportRule,
  type ChatEvent,
  type FishCatch,
  type FishRarity,
  type FishRecord,
  type FishSpecies,
  type FisherRow,
  type FishCurse,
  type PublicFisher,
  type FishingCaster,
  type FishingConfig,
  type FishingRankRow,
  type FishingSnapshot,
  type FishingStats,
  type GameSupportConfig,
  type SupportEvent,
} from "@clipei/shared";

/**
 * Pescaria da Live: roda a live inteira, num canto do overlay.
 * Cada pessoa lança com !pescar (com espera entre lançamentos); alguns segundos depois sai
 * um peixe sorteado por raridade, com peso e pontos. O progresso fica salvo por canal:
 * coleção de espécies, pontos da semana (zera toda segunda) e pontos de sempre.
 */

const MAX_PLAYERS = 3000;
const RECENT_MS = 25_000;

export interface FishingPlayer {
  name: string;
  color: string;
  /** pontos da semana atual */
  week: number;
  weekCatches: number;
  total: number;
  catches: number;
  species: Record<string, number>;
  /** maior peixe (n = nome e r = raridade guardados, caso o peixe saia do catálogo) */
  best?: { fish: string; kg: number; n?: string; r?: FishRarity };
  lastCastAt?: number;
  /** isca rara: próximos lançamentos com sorte */
  luckCasts?: number;
  /** vara de ouro: sorte até esse horário */
  luckUntil?: number;
  /** ouro em dobro só para essa pessoa até */
  goldUntil?: number;
  /** pontos em dobro até */
  pointsUntil?: number;
  /** amuleto contra maldições até */
  shieldUntil?: number;
  /** maldições que já pegou */
  curses?: number;
}

/** O que fica salvo de cada canal. */
export interface FishingSave {
  week: string;
  players: Record<string, FishingPlayer>;
  lastWeekTop: FishingRankRow[];
  species: Record<string, number>;
  totalCatches: number;
  biggest: FishRecord | null;
  /** maior exemplar de cada espécie no canal */
  records?: Record<string, FishRecord>;
  totalCurses?: number;
}

interface Cast {
  id: number;
  key: string;
  name: string;
  color: string;
  castAt: number;
  biteAt: number;
  luck: number;
  double: boolean;
}

export type FishingAction =
  | { type: "none" }
  | { type: "cast" }
  | { type: "cooldown"; waitSec: number }
  | { type: "say"; text: string };

export interface FishingSupportResult {
  applied: boolean;
  effect: string | null;
}

const COLORS = [
  "#FF4D6D",
  "#7C5CFF",
  "#00E0FF",
  "#FFC300",
  "#3DFF8B",
  "#FF7A00",
  "#FF5CF4",
  "#9EF01A",
  "#5CA8FF",
];

export function emptyFishingSave(week: string): FishingSave {
  return {
    week,
    players: {},
    lastWeekTop: [],
    species: {},
    totalCatches: 0,
    biggest: null,
  };
}

/** Semana no horário de Brasília, no formato ISO (2026-W48). Vira toda segunda à meia-noite. */
export function fishingWeek(now: number) {
  const d = new Date(now - 3 * 3600_000);
  const day = (d.getUTCDay() + 6) % 7; // segunda = 0
  const thursday = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3),
  );
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.ceil(
    ((thursday.getTime() - yearStart) / 86_400_000 + 1) / 7,
  );
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** Peixe pelo id (no catálogo do canal, nos padrão, ou um genérico se saiu do catálogo). */
export function fishInfo(
  id: string,
  catalog: FishSpecies[] = FISH_SPECIES as readonly FishSpecies[] as FishSpecies[],
): FishSpecies {
  return (
    catalog.find((f) => f.id === id) ??
    (FISH_SPECIES as readonly FishSpecies[]).find((f) => f.id === id) ?? {
      id,
      name: "Peixe misterioso",
      rarity: "comum",
      min: 0.1,
      max: 1,
      color: "#9fb0a6",
    }
  );
}
export const kgText = (kg: number) =>
  kg < 1
    ? `${Math.round(kg * 1000)} g`
    : `${kg.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} kg`;

export class FishingGame {
  config: FishingConfig = normalizeFishingConfig(undefined);
  support: GameSupportConfig = defaultGameSupport("fishing");
  dirty = true;
  readonly save: FishingSave;

  private casts = new Map<string, Cast>();
  private recent: FishCatch[] = [];
  private seq = 0;
  private shoalUntil = 0;
  /** ouro em dobro para o chat todo */
  private goldUntil = 0;

  constructor(
    save: FishingSave | null,
    private onSave: (s: FishingSave) => void = () => {},
    private rng: () => number = Math.random,
    now = Date.now(),
  ) {
    this.save = save ?? emptyFishingSave(fishingWeek(now));
    this.rollWeek(now);
  }

  /** Peixes do canal (padrão + criados pelo streamer). */
  get catalog(): FishSpecies[] {
    return fishCatalog(this.config);
  }

  get shoalActive() {
    return Date.now() < this.shoalUntil;
  }

  // ─── Chat ──────────────────────────────────────────────────

  /** Link da página pública (o !ranking manda). */
  publicUrl = "";

  handle(e: ChatEvent, now = Date.now()): FishingAction {
    const cmd = parseCommand(e.text);
    if (!cmd) return { type: "none" };
    const key = `${e.platform}:${e.user.id}`;
    switch (cmd.name) {
      case "pescar":
      case "pesca":
      case "pescaria":
      case "fish":
        return this.cast(key, e.user.displayName, e.user.color, now);
      case "peixes":
      case "colecao":
      case "minhapesca":
        return { type: "say", text: this.summary(key, e.user.displayName) };
      case "ranking":
      case "top":
        return { type: "say", text: this.rankingText(this.publicUrl) };
      default:
        return { type: "none" };
    }
  }

  /** Lança a linha. `instant` (pontos do canal) pula a espera. */
  cast(
    key: string,
    name: string,
    color: string | undefined,
    now = Date.now(),
    instant = false,
  ): FishingAction {
    if (!this.config.enabled) return { type: "none" };
    this.rollWeek(now);
    if (this.casts.has(key)) return { type: "none" };
    const p = this.player(key, name, color);
    const shoal = now < this.shoalUntil;
    const wait = (this.config.cooldownSec * 1000) / (shoal ? 2 : 1);
    if (!instant && p.lastCastAt && now - p.lastCastAt < wait)
      return {
        type: "cooldown",
        waitSec: Math.ceil((wait - (now - p.lastCastAt)) / 1000),
      };
    let luck = 1;
    if (p.luckCasts && p.luckCasts > 0) {
      luck *= 2.5;
      p.luckCasts--;
    }
    if (p.luckUntil && now < p.luckUntil) luck *= 2;
    if (shoal) luck *= 2;
    if (instant) luck *= 1.3;
    p.lastCastAt = now;
    const bite = shoal ? 2500 + this.rng() * 2500 : 4000 + this.rng() * 5000;
    this.casts.set(key, {
      id: ++this.seq,
      key,
      name: p.name,
      color: p.color,
      castAt: now,
      biteAt: now + bite,
      luck: Math.min(5, luck),
      double: shoal,
    });
    this.dirty = true;
    return { type: "cast" };
  }

  // ─── Apoios ────────────────────────────────────────────────

  special(e: SupportEvent, now = Date.now()): FishingSupportResult {
    const none = { applied: false, effect: null };
    if (!this.config.enabled) return none;
    const rule = supportRule(this.support, e);
    if (!rule) return none;
    if (e.kind === "raid") {
      this.shoal(now, rule.p.seconds ?? 120);
      return {
        applied: true,
        effect: `CARDUME! Peixes raros e pontos em dobro por ${Math.round((rule.p.seconds ?? 120) / 60)} min`,
      };
    }
    if (!e.user) return none;
    const key = `${e.platform}:${e.user.id}`;
    const p = this.player(key, e.user.name, e.user.color);
    if (e.kind === "points") {
      const r = this.cast(key, e.user.name, e.user.color, now, true);
      return r.type === "cast"
        ? { applied: true, effect: `${p.name} lançou a linha na hora` }
        : none;
    }
    if (e.kind === "bits") {
      p.luckCasts = (p.luckCasts ?? 0) + (rule.p.casts ?? 3);
      this.persist();
      return {
        applied: true,
        effect: `ISCA RARA para ${p.name} (${p.luckCasts} lançamentos com chance maior de peixe raro)`,
      };
    }
    p.luckUntil =
      Math.max(p.luckUntil ?? 0, now) + (rule.p.minutes ?? 30) * 60_000;
    this.persist();
    return {
      applied: true,
      effect: `VARA DE OURO para ${p.name} (${rule.p.minutes ?? 30} min com o dobro de chance de peixe raro)`,
    };
  }

  /**
   * Item da loja ou recompensa de pontos do canal:
   * isca (próximos `n` lançamentos), vara de ouro, ouro em dobro, pontos em dobro e amuleto (`n` minutos).
   */
  applyItem(
    key: string,
    name: string,
    item: "bait" | "rod" | "gold" | "points" | "shield",
    now = Date.now(),
    n?: number,
  ) {
    const p = this.player(key, name, undefined);
    const add = (until: number | undefined, min: number) =>
      Math.max(until ?? 0, now) + min * 60_000;
    if (item === "bait") p.luckCasts = (p.luckCasts ?? 0) + (n ?? 3);
    else if (item === "rod") p.luckUntil = add(p.luckUntil, n ?? 30);
    else if (item === "gold") p.goldUntil = add(p.goldUntil, n ?? 15);
    else if (item === "points") p.pointsUntil = add(p.pointsUntil, n ?? 15);
    else p.shieldUntil = add(p.shieldUntil, n ?? 30);
    this.persist();
    return p;
  }

  /** Ouro em dobro para o chat todo. */
  goldAll(now: number, minutes: number) {
    this.goldUntil = Math.max(this.goldUntil, now) + minutes * 60_000;
    this.dirty = true;
  }

  /** Multiplicador das moedas da pesca para essa pessoa agora. */
  coinMultiplier(key: string, now = Date.now()) {
    const p = this.save.players[key];
    return now < this.goldUntil || (p?.goldUntil && now < p.goldUntil) ? 2 : 1;
  }

  // ─── Gestão do streamer ────────────────────────────────────

  /** Pescadores (mais pontos de sempre primeiro), com busca pelo nome. */
  fishers(query = "", limit = 50): FisherRow[] {
    const q = query.trim().replace(/^@/, "").toLowerCase();
    return Object.entries(this.save.players)
      .filter(([, p]) => !q || p.name.toLowerCase().includes(q))
      .sort(([, a], [, b]) => b.total - a.total || b.catches - a.catches)
      .slice(0, limit)
      .map(([key, p]) => ({
        key,
        name: p.name,
        color: p.color,
        platform: key.split(":")[0],
        week: p.week,
        total: p.total,
        catches: p.catches,
        curses: p.curses ?? 0,
      }));
  }

  /** Detalhe de um pescador pela chave. */
  fisherByKey(key: string): PublicFisher | null {
    const p = this.save.players[key];
    return p ? this.describe(p) : null;
  }

  /**
   * Streamer mexe na pesca de alguém: tira (ou dá) pontos e tira peixes da coleção.
   * `points` mexe na semana e no total; `species` tira/dá unidades de um peixe; `reset` zera.
   */
  adjustFisher(
    key: string,
    change: {
      points?: number;
      species?: { id: string; delta: number };
      reset?: "week" | "all";
    },
  ) {
    const p = this.save.players[key];
    if (!p) return null;
    if (change.reset === "all") {
      delete this.save.players[key];
      this.persist();
      return null;
    }
    if (change.reset === "week") {
      p.week = 0;
      p.weekCatches = 0;
    }
    if (change.points) {
      const d = Math.round(change.points);
      p.week = Math.max(0, p.week + d);
      p.total = Math.max(0, p.total + d);
    }
    if (change.species && change.species.delta) {
      const { id, delta } = change.species;
      const next = Math.max(0, (p.species[id] ?? 0) + Math.round(delta));
      const diff = next - (p.species[id] ?? 0);
      if (next) p.species[id] = next;
      else delete p.species[id];
      this.save.species[id] = Math.max(0, (this.save.species[id] ?? 0) + diff);
      p.catches = Math.max(0, p.catches + diff);
      if (!next && p.best?.fish === id) delete p.best;
    }
    this.persist();
    return p;
  }

  /** Já está com a linha na água? */
  isCasting(key: string) {
    return this.casts.has(key);
  }

  /** Cardume: sorte e pontos em dobro e espera pela metade. */
  shoal(now: number, seconds: number) {
    this.shoalUntil = Math.max(this.shoalUntil, now) + seconds * 1000;
    this.dirty = true;
  }

  // ─── Tempo ─────────────────────────────────────────────────

  /** Resolve as linhas que já beliscaram. Devolve as pescas novas (para o bot anunciar). */
  update(now = Date.now()): FishCatch[] {
    const out: FishCatch[] = [];
    for (const c of [...this.casts.values()]) {
      if (now < c.biteAt) continue;
      this.casts.delete(c.key);
      out.push(this.land(c, now));
    }
    const before = this.recent.length;
    this.recent = this.recent.filter((r) => now - r.at < RECENT_MS);
    if (out.length || before !== this.recent.length) this.dirty = true;
    if (this.shoalUntil && now >= this.shoalUntil) {
      this.shoalUntil = 0;
      this.dirty = true;
    }
    return out;
  }

  /** Para tudo (outro jogo começou ou a pescaria foi desligada): as linhas voltam sem peixe. */
  reelIn() {
    if (!this.casts.size) return;
    for (const c of this.casts.values()) {
      const p = this.save.players[c.key];
      if (p) p.lastCastAt = undefined;
    }
    this.casts.clear();
    this.dirty = true;
  }

  private land(c: Cast, now: number): FishCatch {
    const curse = this.rollCurse(c, now);
    if (curse) return this.cursed(c, curse, now);
    const sp = this.pickFish(c.luck, this.catalog);
    const catalog = this.catalog;
    const rarity = sp.rarity;
    // peso: mais comum perto do meio, às vezes um gigante
    const t = Math.min(
      1,
      Math.pow(this.rng(), 1.6) + (this.rng() < 0.05 ? 0.4 : 0),
    );
    const kg = Math.round((sp.min + (sp.max - sp.min) * t) * 100) / 100;
    const base = FISH_RARITIES[rarity].points;
    const factor = 0.6 + t;
    const p = this.save.players[c.key];
    const boosted = !!(p.pointsUntil && now < p.pointsUntil);
    const points = Math.round(
      base * factor * (c.double ? 2 : 1) * (boosted ? 2 : 1),
    );
    const firstTime = !p.species[sp.id];
    p.species[sp.id] = (p.species[sp.id] ?? 0) + 1;
    p.week += points;
    p.total += points;
    p.catches++;
    p.weekCatches++;
    const bestRarity = p.best
      ? (p.best.r ?? fishInfo(p.best.fish, catalog).rarity)
      : null;
    if (
      rarity !== "lixo" &&
      (!p.best ||
        !bestRarity ||
        FISH_RARITY_ORDER.indexOf(rarity) >
          FISH_RARITY_ORDER.indexOf(bestRarity) ||
        (bestRarity === rarity && kg > p.best.kg))
    )
      p.best = { fish: sp.id, kg, n: sp.name, r: rarity };
    this.save.species[sp.id] = (this.save.species[sp.id] ?? 0) + 1;
    this.save.totalCatches++;
    if (rarity !== "lixo" && (!this.save.biggest || kg > this.save.biggest.kg))
      this.save.biggest = { name: p.name, fish: sp.id, fishName: sp.name, kg };
    const records = (this.save.records ??= {});
    if (!records[sp.id] || kg > records[sp.id].kg)
      records[sp.id] = { name: p.name, fish: sp.id, fishName: sp.name, kg };
    const fc: FishCatch = {
      id: c.id,
      key: c.key,
      name: p.name,
      color: p.color,
      fish: sp.id,
      fishName: sp.name,
      fishColor: sp.color,
      ...(sp.emoji ? { fishEmoji: sp.emoji } : {}),
      rarity,
      kg,
      points,
      firstTime,
      at: now,
      ...(boosted ? { boosted } : {}),
    };
    this.recent.unshift(fc);
    this.recent = this.recent.slice(0, 4);
    this.persist();
    return fc;
  }

  /** Às vezes vem uma maldição (a sorte da isca/vara diminui a chance; o amuleto protege). */
  private rollCurse(c: Cast, now: number): FishCurse | null {
    const cfg = this.config.curses;
    if (!cfg?.enabled || !cfg.list.length) return null;
    const p = this.save.players[c.key];
    if (p?.shieldUntil && now < p.shieldUntil) return null;
    if (this.rng() * 100 >= cfg.chance / Math.max(1, c.luck)) return null;
    return cfg.list[Math.floor(this.rng() * cfg.list.length)];
  }

  /** Pegou maldição: perde pontos da semana aqui; as moedas a sala tira (ela cuida da carteira). */
  private cursed(c: Cast, curse: FishCurse, now: number): FishCatch {
    const p = this.save.players[c.key];
    const lostPoints = Math.min(p.week, curse.points);
    p.week -= lostPoints;
    p.total = Math.max(0, p.total - lostPoints);
    p.curses = (p.curses ?? 0) + 1;
    this.save.totalCurses = (this.save.totalCurses ?? 0) + 1;
    const fc: FishCatch = {
      id: c.id,
      key: c.key,
      name: p.name,
      color: p.color,
      fish: `maldicao:${curse.id}`,
      fishName: curse.name,
      fishColor: "#9b5de5",
      fishEmoji: curse.emoji,
      rarity: "lixo",
      kg: 0,
      points: 0,
      firstTime: false,
      at: now,
      curse: {
        id: curse.id,
        name: curse.name,
        emoji: curse.emoji,
        lostCoins: 0,
        lostPoints,
      },
    };
    this.recent.unshift(fc);
    this.recent = this.recent.slice(0, 4);
    this.persist();
    return fc;
  }

  /**
   * Sorteia o peixe. Peixes com chance fixa (criados pelo streamer) saem com a chance deles
   * (a sorte multiplica a dos raros e divide a do lixo); o resto sai pela raridade.
   */
  private pickFish(luck: number, catalog: FishSpecies[]): FishSpecies {
    const fixed = catalog.filter((f) => (f.chance ?? 0) > 0);
    const free = catalog.filter((f) => !((f.chance ?? 0) > 0));
    const adj = (f: FishSpecies) =>
      f.chance! *
      (f.rarity === "lixo"
        ? 1 / luck
        : f.rarity === "raro" || f.rarity === "epico" || f.rarity === "lendario"
          ? luck
          : 1);
    const w = fixed.map(adj);
    let sum = w.reduce((a, b) => a + b, 0);
    if (sum > 100) {
      for (let i = 0; i < w.length; i++) w[i] = (w[i] * 100) / sum;
      sum = 100;
    }
    const pickFixed = () => {
      let x = this.rng() * w.reduce((a, b) => a + b, 0);
      for (let i = 0; i < w.length; i++) {
        x -= w[i];
        if (x <= 0) return fixed[i];
      }
      return fixed[fixed.length - 1];
    };
    if (fixed.length && (!free.length || this.rng() * 100 < sum))
      return pickFixed();
    const rarity = this.rollRarity(luck, free);
    const pool = free.filter((f) => f.rarity === rarity);
    return pool[Math.floor(this.rng() * pool.length)];
  }

  private rollRarity(luck: number, catalog: FishSpecies[]): FishRarity {
    const has = new Set(catalog.map((f) => f.rarity));
    const w = FISH_RARITY_ORDER.map((r) => {
      if (!has.has(r)) return 0; // raridade sem peixe no catálogo não sai
      const base = FISH_RARITIES[r].weight;
      if (r === "lixo") return base / luck;
      if (r === "raro" || r === "epico" || r === "lendario") return base * luck;
      return base;
    });
    let x = this.rng() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < w.length; i++) {
      x -= w[i];
      if (w[i] > 0 && x <= 0) return FISH_RARITY_ORDER[i];
    }
    return FISH_RARITY_ORDER.find((r) => has.has(r)) ?? "comum";
  }

  /** Virou a semana: guarda o pódio e zera os pontos da semana. */
  private rollWeek(now: number) {
    const wk = fishingWeek(now);
    if (this.save.week === wk) return;
    this.save.lastWeekTop = this.rank("week", 3);
    for (const p of Object.values(this.save.players)) {
      p.week = 0;
      p.weekCatches = 0;
    }
    this.save.week = wk;
    this.persist();
  }

  private player(key: string, name: string, color: string | undefined) {
    let p = this.save.players[key];
    if (!p) {
      p = this.save.players[key] = {
        name: name.slice(0, 25),
        color:
          color && /^#[0-9a-f]{6}$/i.test(color)
            ? color
            : COLORS[Object.keys(this.save.players).length % COLORS.length],
        week: 0,
        weekCatches: 0,
        total: 0,
        catches: 0,
        species: {},
      };
      this.prune();
    } else {
      p.name = name.slice(0, 25);
      if (color && /^#[0-9a-f]{6}$/i.test(color)) p.color = color;
    }
    return p;
  }

  /** Limite de jogadores guardados por canal: sai quem tem menos pontos e nada na semana. */
  private prune() {
    const keys = Object.keys(this.save.players);
    if (keys.length <= MAX_PLAYERS) return;
    const out = keys
      .filter((k) => this.save.players[k].week === 0)
      .sort((a, b) => this.save.players[a].total - this.save.players[b].total)
      .slice(0, keys.length - MAX_PLAYERS);
    for (const k of out) delete this.save.players[k];
  }

  private persist() {
    this.dirty = true;
    this.onSave(this.save);
  }

  // ─── Saída ─────────────────────────────────────────────────

  rank(by: "week" | "total", n: number): FishingRankRow[] {
    return Object.values(this.save.players)
      .filter((p) => (by === "week" ? p.week : p.total) > 0)
      .sort((a, b) => (by === "week" ? b.week - a.week : b.total - a.total))
      .slice(0, n)
      .map((p) => ({
        name: p.name,
        color: p.color,
        points: by === "week" ? p.week : p.total,
        catches: by === "week" ? p.weekCatches : p.catches,
      }));
  }

  snapshot(now = Date.now(), paused = false): FishingSnapshot {
    this.dirty = false;
    return {
      enabled: this.config.enabled,
      mode: this.config.mode,
      paused,
      corner: this.config.corner,
      hint: this.config.hint,
      scene: this.config.scene,
      // ranking no mesmo canto do lago = junto do lago
      rankPos:
        this.config.rankPos === this.config.corner
          ? "lake"
          : this.config.rankPos,
      serverNow: now,
      casters: [...this.casts.values()].map<FishingCaster>((c) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        castAt: c.castAt,
        lucky: c.luck > 1.2,
      })),
      catches: this.recent.filter((r) => now - r.at < RECENT_MS),
      shoalUntil: now < this.shoalUntil ? this.shoalUntil : null,
      goldUntil: now < this.goldUntil ? this.goldUntil : null,
      week: this.rank("week", this.config.rankTop ?? 3),
    };
  }

  stats(): FishingStats {
    return {
      week: this.save.week,
      weekTop: this.rank("week", 10),
      allTime: this.rank("total", 10),
      lastWeekTop: this.save.lastWeekTop,
      players: Object.keys(this.save.players).length,
      totalCatches: this.save.totalCatches,
      species: { ...this.save.species },
      biggest: this.save.biggest
        ? {
            ...this.save.biggest,
            fishName:
              this.save.biggest.fishName ??
              fishInfo(this.save.biggest.fish, this.catalog).name,
          }
        : null,
      records: { ...(this.save.records ?? {}) },
      catalog: this.catalog,
    };
  }

  /** Coleção de uma pessoa (página pública), procurando pelo nome. */
  fisher(name: string): PublicFisher | null {
    const q = name.trim().replace(/^@/, "").toLowerCase();
    if (!q) return null;
    const p = Object.values(this.save.players).find(
      (x) => x.name.toLowerCase() === q,
    );
    return p ? this.describe(p) : null;
  }

  private describe(p: FishingPlayer): PublicFisher {
    const pos =
      p.week > 0
        ? this.rank("week", MAX_PLAYERS).findIndex((r) => r.name === p.name) + 1
        : 0;
    return {
      name: p.name,
      color: p.color,
      week: p.week,
      weekPos: pos || null,
      total: p.total,
      catches: p.catches,
      best: p.best
        ? {
            name: p.name,
            fish: p.best.fish,
            fishName: p.best.n ?? fishInfo(p.best.fish, this.catalog).name,
            kg: p.best.kg,
          }
        : null,
      species: { ...p.species },
      curses: p.curses ?? 0,
    };
  }

  /** Texto do !peixes. */
  summary(key: string, name: string) {
    const p = this.save.players[key];
    if (!p || !p.catches)
      return `🎣 ${name}, você ainda não pescou nada. Digite !pescar!`;
    const real = this.catalog.filter((f) => f.rarity !== "lixo");
    const got = real.filter((f) => p.species[f.id]).length;
    const pos =
      this.rank("week", MAX_PLAYERS).findIndex((r) => r.name === p.name) + 1;
    const best = p.best
      ? ` · maior: ${p.best.n ?? fishInfo(p.best.fish, this.catalog).name} de ${kgText(p.best.kg)}`
      : "";
    return `🎣 ${p.name}: ${p.week} pts na semana${pos ? ` (${pos}º)` : ""} · ${p.catches} pescas · coleção ${got}/${real.length}${best}`;
  }

  /** Texto do !ranking (com o link da página pública, se tiver). */
  rankingText(url = "") {
    const top = this.rank("week", 3);
    const link = url ? ` · ranking completo e peixes: ${url}` : "";
    if (!top.length)
      return `🎣 Ninguém pescou nesta semana ainda. Digite !pescar!${link}`;
    const medals = ["🥇", "🥈", "🥉"];
    return `🎣 Ranking da semana: ${top.map((r, i) => `${medals[i]} ${r.name} (${r.points})`).join(" · ")}${link}`;
  }
}

/** !pescaria ligar / desligar / cardume (mods). */
export type FishingChatCommand =
  { type: "on" } | { type: "off" } | { type: "shoal" };

export function parseFishingChatCommand(
  e: ChatEvent,
): FishingChatCommand | null {
  const cmd = parseCommand(e.text);
  if (!cmd || !(e.user.isMod || e.user.isBroadcaster)) return null;
  if (cmd.name === "cardume") return { type: "shoal" };
  if (cmd.name !== "pescaria") return null;
  const a = (cmd.args[0] ?? "").toLowerCase();
  if (["ligar", "iniciar", "abrir", "on"].includes(a)) return { type: "on" };
  if (["desligar", "parar", "fechar", "off"].includes(a))
    return { type: "off" };
  if (a === "cardume") return { type: "shoal" };
  return null;
}

const coinsText = (c: FishCatch, emoji: string) =>
  c.coins && emoji ? ` +${c.coins.toLocaleString("pt-BR")} ${emoji}` : "";

/** Mensagem da maldição (sempre vai para o chat). */
export function fishingCurseAnnouncement(c: FishCatch, coinEmoji = "") {
  const k = c.curse!;
  const lost: string[] = [];
  if (k.lostCoins)
    lost.push(
      `-${k.lostCoins.toLocaleString("pt-BR")} ${coinEmoji || "moedas"}`,
    );
  if (k.lostPoints) lost.push(`-${k.lostPoints.toLocaleString("pt-BR")} pts`);
  return `${k.emoji} MALDIÇÃO! ${c.name} fisgou ${k.name}${lost.length ? ` e perdeu ${lost.join(" e ")}` : ", mas escapou sem perder nada"}!`;
}

export function fishingCatchAnnouncement(c: FishCatch, coinEmoji = "") {
  if (c.curse) return fishingCurseAnnouncement(c, coinEmoji);
  const r = FISH_RARITIES[c.rarity];
  const icon =
    c.rarity === "lendario" ? "🌟🎣" : c.rarity === "epico" ? "💜🎣" : "🎣";
  return `${icon} ${c.name} pescou ${c.fishEmoji ? `${c.fishEmoji} ` : ""}${c.fishName} ${r.label.toUpperCase()} de ${kgText(c.kg)}! +${c.points} pts${coinsText(c, coinEmoji)}${c.firstTime && c.rarity !== "lixo" ? " (NOVO na coleção!)" : ""}`;
}

/**
 * Modo só no chat: um resumo das pescas que saíram juntas.
 * Uma pesca: frase completa. Várias: "🎣 Ana: 🔵 Tucunaré 3,2 kg +80 · Beto: 🗑️ Bota velha".
 */
export function fishingChatReport(list: FishCatch[], max = 5, coinEmoji = "") {
  if (list.length === 1) {
    const c = list[0];
    if (c.rarity === "lixo")
      return `🎣 ${c.name} puxou a linha e veio… ${c.fishEmoji ?? "🗑️"} ${c.fishName} (${kgText(c.kg)}). Tenta de novo!`;
    return `🎣 ${c.name} pescou ${c.fishEmoji ?? FISH_RARITY_EMOJI[c.rarity]} ${c.fishName} (${FISH_RARITIES[c.rarity].label}) de ${kgText(c.kg)} · +${c.points} pts${coinsText(c, coinEmoji)}${c.firstTime ? " · NOVO na coleção!" : ""}`;
  }
  const shown = list.slice(0, max).map((c) => {
    const icon = c.fishEmoji ?? FISH_RARITY_EMOJI[c.rarity];
    return `${c.name}: ${icon} ${c.fishName}${c.rarity === "lixo" ? "" : ` ${kgText(c.kg)} +${c.points}${coinsText(c, coinEmoji)}${c.firstTime ? " NOVO" : ""}`}`;
  });
  return `🎣 ${shown.join(" · ")}${list.length > max ? ` · e mais ${list.length - max}` : ""}`;
}
