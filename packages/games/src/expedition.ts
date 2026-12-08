import {
  BOSS_SKIN_IDS,
  BOSS_SKINS,
  EXPEDITION_CLASSES,
  EXPEDITION_MONSTERS,
  expeditionBiome,
  findExpeditionClass,
  parseCommand,
  type ChatEvent,
  type ExpeditionClassId,
  type ExpeditionConfig,
  type ExpeditionEnemy,
  type ExpeditionEvent,
  type ExpeditionHeroRow,
  type ExpeditionSnapshot,
  type Platform,
  type SupportEvent,
} from '@clipei/shared';

/** Herói salvo (nomes curtos: são milhares por canal). */
export interface ExpeditionHero {
  /** nome */
  n: string;
  p: Platform;
  lv: number;
  /** XP dentro do nível atual */
  xp: number;
  c: ExpeditionClassId | null;
  /** abates da guilda com o herói presente, na temporada */
  k: number;
  /** XP ganho na temporada (ranking) */
  sx: number;
  /** dia (AAAA-MM-DD, Brasília) e ms assistidos que já valeram XP nesse dia */
  d: string;
  dm: number;
  /** visto por último (chat ou lista de quem está no chat) */
  at: number;
  /** última mensagem no chat */
  ch: number;
  /** sub */
  s?: 1;
}

export interface ExpeditionSave {
  v: 1;
  season: string;
  floor: number;
  wave: number;
  best: number;
  kills: number;
  /** último instante com a expedição avançando (para o progresso offline) */
  lastAt: number;
  heroes: Record<string, ExpeditionHero>;
  hall: { season: string; best: number; kills: number; mvp: string | null }[];
}

export interface ExpeditionTick {
  /** frases para o bot (a sala decide se fala) */
  say: string[];
  /** moedas da loja para cada herói presente */
  coins: { key: string; name: string; amount: number }[];
  /** algo mudou para a tela */
  changed: boolean;
}

export interface ExpeditionChatResult {
  reply?: string;
  changed: boolean;
}

// ─── Números do jogo ───────────────────────────────────────

/** Presente no grupo: falou ou apareceu na lista do chat nesse intervalo. */
export const EXP_PRESENT_MS = 10 * 60_000;
/** Falou no chat há pouco: bate mais forte. */
export const EXP_ACTIVE_MS = 5 * 60_000;
const ACTIVE_MULT = 1.5;
const XP_PER_MIN = { slow: 8, normal: 12, fast: 20 } as const;
const CHAT_XP = 5;
const CHAT_XP_COOLDOWN = 30_000;
const SKILL_COOLDOWN = 90_000;
const SKILL_POWER = 25;
const BOSS_EVERY = 5;
const WAVES = 3;
const BOSS_HP_MULT = 9;
const BOSS_TIME_MS = 30_000;
const BOSS_RETRY_MS = 90_000;
const OFFLINE_MIN_MS = 10 * 60_000;
const OFFLINE_MAX_MS = 8 * 3_600_000;
const OFFLINE_EFFICIENCY = 0.1;
const MAX_HEROES_SAVED = 5000;
const MAX_EVENTS = 30;
const FURY_MULT = 2;

export const expXpToNext = (lv: number) => Math.floor(40 * Math.pow(lv, 1.45));
export const expHeroPower = (lv: number) => 2 * Math.pow(1.12, lv - 1);
export const expEnemyHp = (floor: number, boss: boolean) => Math.round(25 * Math.pow(1.16, floor - 1) * (boss ? BOSS_HP_MULT : 1));
export const expIsBossFloor = (floor: number) => floor % BOSS_EVERY === 0;
const killXp = (floor: number, boss: boolean) => (3 + floor * 0.6) * (boss ? 6 : 1);

const CLASS = Object.fromEntries(EXPEDITION_CLASSES.map((c) => [c.id, c])) as Record<ExpeditionClassId, (typeof EXPEDITION_CLASSES)[number]>;

/** Dia em Brasília (o limite diário de XP vira à meia-noite daqui). */
const dayOf = (now: number) => new Date(now - 3 * 3_600_000).toISOString().slice(0, 10);
/** Temporada = mês em Brasília. */
export const expSeasonOf = (now: number) => new Date(now - 3 * 3_600_000).toISOString().slice(0, 7);
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const expSeasonName = (season: string) => {
  const [y, m] = season.split('-').map(Number);
  return m ? `${MONTHS[m - 1]} de ${y}` : season;
};

const nf = (n: number) => Math.round(n).toLocaleString('pt-BR');
const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function emptySave(now: number): ExpeditionSave {
  return { v: 1, season: expSeasonOf(now), floor: 1, wave: 1, best: 1, kills: 0, lastAt: 0, heroes: {}, hall: [] };
}

/**
 * Expedição do Chat: o chat vira uma guilda que atravessa andares sozinha.
 * Quem assiste ganha XP com o tempo, quem conversa bate mais forte, apoios
 * viram Fúria e tudo fica salvo entre as lives (temporadas mensais).
 */
export class ExpeditionGame {
  config: ExpeditionConfig;
  dirty = true;
  paused = false;
  private data: ExpeditionSave | null = null;
  private enemy: ExpeditionEnemy | null = null;
  private enemyId = 0;
  private retryAt: number | null = null;
  private failedFloors = new Set<number>();
  private fury: { until: number; mult: number } | null = null;
  private events: ExpeditionEvent[] = [];
  private eventId = 0;
  private running = false;
  private lastTick = 0;
  private skillAt = new Map<string, number>();
  /** guarda as alterações para gravar de tempos em tempos */
  saveDirty = false;

  constructor(
    config: ExpeditionConfig,
    private load: () => ExpeditionSave | null = () => null,
  ) {
    this.config = config;
  }

  private get save(): ExpeditionSave {
    if (!this.data) {
      const loaded = this.load();
      this.data = loaded?.v === 1 ? loaded : emptySave(Date.now());
    }
    return this.data;
  }

  /** O objeto salvo (a sala grava de tempos em tempos). */
  snapshotSave(): ExpeditionSave {
    return this.save;
  }

  // ─── Heróis ──────────────────────────────────────────────

  private hero(key: string, name: string, platform: Platform, now: number): ExpeditionHero {
    const all = this.save.heroes;
    let h = all[key];
    if (!h) {
      h = all[key] = { n: name, p: platform, lv: 1, xp: 0, c: null, k: 0, sx: 0, d: dayOf(now), dm: 0, at: now, ch: 0 };
      this.prune();
    }
    if (name && h.n !== name) h.n = name;
    return h;
  }

  private prune() {
    const all = this.save.heroes;
    const keys = Object.keys(all);
    if (keys.length <= MAX_HEROES_SAVED) return;
    keys.sort((a, b) => all[a].at - all[b].at);
    for (const k of keys.slice(0, keys.length - MAX_HEROES_SAVED)) delete all[k];
  }

  /** Está no chat (lista da Twitch ou outra fonte de presença). */
  present(key: string, name: string, platform: Platform, now: number, sub = false) {
    const h = this.hero(key, name, platform, now);
    h.at = now;
    if (sub) h.s = 1;
    this.saveDirty = true;
  }

  private presentHeroes(now: number) {
    const out: [string, ExpeditionHero][] = [];
    for (const [k, h] of Object.entries(this.save.heroes)) if (now - h.at <= EXP_PRESENT_MS) out.push([k, h]);
    return out;
  }

  private capped(h: ExpeditionHero, now: number) {
    const d = dayOf(now);
    if (h.d !== d) {
      h.d = d;
      h.dm = 0;
    }
    return h.dm >= this.config.dailyHours * 3_600_000;
  }

  private heroDps(h: ExpeditionHero, now: number, boss: boolean) {
    let m = 1;
    if (h.c === 'arqueiro') m = 1.2;
    else if (h.c === 'mago') m = 1.5; // média do crítico (25% × 3)
    else if (h.c === 'guerreiro' && boss) m = 1.4;
    if (now - h.ch <= EXP_ACTIVE_MS) m *= ACTIVE_MULT;
    return expHeroPower(h.lv) * m;
  }

  private partyDps(party: [string, ExpeditionHero][], now: number, boss: boolean) {
    let dps = 0;
    for (const [, h] of party) dps += this.heroDps(h, now, boss);
    const f = this.fury && this.fury.until > now ? this.fury.mult : 1;
    return dps * f;
  }

  /** Dá XP e devolve quem subiu de nível. */
  private gainXp(key: string, h: ExpeditionHero, amount: number, out: { key: string; name: string; lv: number }[]) {
    if (amount <= 0) return;
    h.xp += amount;
    h.sx += amount;
    let up = false;
    while (h.xp >= expXpToNext(h.lv)) {
      h.xp -= expXpToNext(h.lv);
      h.lv += 1;
      up = true;
    }
    if (up) out.push({ key, name: h.n, lv: h.lv });
  }

  private xpBonus(party: [string, ExpeditionHero][]) {
    const clerics = party.filter(([, h]) => h.c === 'clerigo').length;
    return 1 + Math.min(6, clerics) * 0.05;
  }

  // ─── Eventos ─────────────────────────────────────────────

  private push(e: Omit<ExpeditionEvent, 'id'>) {
    this.events.push({ id: ++this.eventId, ...e });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
    this.dirty = true;
  }

  // ─── Monstros ────────────────────────────────────────────

  private wavesOf(floor: number) {
    return expIsBossFloor(floor) ? 1 : WAVES;
  }

  private spawn(now: number) {
    const s = this.save;
    const boss = expIsBossFloor(s.floor);
    const biome = expeditionBiome(s.floor);
    const hp = expEnemyHp(s.floor, boss);
    if (boss) {
      const skin = BOSS_SKIN_IDS[Math.floor(s.floor / BOSS_EVERY) % BOSS_SKIN_IDS.length];
      this.enemy = { id: ++this.enemyId, name: BOSS_SKINS[skin].name, monster: null, skin, hp, maxHp: hp, endsAt: now + BOSS_TIME_MS };
      this.push({ kind: 'boss', name: BOSS_SKINS[skin].name, value: s.floor });
    } else {
      const m = EXPEDITION_MONSTERS[(s.floor * 7 + s.wave * 3) % EXPEDITION_MONSTERS.length];
      this.enemy = { id: ++this.enemyId, name: `${m.name} ${biome.suffix}`, monster: m.id, skin: null, hp, maxHp: hp, endsAt: null };
    }
    this.dirty = true;
  }

  // ─── Rodada (a cada ~100 ms) ─────────────────────────────

  tick(now: number, running: boolean): ExpeditionTick {
    const out: ExpeditionTick = { say: [], coins: [], changed: false };
    const s = this.save;
    const cfg = this.config;
    if (cfg.seasons && expSeasonOf(now) !== s.season) this.newSeason(now, out);

    const go = running && cfg.enabled && !this.paused;
    if (!go) {
      if (this.running) {
        this.running = false;
        this.dirty = true;
      }
      out.changed = this.dirty;
      return out;
    }
    if (!this.running) {
      this.running = true;
      this.lastTick = now;
      if (cfg.offline && s.lastAt > 0 && now - s.lastAt >= OFFLINE_MIN_MS) this.offline(now, out);
      this.dirty = true;
    }
    const dtMs = Math.min(2000, Math.max(0, now - this.lastTick));
    this.lastTick = now;
    s.lastAt = now;
    if (this.fury && this.fury.until <= now) {
      this.fury = null;
      this.dirty = true;
    }

    const party = this.presentHeroes(now);
    const ups: { key: string; name: string; lv: number }[] = [];
    // XP por assistir (até o limite do dia)
    const xpMin = XP_PER_MIN[cfg.pace] * this.xpBonus(party);
    for (const [k, h] of party) {
      if (this.capped(h, now)) continue;
      h.dm += dtMs;
      this.gainXp(k, h, (xpMin * dtMs) / 60_000, ups);
    }
    if (party.length) this.saveDirty = true;

    if (!this.enemy) this.spawn(now);
    const enemy = this.enemy!;
    const boss = enemy.skin !== null;
    if (party.length && enemy.hp > 0) {
      enemy.hp = Math.max(0, enemy.hp - (this.partyDps(party, now, boss) * dtMs) / 1000);
      this.dirty = true;
    }
    if (enemy.hp <= 0) this.kill(now, party, out, ups);
    else if (boss && enemy.endsAt !== null && now >= enemy.endsAt) this.bossFail(now, out);

    this.levelUps(ups, out);
    out.changed = this.dirty;
    return out;
  }

  private kill(now: number, party: [string, ExpeditionHero][], out: ExpeditionTick, ups: { key: string; name: string; lv: number }[]) {
    const s = this.save;
    const enemy = this.enemy!;
    const boss = enemy.skin !== null;
    s.kills += 1;
    const xp = killXp(s.floor, boss) * this.xpBonus(party);
    const coins = this.config.coinsPerKill * (boss ? 10 : 1);
    for (const [k, h] of party) {
      h.k += 1;
      if (!this.capped(h, now)) this.gainXp(k, h, xp, ups);
      if (coins > 0) out.coins.push({ key: k, name: h.n, amount: Math.round(coins * (h.c === 'ladino' ? 1.6 : 1)) });
    }
    this.push({ kind: boss ? 'boss-win' : 'kill', name: enemy.name, value: s.floor });
    if (boss) {
      this.failedFloors.delete(s.floor);
      if (this.config.announce !== 'off') out.say.push(`🏆 ${enemy.name}, o chefe do andar ${s.floor}, foi derrotado! A guilda segue para o andar ${s.floor + 1}.`);
    }
    this.enemy = null;
    // próximo monstro / andar
    if (s.wave < this.wavesOf(s.floor)) s.wave += 1;
    else {
      const next = s.floor + 1;
      if (expIsBossFloor(next) && this.retryAt !== null && now < this.retryAt) {
        s.wave = 1; // treinando antes de enfrentar o chefe de novo
      } else {
        this.retryAt = null;
        s.floor = next;
        s.wave = 1;
        if (next > s.best) {
          s.best = next;
          if (next % 10 === 0 && next > 1) {
            this.push({ kind: 'record', value: next });
            if (this.config.announce === 'all') out.say.push(`🗺️ Novo recorde da temporada: andar ${next}! (${expeditionBiome(next).name})`);
          }
        }
      }
    }
    this.saveDirty = true;
    this.dirty = true;
  }

  private bossFail(now: number, out: ExpeditionTick) {
    const s = this.save;
    const floor = s.floor;
    const name = this.enemy!.name;
    this.enemy = null;
    s.floor = Math.max(1, floor - 1);
    s.wave = 1;
    this.retryAt = now + BOSS_RETRY_MS;
    this.push({ kind: 'boss-fail', name, value: floor });
    if (this.config.announce !== 'off' && !this.failedFloors.has(floor))
      out.say.push(`💀 ${name} venceu desta vez! A guilda volta um andar para treinar e enfrenta o chefe de novo em ${mmss(BOSS_RETRY_MS)}. Conversem no chat e usem !skill para bater mais forte.`);
    this.failedFloors.add(floor);
    this.saveDirty = true;
  }

  private levelUps(ups: { key: string; name: string; lv: number }[], out: ExpeditionTick) {
    if (!ups.length) return;
    for (const u of ups) this.push({ kind: 'levelup', key: u.key, name: u.name, value: u.lv });
    if (this.config.announce !== 'all') return;
    const big = ups.filter((u) => u.lv % 5 === 0);
    if (big.length === 1) out.say.push(`⬆️ ${big[0].name} chegou ao nível ${big[0].lv} na expedição!`);
    else if (big.length > 1) out.say.push(`⬆️ ${big.slice(0, 4).map((u) => `${u.name} (nível ${u.lv})`).join(', ')}${big.length > 4 ? ` e mais ${big.length - 4}` : ''} subiram de nível!`);
  }

  /** Enquanto a live estava fora, a guilda avança devagar com quem estava no grupo. */
  private offline(now: number, out: ExpeditionTick) {
    const s = this.save;
    const away = Math.min(OFFLINE_MAX_MS, now - s.lastAt);
    const party = Object.entries(s.heroes).filter(([, h]) => s.lastAt - h.at <= 30 * 60_000);
    if (!party.length) return;
    let dps = 0;
    for (const [, h] of party) dps += expHeroPower(h.lv) * (h.c === 'arqueiro' ? 1.2 : h.c === 'mago' ? 1.5 : 1);
    dps *= OFFLINE_EFFICIENCY;
    let t = away / 1000;
    let floors = 0;
    let kills = 0;
    let floor = s.floor;
    let wave = s.wave;
    for (let guard = 0; guard < 100_000 && t > 0; guard++) {
      const boss = expIsBossFloor(floor);
      const need = expEnemyHp(floor, boss) / dps;
      if (boss && need > BOSS_TIME_MS / 1000) break; // parou no chefe
      if (need > t) break;
      t -= need;
      kills += 1;
      if (wave < this.wavesOf(floor)) wave += 1;
      else {
        floor += 1;
        floors += 1;
        wave = 1;
      }
    }
    if (!kills) return;
    s.floor = floor;
    s.wave = wave;
    s.kills += kills;
    if (floor > s.best) s.best = floor;
    this.enemy = null;
    const hours = away / 3_600_000;
    const when = hours >= 1 ? `${Math.floor(hours)} h` : `${Math.round(away / 60_000)} min`;
    const text = floors > 0 ? `avançou ${floors} ${floors === 1 ? 'andar' : 'andares'} e derrotou ${nf(kills)} monstros` : `derrotou ${nf(kills)} monstros`;
    this.push({ kind: 'offline', value: floors, text: `Enquanto vocês estavam fora (${when}), a guilda ${text}.` });
    if (this.config.announce !== 'off') out.say.push(`📜 Enquanto vocês estavam fora (${when}), a guilda ${text}. Andar ${floor} agora: bora!`);
    this.saveDirty = true;
  }

  private newSeason(now: number, out: ExpeditionTick) {
    const s = this.save;
    const heroes = Object.values(s.heroes);
    const mvp = heroes.reduce<ExpeditionHero | null>((best, h) => (h.sx > (best?.sx ?? 0) ? h : best), null);
    if (s.kills > 0) {
      s.hall.unshift({ season: s.season, best: s.best, kills: s.kills, mvp: mvp?.n ?? null });
      s.hall = s.hall.slice(0, 12);
      if (this.config.announce !== 'off')
        out.say.push(`🏁 Fim da temporada de ${expSeasonName(s.season)}: recorde no andar ${s.best}${mvp ? `, MVP ${mvp.n}` : ''}! Nova temporada começando no andar 1 (os níveis continuam).`);
      this.push({ kind: 'season', text: expSeasonName(expSeasonOf(now)), value: s.best });
    }
    s.season = expSeasonOf(now);
    s.floor = 1;
    s.wave = 1;
    s.best = 1;
    s.kills = 0;
    for (const h of heroes) {
      h.sx = 0;
      h.k = 0;
    }
    this.enemy = null;
    this.retryAt = null;
    this.failedFloors.clear();
    this.saveDirty = true;
    this.dirty = true;
  }

  // ─── Chat ────────────────────────────────────────────────

  handle(e: ChatEvent, now: number): ExpeditionChatResult {
    const cfg = this.config;
    if (!cfg.enabled) return { changed: false };
    const u = e.user;
    const key = `${e.platform}:${u.id}`;
    const h = this.hero(key, u.displayName || u.login, e.platform, now);
    const wasAway = now - h.at > EXP_PRESENT_MS;
    h.at = now;
    if (u.isSub) h.s = 1;
    this.saveDirty = true;
    let changed = wasAway || now - h.ch > EXP_ACTIVE_MS;
    // XP por conversar (com intervalo, para não valer spam)
    if (now - h.ch >= CHAT_XP_COOLDOWN && this.running) {
      const ups: { key: string; name: string; lv: number }[] = [];
      this.gainXp(key, h, CHAT_XP, ups);
      for (const up of ups) this.push({ kind: 'levelup', key: up.key, name: up.name, value: up.lv });
    }
    h.ch = now;

    const cmd = parseCommand(e.text);
    if (!cmd) return { changed };
    const name = cmd.name;
    const arg = cmd.args.join(' ');

    if (name === 'classe' || name === 'class') {
      if (!arg) return { changed, reply: classList(h.n) };
      const c = findExpeditionClass(arg);
      if (!c) return { changed, reply: classList(h.n) };
      h.c = c;
      this.dirty = true;
      const info = CLASS[c];
      return { changed: true, reply: `${info.emoji} ${h.n} agora é ${info.name} na expedição! ${info.perk}.` };
    }
    if (['skill', 'habilidade', 'golpe', 'especial'].includes(name)) {
      if (!this.running || !this.enemy || this.enemy.hp <= 0) return { changed };
      const last = this.skillAt.get(key) ?? -Infinity;
      if (now - last < SKILL_COOLDOWN) return { changed };
      this.skillAt.set(key, now);
      const boss = this.enemy.skin !== null;
      const dmg = Math.round(this.heroDps(h, now, boss) * SKILL_POWER * (this.fury && this.fury.until > now ? this.fury.mult : 1));
      this.enemy.hp = Math.max(0, this.enemy.hp - dmg);
      this.push({ kind: 'skill', key, name: h.n, value: dmg });
      return { changed: true };
    }
    if (['heroi', 'nivel', 'lvl', 'xp', 'level'].includes(name)) {
      const info = h.c ? CLASS[h.c] : null;
      return {
        changed,
        reply: `${info?.emoji ?? '🧭'} ${h.n} · nível ${h.lv}${info ? ` ${info.name}` : ''} · ${nf(h.xp)}/${nf(expXpToNext(h.lv))} XP · ${nf(h.k)} monstros nesta temporada${info ? '' : ' · escolha sua classe com !classe'}`,
      };
    }
    if (['expedicao', 'exp', 'guilda'].includes(name)) {
      const mod = u.isMod || u.isBroadcaster;
      const a = arg.toLowerCase();
      if (mod && ['pausar', 'parar', 'pause'].includes(a)) {
        this.setPaused(true);
        return { changed: true, reply: '⏸️ Expedição pausada. Use !expedicao continuar para seguir.' };
      }
      if (mod && ['continuar', 'retomar', 'seguir', 'play'].includes(a)) {
        this.setPaused(false);
        return { changed: true, reply: '▶️ A expedição seguiu viagem!' };
      }
      const s = this.save;
      const party = this.presentHeroes(now).length;
      return {
        changed,
        reply: `🗺️ Expedição: andar ${s.floor} (${expeditionBiome(s.floor).name}) · recorde ${s.best} · ${party} ${party === 1 ? 'herói' : 'heróis'} no grupo. Assistindo você sobe de nível, conversando bate mais forte. Comandos: !classe, !skill, !heroi.`,
      };
    }
    return { changed };
  }

  /** Bits, subs e presentes viram Fúria (dano x2) por alguns segundos. */
  support(e: SupportEvent, now: number): number {
    const cfg = this.config;
    if (!cfg.enabled) return 0;
    const unit = e.kind === 'bits' ? (e.amount / 100) * cfg.furyPer100Bits : e.kind === 'sub' ? cfg.furyPerSub : e.kind === 'gift' ? cfg.furyPerSub * Math.max(1, e.amount) : e.kind === 'raid' ? cfg.furyPerSub : 0;
    const sec = Math.round(Math.min(3600, unit));
    if (sec <= 0) return 0;
    const from = this.fury && this.fury.until > now ? this.fury.until : now;
    this.fury = { until: Math.min(now + 3_600_000, from + sec * 1000), mult: FURY_MULT };
    this.push({ kind: 'fury', name: e.user?.name, value: sec });
    if (e.user) this.present(`${e.platform}:${e.user.id}`, e.user.name, e.platform, now);
    return sec;
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    this.dirty = true;
  }

  // ─── Painel ──────────────────────────────────────────────

  /** Começa uma temporada nova agora (níveis ficam). */
  resetSeason(now: number) {
    const out: ExpeditionTick = { say: [], coins: [], changed: false };
    const s = this.save;
    s.season = '';
    this.newSeason(now, out);
    return out.say;
  }

  /** Apaga tudo: heróis, níveis e histórico. */
  resetAll(now: number) {
    this.data = emptySave(now);
    this.enemy = null;
    this.retryAt = null;
    this.fury = null;
    this.failedFloors.clear();
    this.skillAt.clear();
    this.events = [];
    this.saveDirty = true;
    this.dirty = true;
  }

  heroRows(limit = 100): ExpeditionHeroRow[] {
    return Object.entries(this.save.heroes)
      .sort(([, a], [, b]) => b.lv - a.lv || b.xp - a.xp)
      .slice(0, limit)
      .map(([key, h]) => ({ key, name: h.n, platform: h.p, lv: h.lv, xp: Math.floor(h.xp), next: expXpToNext(h.lv), cls: h.c, kills: h.k, seasonXp: Math.floor(h.sx), lastAt: h.at }));
  }

  heroCount() {
    return Object.keys(this.save.heroes).length;
  }

  hall() {
    return this.save.hall;
  }

  /** Para a faixa e o painel. `look` traz o visual dos Avatares do Chat. */
  snapshot(now: number, look: (key: string) => { look: ExpeditionSnapshot['heroes'][number]['look']; variant: number; eq?: ExpeditionSnapshot['heroes'][number]['eq'] } = () => ({ look: null, variant: 0 })): ExpeditionSnapshot {
    const s = this.save;
    const party = this.presentHeroes(now);
    const visible = [...party]
      .sort(([ka, a], [kb, b]) => Number(now - b.ch <= EXP_ACTIVE_MS) - Number(now - a.ch <= EXP_ACTIVE_MS) || b.lv - a.lv || (ka < kb ? -1 : 1))
      .slice(0, this.config.maxHeroes);
    const boss = this.enemy?.skin != null;
    const top = Object.values(s.heroes)
      .filter((h) => h.sx > 0)
      .sort((a, b) => b.sx - a.sx)
      .slice(0, 5)
      .map((h) => ({ name: h.n, lv: h.lv, cls: h.c, kills: h.k }));
    return {
      enabled: this.config.enabled,
      running: this.running,
      paused: this.paused,
      floor: s.floor,
      wave: s.wave,
      waves: this.wavesOf(s.floor),
      biome: expeditionBiome(s.floor).id,
      best: s.best,
      season: s.season,
      kills: s.kills,
      enemy: this.enemy ? { ...this.enemy, hp: Math.ceil(this.enemy.hp) } : null,
      retryAt: this.retryAt,
      heroes: visible.map(([key, h]) => ({ key, name: h.n, platform: h.p, lv: h.lv, cls: h.c, active: now - h.ch <= EXP_ACTIVE_MS, sub: h.s === 1, ...look(key) })),
      party: party.length,
      dps: Math.round(this.partyDps(party, now, boss)),
      fury: this.fury && this.fury.until > now ? this.fury : null,
      events: this.events,
      top,
      serverNow: now,
    };
  }
}

export function classList(name: string) {
  return `${name}, escolha sua classe com !classe <nome>: ${EXPEDITION_CLASSES.map((c) => `${c.emoji} ${c.name} (${c.perk})`).join(' · ')}`;
}
