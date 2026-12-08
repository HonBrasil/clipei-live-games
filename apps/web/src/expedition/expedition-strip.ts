import '@fontsource/silkscreen/400.css';
import {
  DEFAULT_SETTINGS,
  EXPEDITION_BIOMES,
  SHOP_ITEMS,
  type AvatarClassId,
  type BossSkinId,
  type ExpeditionClassId,
  type ExpeditionMonsterId,
  type ExpeditionConfig,
  type ExpeditionEvent,
  type ExpeditionHeroView,
  type ExpeditionSnapshot,
} from '@clipei/shared';
import { avatarSeed, makeLook, renderSprite, SPRITE_H, SPRITE_W, type AvatarSprite, type FrameId } from '../avatars/sprite.ts';
import { bossSprite } from '../arena/sprites.ts';
import type { Sfx } from '../arena/sfx.ts';
import { BIOME_LOOK, FLYING, biomeDecor, monsterSprite } from './monsters.ts';

const PIXEL = '"Silkscreen", "Press Start 2P", monospace';
const UI = 'Inter, system-ui, sans-serif';
const W = 1920;

/** Visual padrão de cada classe quando a pessoa não escolheu um avatar. */
const CLASS_LOOK: Record<ExpeditionClassId, AvatarClassId> = { guerreiro: 'cavaleiro', mago: 'mago', arqueiro: 'aventureiro', clerigo: 'fantasma', ladino: 'ninja' };
const CLASS_COLOR: Record<ExpeditionClassId, string> = { guerreiro: '#9aa5b8', mago: '#c77dff', arqueiro: '#7dff6a', clerigo: '#ffe28a', ladino: '#ff6b81' };

const nf = new Intl.NumberFormat('pt-BR');
const compact = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} bi` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} mi` : n >= 10_000 ? `${(n / 1e3).toFixed(1)} mil` : nf.format(Math.round(n))).replace('.', ',');
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

interface HeroEnt {
  info: ExpeditionHeroView;
  sprite: AvatarSprite;
  spriteKey: string;
  x: number;
  alpha: number;
  leaving: boolean;
  atkT: number;
  hop: number;
  vy: number;
  frameT: number;
  glow: number;
  /** investida do guerreiro até o monstro */
  dash: { t: number; dur: number; hit: boolean; dmg: number } | null;
  /** deslocamento extra de desenho (investida) */
  ox: number;
  oy: number;
  /** empurrão (levou golpe) */
  kb: number;
  /** pisca vermelho quando apanha */
  hurt: number;
  /** pose de conjurar / disparar */
  cast: number;
  /** última onda de choque do chefe que já atingiu este herói */
  wave: number;
}

type ProjKind = 'arrow' | 'orb' | 'dagger' | 'wave' | 'holy' | 'comet' | 'enemy';

interface Proj {
  kind: ProjKind;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  /** altura do arco (negativo = sobe) */
  arc: number;
  dmg: number;
  crit: boolean;
  color: string;
  /** projétil do monstro: herói que vai levar */
  target?: string;
}

interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  t: number;
  dur: number;
  color: string;
  /** elipse no chão (onda de choque) */
  flat: boolean;
  width: number;
}

interface Slash {
  x: number;
  y: number;
  r: number;
  t: number;
  dur: number;
  color: string;
  big: boolean;
}

interface EnemyEnt {
  id: number;
  name: string;
  monster: ExpeditionMonsterId | null;
  skin: BossSkinId | null;
  maxHp: number;
  hpShown: number;
  hpTarget: number;
  endsAt: number | null;
  x: number;
  enterT: number;
  flash: number;
  shake: number;
  t: number;
  /** contra-ataque: espera, preparação e bote */
  atkT: number;
  wind: number;
  lungeT: number;
  /** recuo ao levar golpe */
  kx: number;
  /** alterna golpe no chão e bola de energia (chefe) */
  combo: number;
}

interface Float {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  max: number;
}

interface Part {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
  grav: number;
}

interface Banner {
  text: string;
  sub?: string;
  color: string;
  dur: number;
  t: number;
}

/**
 * Expedição do Chat no OBS: faixa fina (embaixo ou em cima) com a guilda do chat
 * enfrentando monstros sozinha. Cenário muda a cada 10 andares; chefe a cada 5.
 */
export class ExpeditionStrip {
  private cfg: ExpeditionConfig = DEFAULT_SETTINGS.expedition;
  private state: ExpeditionSnapshot | null = null;
  private ctx: CanvasRenderingContext2D;
  private heroes = new Map<string, HeroEnt>();
  private enemy: EnemyEnt | null = null;
  private dying: { e: EnemyEnt; t: number }[] = [];
  private floats: Float[] = [];
  private parts: Part[] = [];
  private banners: Banner[] = [];
  private lastEventId = -1;
  private scroll = 0;
  private walkUntil = 0;
  private offset = 0;
  private running = false;
  private last = performance.now();
  private busy = false;
  private fade = 1;
  private hudCycle = 0;
  private lastLevelFloat = 0;
  private projs: Proj[] = [];
  private rings: Ring[] = [];
  private slashes: Slash[] = [];
  private shake = 0;
  private waveId = 0;
  private waveX: number | null = null;
  private lastHitSfx = 0;
  private tintCache = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();

  // medidas (mudam com o tamanho)
  private px = 3;
  private k = 1;
  private bandH = 120;
  private margin = 110;
  private topPad = 0;
  private bandY = 110;
  private groundY = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private sfx: Sfx,
    private isBusy: () => boolean,
  ) {
    this.ctx = canvas.getContext('2d')!;
    window.setInterval(() => (this.busy = this.isBusy()), 500);
    void document.fonts?.load(`16px ${PIXEL}`).catch(() => undefined);
    this.layout();
  }

  /** Altura da faixa (para subir os Avatares do Chat quando os dois ficam embaixo). */
  get bandHeight() {
    return this.cfg.enabled ? this.bandH + this.topPad : 0;
  }

  setConfig(cfg: ExpeditionConfig) {
    const resized = cfg.size !== this.cfg.size || cfg.position !== this.cfg.position;
    this.cfg = cfg;
    this.canvas.hidden = !cfg.enabled;
    if (resized) {
      this.layout();
      for (const h of this.heroes.values()) h.spriteKey = '';
    }
    this.canvas.style.top = cfg.position === 'top' ? `${cfg.offset}px` : '';
    this.canvas.style.bottom = cfg.position === 'top' ? '' : `${cfg.offset}px`;
    if (!cfg.enabled) {
      this.stop();
      this.heroes.clear();
      this.enemy = null;
      this.state = null;
      this.lastEventId = -1;
      return;
    }
    this.start();
  }

  private layout() {
    this.px = this.cfg.size === 'sm' ? 2 : this.cfg.size === 'lg' ? 4 : 3;
    this.k = this.px / 3;
    const nameRow = Math.round(18 * this.k) + 6;
    const ground = this.px * 6;
    this.bandH = nameRow + SPRITE_H * this.px + ground + 6;
    this.margin = Math.round(120 * this.k) + 30;
    // em cima da tela: espaço para as fileiras extras de nomes dentro do fundo da faixa
    this.topPad = this.cfg.position === 'top' ? Math.round(32 * this.k) : 0;
    this.canvas.width = W;
    this.canvas.height = this.topPad + this.bandH + this.margin;
    this.canvas.style.height = `${this.canvas.height}px`;
    this.bandY = this.cfg.position === 'top' ? this.topPad : this.margin;
    this.groundY = this.bandY + this.bandH - ground;
    this.ctx.imageSmoothingEnabled = false;
  }

  /** Para onde os textos sobem (para fora da faixa). */
  private get up() {
    return this.cfg.position === 'top' ? 1 : -1;
  }

  setState(s: ExpeditionSnapshot) {
    if (!this.cfg.enabled) return;
    const first = !this.state;
    this.offset = s.serverNow - Date.now();
    this.state = s;
    this.syncHeroes(s, first);
    this.syncEnemy(s, first);
    const maxId = s.events.reduce((m, e) => Math.max(m, e.id), 0);
    if (first || maxId < this.lastEventId) this.lastEventId = maxId; // primeira foto (ou servidor reiniciou): não repete eventos antigos
    else for (const e of s.events) if (e.id > this.lastEventId) this.onEvent(e);
    this.lastEventId = Math.max(this.lastEventId, maxId);
  }

  // ─── heróis ─────────────────────────────────────────────

  private spriteKey(h: ExpeditionHeroView) {
    return `${h.key}|${h.variant}|${h.look ?? ''}|${h.cls ?? ''}|${h.sub ? 1 : 0}|${h.eq?.hat ?? ''}|${h.eq?.hand ?? ''}|${h.eq?.cape ?? ''}`;
  }

  private makeSprite(h: ExpeditionHeroView) {
    const cls = h.look ?? (h.cls ? CLASS_LOOK[h.cls] : null);
    return renderSprite(makeLook(avatarSeed(h.key, h.variant), { cls, crown: h.sub, eq: h.eq }));
  }

  private slots() {
    const left = 14 + 270 * this.k + 30;
    const right = this.enemyX() - 90 * this.k;
    return { left, right };
  }

  private syncHeroes(s: ExpeditionSnapshot, first: boolean) {
    const keep = new Set(s.heroes.map((h) => h.key));
    for (const [k, e] of this.heroes) if (!keep.has(k)) e.leaving = true;
    const { right } = this.slots();
    for (const info of s.heroes) {
      let e = this.heroes.get(info.key);
      const key = this.spriteKey(info);
      if (!e) {
        e = {
          info,
          sprite: this.makeSprite(info),
          spriteKey: key,
          x: first ? right : -40,
          alpha: first ? 1 : 0,
          leaving: false,
          atkT: rand(0.2, 1.6),
          hop: 0,
          vy: 0,
          frameT: Math.random(),
          glow: 0,
          dash: null,
          ox: 0,
          oy: 0,
          kb: 0,
          hurt: 0,
          cast: 0,
          wave: 0,
        };
        this.heroes.set(info.key, e);
      } else {
        if (e.info.lv < info.lv) e.glow = 1;
        e.info = info;
        e.leaving = false;
        if (e.spriteKey !== key) {
          e.sprite = this.makeSprite(info);
          e.spriteKey = key;
          e.vy = -420;
        }
      }
    }
  }

  private heroTarget(i: number, n: number) {
    const { left, right } = this.slots();
    const spacing = clamp((right - left) / Math.max(1, n), SPRITE_W * this.px * 0.55, SPRITE_W * this.px * 1.9);
    return right - i * spacing;
  }

  // ─── inimigo ────────────────────────────────────────────

  private enemyX() {
    return W - 230 * this.k;
  }

  private syncEnemy(s: ExpeditionSnapshot, first: boolean) {
    const en = s.enemy;
    if (!en) {
      if (this.enemy && s.running) this.killEnemy();
      else this.enemy = null;
      return;
    }
    if (this.enemy && this.enemy.id === en.id) {
      this.enemy.hpTarget = en.hp;
      this.enemy.endsAt = en.endsAt;
      return;
    }
    if (this.enemy) this.killEnemy();
    this.enemy = {
      id: en.id,
      name: en.name,
      monster: en.monster,
      skin: en.skin,
      maxHp: en.maxHp,
      hpShown: en.hp,
      hpTarget: en.hp,
      endsAt: en.endsAt,
      x: first ? this.enemyX() : W + 120,
      enterT: first ? 1 : 0,
      flash: 0,
      shake: 0,
      t: 0,
      atkT: rand(1.8, 3),
      wind: 0,
      lungeT: 0,
      kx: 0,
      combo: 0,
    };
    if (!first) this.walkUntil = performance.now() + 900;
  }

  private killEnemy() {
    const e = this.enemy;
    if (!e) return;
    this.enemy = null;
    this.dying.push({ e, t: 0 });
    const { cx, cy } = this.enemyCenter(e);
    const pal = e.skin ? ['#ffc83d', '#ff1f2d', '#ffffff', '#ff7a1a'] : ['#ffffff', '#ffd23f', '#c4ffcb', '#9e8cff'];
    for (let i = 0; i < (e.skin ? 60 : 22); i++)
      this.parts.push({ x: cx + rand(-20, 20) * this.k, y: cy + rand(-20, 20) * this.k, vx: rand(-260, 260) * this.k, vy: rand(-380, -60) * this.k, life: 0, max: rand(0.5, 1.1), color: pal[i % pal.length], size: this.px * (Math.random() < 0.3 ? 2 : 1), grav: 900 * this.k });
    // moedinhas voando para a guilda
    for (let i = 0; i < 5; i++) this.parts.push({ x: cx, y: cy, vx: rand(-420, -160) * this.k, vy: rand(-320, -120) * this.k, life: 0, max: 0.9, color: '#ffc83d', size: this.px * 2, grav: 700 * this.k });
  }

  private enemyScale(e: EnemyEnt) {
    if (e.skin) {
      const sp = bossSprite(e.skin, 1);
      return ((SPRITE_H * this.px) * 1.55) / sp.height;
    }
    return this.px * 1.7;
  }

  private enemyCenter(e: EnemyEnt) {
    const sp = e.skin ? bossSprite(e.skin, 1) : monsterSprite(e.monster ?? 'gosma', this.state?.biome ?? 'floresta');
    const sc = this.enemyScale(e);
    return { cx: e.x, cy: this.groundY - (sp.height * sc) / 2 - (e.monster && FLYING.has(e.monster) ? 14 * this.k : 0), w: sp.width * sc, h: sp.height * sc };
  }

  // ─── eventos ────────────────────────────────────────────

  private banner(text: string, color: string, dur = 2.6, sub?: string) {
    if (this.banners.length > 4) this.banners.shift();
    this.banners.push({ text, color, dur, t: 0, sub });
  }

  private onEvent(e: ExpeditionEvent) {
    const hero = e.key ? this.heroes.get(e.key) : undefined;
    switch (e.kind) {
      case 'levelup': {
        if (!hero) return;
        hero.glow = 1;
        hero.vy = -360;
        const now = performance.now();
        if (now - this.lastLevelFloat < 120) return;
        this.lastLevelFloat = now;
        this.floats.push({ x: hero.x, y: this.groundY - SPRITE_H * this.px - 30 * this.k, vy: 46 * this.k, text: `NV ${e.value}`, color: '#ffd23f', size: 17 * this.k, life: 0, max: 1.6 });
        for (let i = 0; i < 10; i++)
          this.parts.push({ x: hero.x + rand(-14, 14) * this.k, y: this.groundY - rand(0, SPRITE_H * this.px), vx: rand(-40, 40), vy: rand(-160, -60) * this.k, life: 0, max: rand(0.6, 1.1), color: i % 2 ? '#ffd23f' : '#ffffff', size: this.px, grav: 0 });
        return;
      }
      case 'skill': {
        if (hero) {
          hero.glow = 1;
          hero.cast = 0.5;
          hero.vy = -620;
        }
        this.skillComet(hero, e.value ?? 0);
        if (e.name) this.floats.push({ x: hero?.x ?? W / 2, y: this.groundY - SPRITE_H * this.px - 34 * this.k, vy: 30 * this.k, text: `${e.name.slice(0, 14)}: SKILL!`, color: '#ffb347', size: 14 * this.k, life: 0, max: 1.5 });
        return;
      }
      case 'boss':
        this.banner(`CHEFE DO ANDAR ${e.value}`, '#ff1f2d', 2.8, e.name);
        this.sfx.play('warn');
        return;
      case 'boss-win':
        this.banner('CHEFE DERROTADO!', '#ffc83d', 3, `${e.name} caiu no andar ${e.value}`);
        this.sfx.play('victory');
        this.confetti();
        return;
      case 'boss-fail':
        this.banner(`${(e.name ?? 'O chefe').toUpperCase()} VENCEU`, '#6d6488', 3, 'a guilda volta para treinar');
        this.sfx.play('escape');
        return;
      case 'fury':
        this.banner(`FÚRIA x2 · ${e.value} s`, '#ff7a1a', 2.6, e.name ? `presente de ${e.name}` : undefined);
        this.sfx.play('bits');
        return;
      case 'offline':
        this.banner('ENQUANTO VOCÊS ESTAVAM FORA…', '#4cc9f0', 7, e.text?.replace(/^Enquanto vocês estavam fora \([^)]*\), /, '') ?? undefined);
        return;
      case 'record':
        this.banner(`NOVO RECORDE: ANDAR ${e.value}`, '#7dff6a', 3);
        return;
      case 'season':
        this.banner('NOVA TEMPORADA!', '#c77dff', 4, `de volta ao andar 1 · ${e.text ?? ''}`);
        this.confetti();
        return;
      default:
        return;
    }
  }

  private confetti() {
    const cols = ['#ff1f2d', '#ffc83d', '#4cc9f0', '#7dff6a', '#c77dff', '#ffffff'];
    for (let i = 0; i < 90; i++)
      this.parts.push({ x: rand(300, W - 200), y: this.bandY + this.up * -20, vx: rand(-120, 120), vy: this.up * -rand(200, 520) * this.k, life: 0, max: rand(1.2, 2.2), color: cols[i % cols.length], size: this.px * (Math.random() < 0.5 ? 1 : 2), grav: this.up * -600 * this.k });
  }

  // ─── combate ────────────────────────────────────────────

  /** Dano aproximado de um golpe do herói (mesma conta do servidor, para os números baterem com a barra). */
  private hitDamage(h: HeroEnt) {
    const s = this.state;
    let m = h.info.cls === 'arqueiro' ? 1.2 : h.info.cls === 'guerreiro' && this.enemy?.skin ? 1.4 : 1;
    if (h.info.active) m *= 1.5;
    if (s?.fury) m *= s.fury.mult;
    return 2 * Math.pow(1.12, h.info.lv - 1) * m * 1.45;
  }

  private hand(h: HeroEnt) {
    return { x: h.x + h.ox + 7 * this.k, y: this.groundY - SPRITE_H * this.px * 0.55 - h.hop - h.oy };
  }

  private aim(e: EnemyEnt) {
    const { cx, cy, w, h } = this.enemyCenter(e);
    return { x: cx - w * 0.22 + rand(-6, 6) * this.k, y: cy + rand(-h * 0.22, h * 0.18) };
  }

  private heroAttack(h: HeroEnt) {
    const e = this.enemy;
    if (!e) return;
    const k = this.k;
    const cls = h.info.cls;
    const crit = cls === 'mago' && Math.random() < 0.25;
    const dmg = this.hitDamage(h) * (crit ? 3 : 1);
    // guerreiro (e às vezes quem não tem classe) corre até o monstro e golpeia
    const dashing = [...this.heroes.values()].filter((x) => x.dash).length;
    if ((cls === 'guerreiro' || (!cls && Math.random() < 0.3)) && dashing < 3) {
      h.dash = { t: 0, dur: 0.8, hit: false, dmg };
      return;
    }
    const from = this.hand(h);
    const to = this.aim(e);
    h.ox = 9 * k; // passo à frente no disparo
    const dist = Math.max(60, to.x - from.x);
    const shoot = (kind: ProjKind, speed: number, arc: number, color: string, delay = 0, part = 1) =>
      this.projs.push({ kind, x0: from.x, y0: from.y, x1: to.x + rand(-8, 8) * k, y1: to.y + rand(-6, 6) * k, t: -delay, dur: clamp(dist / (speed * k), 0.16, 1.1), arc, dmg: dmg * part, crit, color });
    if (cls === 'arqueiro') {
      shoot('arrow', 1500, -dist * 0.12, '#e8e2da');
      h.kb = -5 * k;
    } else if (cls === 'mago') {
      shoot('orb', 900, 0, crit ? '#ffd23f' : '#c77dff');
      h.cast = 0.3;
      h.vy = -160;
    } else if (cls === 'ladino') {
      shoot('dagger', 1300, -dist * 0.05, '#dfe7f2', 0, 0.5);
      shoot('dagger', 1300, -dist * 0.08, '#dfe7f2', 0.09, 0.5);
      h.kb = 4 * k;
    } else if (cls === 'clerigo') {
      shoot('holy', 800, -Math.min(dist * 0.06, 70 * k), '#ffe28a');
      h.cast = 0.35;
    } else {
      shoot('wave', 1000, 0, '#ffffff');
      h.kb = 6 * k;
    }
    this.projs.length > 70 && this.projs.splice(0, this.projs.length - 70);
  }

  private updateDash(h: HeroEnt, dt: number) {
    const d = h.dash!;
    const e = this.enemy;
    d.t += dt;
    const p = d.t / d.dur;
    if (!e || p >= 1) {
      h.dash = null;
      return;
    }
    const { cx, w } = this.enemyCenter(e);
    const front = cx - w * 0.45 - 14 * this.k - h.x;
    if (p < 0.35) {
      const q = p / 0.35;
      h.ox = front * ease(q);
      h.oy = Math.sin(q * Math.PI) * 26 * this.k;
    } else if (p < 0.55) {
      h.ox = front;
      h.oy = 0;
      if (!d.hit && p >= 0.4) {
        d.hit = true;
        const at = this.aim(e);
        this.slashes.push({ x: cx - w * 0.2, y: at.y, r: 34 * this.k, t: 0, dur: 0.22, color: '#ffffff', big: false });
        this.impact(at.x, at.y, d.dmg, false, '#ffffff', 'slash');
      }
    } else {
      const q = (p - 0.55) / 0.45;
      h.ox = front * (1 - ease(q));
      h.oy = Math.sin(q * Math.PI) * 22 * this.k;
    }
  }

  /** O golpe chegou no monstro. */
  private impact(x: number, y: number, dmg: number, crit: boolean, color: string, kind: ProjKind | 'slash', big = false) {
    const e = this.enemy;
    const k = this.k;
    if (e) {
      e.flash = Math.max(e.flash, big ? 0.3 : 0.09);
      e.kx = Math.min(e.kx + (big ? 30 : crit ? 12 : 5) * k, 36 * k);
      if (big) e.shake = 0.4;
    }
    const n = big ? 40 : crit ? 14 : 7;
    for (let i = 0; i < n; i++) {
      const a = rand(-Math.PI * 0.8, Math.PI * 0.8);
      const sp = rand(120, big ? 520 : 300) * k;
      this.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: rand(0.18, big ? 0.7 : 0.4), color: i % 3 === 0 ? '#ffffff' : color, size: this.px * (big && i % 4 === 0 ? 2 : 1), grav: 300 * k });
    }
    this.rings.push({ x, y, r0: 4 * k, r1: (big ? 90 : crit ? 34 : 20) * k, t: 0, dur: big ? 0.45 : 0.22, color, flat: false, width: big ? 4 : 2 });
    if (big) {
      this.rings.push({ x, y: this.groundY, r0: 10 * k, r1: 220 * k, t: 0, dur: 0.6, color, flat: true, width: 3 });
      this.shake = Math.max(this.shake, 0.35);
    }
    if (kind === 'holy') {
      // luz do clérigo: um brilho de cura em dois heróis
      const hs = [...this.heroes.values()].filter((h) => !h.leaving);
      for (let i = 0; i < 2 && hs.length; i++) {
        const h = hs[Math.floor(Math.random() * hs.length)];
        for (let j = 0; j < 4; j++) this.parts.push({ x: h.x + rand(-12, 12) * k, y: this.groundY - rand(10, SPRITE_H * this.px), vx: 0, vy: -rand(40, 90) * k, life: 0, max: 0.8, color: j % 2 ? '#7dff6a' : '#ffe28a', size: this.px, grav: 0 });
      }
    }
    // número do golpe
    if (big || crit || Math.random() < 0.55) {
      this.floats.push({
        x: x + rand(-14, 14) * k,
        y: y - 10 * k,
        vy: (big ? 60 : 80) * k,
        text: crit ? `${compact(dmg)}!` : compact(dmg),
        color: big ? '#ffb347' : crit ? '#ffd23f' : '#ffffff',
        size: (big ? 36 : crit ? 22 : 15) * k,
        life: 0,
        max: big ? 1.5 : crit ? 0.9 : 0.65,
      });
    }
    const now = performance.now();
    if (big || now - this.lastHitSfx > 140) {
      this.lastHitSfx = now;
      this.sfx.play(big ? 'explode' : crit ? 'crit' : 'hit');
    }
  }

  /** !skill: o herói pula e lança um cometa. */
  private skillComet(h: HeroEnt | undefined, dmg: number) {
    const e = this.enemy;
    if (!e) return;
    const from = h ? this.hand(h) : { x: W / 2, y: this.groundY - 120 * this.k };
    const to = this.aim(e);
    this.projs.push({ kind: 'comet', x0: from.x, y0: from.y - 20 * this.k, x1: to.x, y1: to.y, t: -0.18, dur: 0.75, arc: -110 * this.k, dmg, crit: true, color: '#ff9f1c' });
    this.sfx.play('ult');
  }

  /** Contra-ataque do monstro e tudo que está voando. */
  private updateCombat(dt: number, fighting: boolean) {
    const k = this.k;
    const e = this.enemy;
    if (e && fighting) {
      if (e.wind <= 0 && e.lungeT <= 0) {
        e.atkT -= dt;
        if (e.atkT <= 0) e.wind = e.skin ? 0.7 : 0.45;
      } else if (e.wind > 0) {
        e.wind -= dt;
        if (e.wind <= 0) {
          e.lungeT = 0.32;
          e.atkT = e.skin ? rand(3.2, 4.6) : rand(2.6, 4.2);
          this.enemyStrike(e);
        }
      } else e.lungeT = Math.max(0, e.lungeT - dt);
    }
    // onda de choque andando para a esquerda
    if (this.waveX !== null) {
      this.waveX -= dt * 900 * k;
      if (this.waveX < 0) this.waveX = null;
    }
    // projéteis
    for (const p of this.projs) {
      p.t += dt;
      if (p.t < 0) continue;
      const q = clamp(p.t / p.dur, 0, 1);
      const pos = this.projPos(p, q);
      if ((p.kind === 'arrow' || p.kind === 'dagger') && Math.random() < 0.6)
        this.parts.push({ x: pos.x, y: pos.y, vx: 0, vy: 0, life: 0, max: 0.15, color: 'rgba(255,255,255,0.6)', size: this.px, grav: 0 });
      if (p.kind === 'orb' || p.kind === 'holy' || p.kind === 'comet' || p.kind === 'enemy') {
        const n = p.kind === 'comet' ? 3 : 1;
        for (let i = 0; i < n; i++)
          this.parts.push({ x: pos.x + rand(-3, 3) * k, y: pos.y + rand(-3, 3) * k, vx: rand(-30, 30), vy: rand(-30, 30), life: 0, max: p.kind === 'comet' ? 0.45 : 0.25, color: Math.random() < 0.3 ? '#ffffff' : p.color, size: this.px * (p.kind === 'comet' ? 2 : 1), grav: 0 });
      }
      if (q >= 1) {
        if (p.kind === 'enemy') this.hitHero(p.target, p.color, pos.x, pos.y);
        else this.impact(pos.x, pos.y, p.dmg, p.crit, p.color, p.kind, p.kind === 'comet');
      }
    }
    this.projs = this.projs.filter((p) => p.t < p.dur);
    for (const r of this.rings) r.t += dt;
    this.rings = this.rings.filter((r) => r.t < r.dur);
    for (const sl of this.slashes) sl.t += dt;
    this.slashes = this.slashes.filter((sl) => sl.t < sl.dur);
  }

  private projPos(p: Proj, q: number) {
    return { x: p.x0 + (p.x1 - p.x0) * q, y: p.y0 + (p.y1 - p.y0) * q + p.arc * 4 * q * (1 - q) };
  }

  private frontHero() {
    let best: HeroEnt | null = null;
    for (const h of this.heroes.values()) if (!h.leaving && !h.dash && (!best || h.x > best.x)) best = h;
    return best;
  }

  private hitHero(key: string | undefined, color: string, x: number, y: number) {
    const h = key ? this.heroes.get(key) : null;
    if (h) {
      h.hurt = 0.45;
      h.kb = -16 * this.k;
      h.vy = -220;
    }
    for (let i = 0; i < 10; i++) this.parts.push({ x, y, vx: rand(-260, 40) * this.k, vy: rand(-220, 120) * this.k, life: 0, max: rand(0.2, 0.45), color: i % 3 ? color : '#ffffff', size: this.px, grav: 400 * this.k });
    this.rings.push({ x, y, r0: 4 * this.k, r1: 26 * this.k, t: 0, dur: 0.25, color, flat: false, width: 2 });
  }

  /** O monstro ataca a guilda: bote no herói da frente; chefe alterna onda de choque e bola de energia. */
  private enemyStrike(e: EnemyEnt) {
    const k = this.k;
    const front = this.frontHero();
    if (!front) return;
    const { cx, cy, w } = this.enemyCenter(e);
    if (e.skin) {
      e.combo += 1;
      if (e.combo % 2 === 1) {
        // pisão: onda de choque pelo chão
        this.waveId += 1;
        this.waveX = cx - w * 0.4;
        this.rings.push({ x: cx - w * 0.3, y: this.groundY, r0: 10 * k, r1: 160 * k, t: 0, dur: 0.5, color: '#ff4d4d', flat: true, width: 4 });
        for (let i = 0; i < 24; i++) this.parts.push({ x: cx - w * 0.3 + rand(-40, 40) * k, y: this.groundY, vx: rand(-260, 60) * k, vy: -rand(120, 360) * k, life: 0, max: rand(0.4, 0.8), color: i % 2 ? '#8a7a6a' : '#ffffff', size: this.px * (i % 5 === 0 ? 2 : 1), grav: 900 * k });
        this.shake = Math.max(this.shake, 0.45);
        this.sfx.play('slam');
      } else {
        // bolas de energia em três heróis
        const hs = [...this.heroes.values()].filter((h) => !h.leaving).sort((a, b) => b.x - a.x).slice(0, 6);
        hs.sort(() => Math.random() - 0.5);
        hs.slice(0, 3).forEach((h, i) => {
          const tx = h.x + h.ox;
          const ty = this.groundY - SPRITE_H * this.px * 0.5;
          this.projs.push({ kind: 'enemy', x0: cx - w * 0.3, y0: cy - 10 * k, x1: tx, y1: ty, t: -i * 0.12, dur: 0.55, arc: -60 * k, dmg: 0, crit: false, color: '#ff4d4d', target: h.info.key });
        });
        this.sfx.play('thunder');
      }
      return;
    }
    // monstro comum: bote no herói da frente
    const tx = front.x + front.ox;
    const ty = this.groundY - SPRITE_H * this.px * 0.5;
    const flying = !!(e.monster && FLYING.has(e.monster));
    if (flying) this.projs.push({ kind: 'enemy', x0: cx - w * 0.3, y0: cy, x1: tx, y1: ty, t: 0, dur: 0.4, arc: -20 * k, dmg: 0, crit: false, color: e.monster === 'olho' ? '#ff4d4d' : '#9e8cff', target: front.info.key });
    else {
      this.slashes.push({ x: tx + 8 * k, y: ty, r: 26 * k, t: 0, dur: 0.2, color: '#ff4d4d', big: false });
      this.hitHero(front.info.key, '#ff4d4d', tx, ty);
    }
  }

  // ─── laço de desenho ───────────────────────────────────

  private start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (t: number) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (t - this.last) / 1000);
      this.last = t;
      this.update(dt, t);
      this.draw(t);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private stop() {
    this.running = false;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private update(dt: number, t: number) {
    const s = this.state;
    const hide = this.cfg.hideDuringGames && this.busy;
    this.fade = clamp(this.fade + (hide ? -dt * 2.5 : dt * 2.5), 0, 1);
    this.hudCycle += dt;
    const walking = t < this.walkUntil && !!s?.running;
    if (walking) this.scroll += dt * 140 * this.k;

    // heróis
    const list = [...this.heroes.values()].filter((h) => !h.leaving);
    list.sort((a, b) => (s?.heroes.findIndex((x) => x.key === a.info.key) ?? 0) - (s?.heroes.findIndex((x) => x.key === b.info.key) ?? 0));
    const fighting = !!(s?.running && this.enemy && this.enemy.enterT >= 1 && !walking);
    list.forEach((h, i) => {
      const tx = this.heroTarget(i, list.length);
      h.x += (tx - h.x) * Math.min(1, dt * 3);
      h.alpha = Math.min(1, h.alpha + dt * 2);
    });
    for (const [k, h] of this.heroes) {
      if (h.leaving) {
        h.alpha -= dt * 1.5;
        h.x -= dt * 60;
        if (h.alpha <= 0) this.heroes.delete(k);
      }
      h.frameT += dt * (walking ? 8 : 2);
      h.glow = Math.max(0, h.glow - dt * 0.8);
      if (h.vy !== 0 || h.hop > 0) {
        h.vy += 1800 * dt;
        h.hop -= h.vy * dt;
        if (h.hop <= 0) {
          h.hop = 0;
          h.vy = 0;
        }
      }
      h.kb += (0 - h.kb) * Math.min(1, dt * 9);
      h.hurt = Math.max(0, h.hurt - dt * 2.5);
      h.cast = Math.max(0, h.cast - dt);
      if (h.dash) this.updateDash(h, dt);
      else {
        h.ox += (0 - h.ox) * Math.min(1, dt * 10);
        h.oy += (0 - h.oy) * Math.min(1, dt * 10);
      }
      if (fighting && !h.leaving && !h.dash) {
        h.atkT -= dt * (h.info.active ? 1.5 : 1) * (s?.fury ? 1.8 : 1);
        if (h.atkT <= 0) {
          h.atkT = rand(1.1, 1.9);
          this.heroAttack(h);
        }
      }
      // onda de choque do chefe passando pelos heróis
      if (this.waveX !== null && h.wave !== this.waveId && !h.leaving && Math.abs(h.x - this.waveX) < 26 * this.k) {
        h.wave = this.waveId;
        h.vy = -330;
        h.hurt = 0.4;
        h.kb = -10 * this.k;
      }
    }
    this.updateCombat(dt, fighting);

    // inimigo
    const e = this.enemy;
    if (e) {
      e.t += dt;
      e.enterT = Math.min(1, e.enterT + dt / 0.9);
      const tx = this.enemyX();
      e.x = e.enterT >= 1 ? tx : W + 120 + (tx - (W + 120)) * ease(e.enterT);
      e.hpShown += (e.hpTarget - e.hpShown) * Math.min(1, dt * 6);
      e.flash = Math.max(0, e.flash - dt);
      e.shake = Math.max(0, e.shake - dt);
      e.kx += (0 - e.kx) * Math.min(1, dt * 8);
    }
    this.shake = Math.max(0, this.shake - dt);
    for (const d of this.dying) d.t += dt;
    this.dying = this.dying.filter((d) => d.t < 0.5);

    for (const f of this.floats) {
      f.life += dt;
      f.y += this.up * f.vy * dt;
    }
    this.floats = this.floats.filter((f) => f.life < f.max);
    for (const p of this.parts) {
      p.life += dt;
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.parts = this.parts.filter((p) => p.life < p.max);
    if (this.parts.length > 500) this.parts.splice(0, this.parts.length - 500);

    const b = this.banners[0];
    if (b) {
      b.t += dt;
      if (b.t >= b.dur) this.banners.shift();
    }
    // brilho da fúria
    if (s?.fury && Math.random() < dt * 30) {
      const hs = [...this.heroes.values()];
      const h = hs[Math.floor(Math.random() * hs.length)];
      if (h) this.parts.push({ x: h.x + rand(-12, 12) * this.k, y: this.groundY, vx: rand(-20, 20), vy: -rand(60, 140) * this.k, life: 0, max: rand(0.4, 0.8), color: Math.random() < 0.5 ? '#ff7a1a' : '#ffd23f', size: this.px, grav: 0 });
    }
  }

  // ─── desenho ───────────────────────────────────────────

  private draw(t: number) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, W, this.canvas.height);
    const s = this.state;
    if (!s || this.fade <= 0) return;
    ctx.save();
    ctx.globalAlpha = this.fade;
    if (this.shake > 0) ctx.translate(Math.round(rand(-1, 1) * this.shake * 14 * this.k), Math.round(rand(-1, 1) * this.shake * 8 * this.k));
    this.drawScene(s, t);
    this.drawRings(true);
    this.drawEnemy(s, t);
    this.drawHeroes(s, t);
    this.drawSlashes();
    this.drawProjs(t);
    this.drawParts();
    this.drawRings(false);
    this.drawHud(s);
    this.drawFloats();
    this.drawBanner();
    ctx.restore();
  }

  private drawScene(s: ExpeditionSnapshot, t: number) {
    const ctx = this.ctx;
    const look = BIOME_LOOK[s.biome];
    const y0 = this.bandY;
    const top = this.cfg.position === 'top';
    // fundo da faixa: some suave para o lado de fora
    const g = ctx.createLinearGradient(0, top ? y0 + this.bandH : y0 - 12, 0, top ? 0 : y0 + this.bandH);
    g.addColorStop(0, look.sky[0]);
    g.addColorStop(0.35, look.sky[1]);
    g.addColorStop(1, look.sky[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, top ? 0 : y0 - 12, W, this.bandH + (top ? this.topPad : 12));
    if (s.fury) {
      const f = ctx.createLinearGradient(0, this.groundY - 60 * this.k, 0, this.groundY);
      f.addColorStop(0, 'rgba(255,122,26,0)');
      f.addColorStop(1, `rgba(255,122,26,${0.22 + Math.sin(t / 160) * 0.06})`);
      ctx.fillStyle = f;
      ctx.fillRect(0, this.groundY - 60 * this.k, W, 60 * this.k);
    }
    // silhuetas do fundo (parallax)
    const dh = Math.round(this.bandH * 0.78);
    const decor = biomeDecor(s.biome, dh, this.px);
    ctx.globalAlpha = this.fade * 0.85;
    const off = -((this.scroll * 0.35) % decor.width);
    for (let x = off; x < W; x += decor.width) ctx.drawImage(decor, Math.round(x), this.groundY - dh);
    ctx.globalAlpha = this.fade;
    // chão em blocos
    const gy = this.groundY;
    const gh = this.bandY + this.bandH - gy;
    ctx.fillStyle = look.ground;
    ctx.fillRect(0, gy, W, gh);
    ctx.fillStyle = look.groundTop;
    ctx.fillRect(0, gy, W, this.px);
    const tile = this.px * 8;
    const shift = Math.round(this.scroll % tile);
    ctx.fillStyle = look.groundDark;
    for (let x = -tile - shift; x < W + tile; x += tile) {
      ctx.fillRect(x + this.px * 2, gy + this.px * 3, this.px * 2, this.px);
      ctx.fillRect(x + this.px * 6, gy + this.px * 5, this.px * 3, this.px);
    }
    // partículas do ar (vaga-lumes, neve, brasas)
    if (look.mote) {
      ctx.fillStyle = look.mote;
      for (let i = 0; i < 14; i++) {
        const x = ((i * 157 + t * 0.02 * (i % 3 ? 1 : -1) - this.scroll * 0.5) % W + W) % W;
        const y = this.bandY + 10 + ((i * 53 + t * 0.012 * (s.biome === 'gelo' ? 2 : -1)) % (this.bandH - 30) + (this.bandH - 30)) % (this.bandH - 30);
        ctx.globalAlpha = this.fade * (0.25 + 0.35 * Math.abs(Math.sin(t / 700 + i)));
        ctx.fillRect(Math.round(x), Math.round(y), this.px, this.px);
      }
      ctx.globalAlpha = this.fade;
    }
  }

  private frameOf(h: HeroEnt, walking: boolean): FrameId {
    if (h.hop > 2 || h.oy > 2) return 'jump';
    if (h.dash) return (['walk0', 'walk1', 'walk2', 'walk3'] as const)[Math.floor(h.dash.t * 16) % 4];
    if (h.cast > 0.1) return 'walk1';
    if (walking) return (['walk0', 'walk1', 'walk2', 'walk3'] as const)[Math.floor(h.frameT) % 4];
    return Math.floor(h.frameT) % 9 === 0 ? 'blink' : 'idle';
  }

  private drawHeroes(s: ExpeditionSnapshot, t: number) {
    const ctx = this.ctx;
    const walking = t < this.walkUntil && s.running;
    const list = [...this.heroes.values()].sort((a, b) => a.x - b.x);
    const sw = SPRITE_W * this.px;
    const sh = SPRITE_H * this.px;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    // nomes em fileiras: se encostar no nome do vizinho, sobe uma fileira
    const nameFont = `${Math.round(11 * this.k + 2)}px ${PIXEL}`;
    const lvFont = `${Math.round(10 * this.k + 1)}px ${PIXEL}`;
    const rowsRight: number[] = [];
    const labels = list.map((h) => {
      const label = h.info.name.length > 10 ? `${h.info.name.slice(0, 9)}…` : h.info.name;
      ctx.font = nameFont;
      const tw = ctx.measureText(label).width;
      ctx.font = lvFont;
      const lw = ctx.measureText(`${h.info.lv}`).width + 8 * this.k;
      const total = tw + lw + 4;
      const left = h.x - total / 2;
      let row = rowsRight.findIndex((r) => left > r + 6);
      if (row === -1) row = rowsRight.length;
      if (row > 2) row = 2;
      rowsRight[row] = left + total;
      return { label, lw, total, row };
    });
    list.forEach((h, i) => {
      const x = Math.round(h.x + h.ox + h.kb - sw / 2);
      const y = Math.round(this.groundY - sh + this.px - h.hop - h.oy);
      ctx.globalAlpha = this.fade * h.alpha;
      // sombra
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(x + sw * 0.2, this.groundY - this.px, sw * 0.6, this.px * 2);
      if (h.glow > 0) {
        // aura dourada no chão de quem subiu de nível ou usou skill
        ctx.fillStyle = `rgba(255,210,63,${h.glow * 0.55})`;
        ctx.fillRect(x + sw * 0.1, this.groundY - this.px * 2, sw * 0.8, this.px * 2);
        ctx.fillStyle = `rgba(255,210,63,${h.glow * 0.25})`;
        ctx.fillRect(x, this.groundY - this.px * 3, sw, this.px);
      }
      const frame = h.sprite.frames[this.frameOf(h, walking)];
      ctx.drawImage(frame, x, y, sw, sh);
      if (h.hurt > 0) {
        ctx.globalAlpha = this.fade * h.alpha * Math.min(1, h.hurt * 2.2);
        ctx.drawImage(this.tint(frame, '#ff3344'), x, y, sw, sh);
        ctx.globalAlpha = this.fade * h.alpha;
      }
      if (h.cast > 0 && (h.info.cls === 'mago' || h.info.cls === 'clerigo')) {
        // brilho na mão de quem conjura
        const c = h.info.cls === 'mago' ? '199,125,255' : '255,226,138';
        ctx.fillStyle = `rgba(${c},${Math.min(1, h.cast * 3)})`;
        const hx = x + sw * 0.78;
        const hy = y + sh * 0.5;
        ctx.fillRect(hx - this.px, hy - this.px, this.px * 3, this.px * 3);
        ctx.fillStyle = `rgba(255,255,255,${Math.min(1, h.cast * 3)})`;
        ctx.fillRect(hx, hy, this.px, this.px);
      }
      // nome + nível
      const { label, lw, total, row } = labels[i];
      const nameY = this.groundY - sh - 4 * this.k - row * 16 * this.k - h.hop - h.oy;
      const color = h.info.eq?.name ? (h.info.eq.name === 'nome-arco-iris' ? `hsl(${(t / 8) % 360},90%,65%)` : SHOP_ITEMS.find((it) => it.id === h.info.eq?.name)?.color ?? '#fff') : h.info.active ? '#ffffff' : 'rgba(255,255,255,0.78)';
      const lv = `${h.info.lv}`;
      ctx.font = lvFont;
      const nx = h.x + h.ox + h.kb - total / 2;
      // pílula do nível na cor da classe
      ctx.fillStyle = h.info.cls ? CLASS_COLOR[h.info.cls] : '#4cc9f0';
      ctx.fillRect(Math.round(nx), Math.round(nameY - 11 * this.k - 1), Math.round(lw), Math.round(13 * this.k + 2));
      ctx.fillStyle = '#120c18';
      ctx.textAlign = 'left';
      ctx.fillText(lv, nx + 4 * this.k, nameY);
      ctx.font = nameFont;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(label, nx + lw + 4, nameY);
      ctx.fillStyle = color;
      ctx.fillText(label, nx + lw + 4, nameY);
      ctx.textAlign = 'center';
    });
    ctx.globalAlpha = this.fade;
  }

  private drawEnemy(s: ExpeditionSnapshot, t: number) {
    const ctx = this.ctx;
    for (const d of this.dying) {
      const e = d.e;
      const sp = e.skin ? bossSprite(e.skin, 3, true) : monsterSprite(e.monster ?? 'gosma', s.biome, true);
      const sc = this.enemyScale(e) * (1 + d.t * 0.8);
      ctx.globalAlpha = this.fade * Math.max(0, 1 - d.t / 0.5);
      ctx.drawImage(sp, Math.round(e.x - (sp.width * sc) / 2), Math.round(this.groundY - sp.height * sc), sp.width * sc, sp.height * sc);
    }
    ctx.globalAlpha = this.fade;
    const e = this.enemy;
    if (!e || !s.running) {
      if (!s.running && e) this.drawEnemyBody(e, s, t, 0.55);
      return;
    }
    this.drawEnemyBody(e, s, t, 1);
    // barra de vida + nome
    const { cx, h } = this.enemyCenter(e);
    const bw = (e.skin ? 300 : 190) * this.k;
    const top = this.cfg.position === 'top';
    const by = top ? this.groundY + 2 * this.px : Math.min(this.groundY - h - 26 * this.k, this.bandY + 6);
    const bx = clamp(cx - bw / 2, 300 * this.k, W - bw - 12);
    const bh = 10 * this.k + 2;
    const pct = clamp(e.hpShown / e.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(10,6,14,0.85)';
    ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    ctx.fillStyle = e.skin ? '#ff1f2d' : pct > 0.5 ? '#7dff6a' : pct > 0.25 ? '#ffd23f' : '#ff4d4d';
    ctx.fillRect(bx, by, Math.round(bw * pct), bh);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(bx, by, Math.round(bw * pct), Math.max(1, Math.round(bh / 3)));
    ctx.font = `${Math.round(11 * this.k + 2)}px ${PIXEL}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    const label = `${e.skin ? '★ ' : ''}${e.name}`;
    const ly = by - 5;
    ctx.strokeText(label, bx + bw / 2, ly);
    ctx.fillStyle = e.skin ? '#ffc83d' : '#ffffff';
    ctx.fillText(label, bx + bw / 2, ly);
    ctx.font = `${Math.round(9 * this.k + 1)}px ${PIXEL}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${compact(e.hpShown)} / ${compact(e.maxHp)}`, bx + bw / 2, by + bh - 1);
    // tempo do chefe
    if (e.endsAt) {
      const left = e.endsAt - (Date.now() + this.offset);
      const total = 30_000;
      const tp = clamp(left / total, 0, 1);
      ctx.fillStyle = 'rgba(10,6,14,0.85)';
      ctx.fillRect(bx - 2, by + bh + 3, bw + 4, 5 * this.k + 2);
      ctx.fillStyle = tp < 0.3 && Math.floor(t / 200) % 2 ? '#ffffff' : '#ff7a1a';
      ctx.fillRect(bx, by + bh + 4, Math.round(bw * tp), Math.max(2, 5 * this.k));
    }
  }

  private drawEnemyBody(e: EnemyEnt, s: ExpeditionSnapshot, t: number, alpha: number) {
    const ctx = this.ctx;
    const phase: 1 | 2 | 3 = e.skin ? (e.hpShown / e.maxHp > 0.6 ? 1 : e.hpShown / e.maxHp > 0.3 ? 2 : 3) : 1;
    const flash = e.flash > 0 && Math.floor(t / 50) % 2 === 0;
    const sp = e.skin ? bossSprite(e.skin, phase, flash) : monsterSprite(e.monster ?? 'gosma', s.biome, flash);
    const sc = this.enemyScale(e);
    const fly = !!(e.monster && FLYING.has(e.monster));
    const bob = fly ? Math.sin(t / 260) * 6 * this.k - 14 * this.k : Math.abs(Math.sin(t / 380)) * -2 * this.k;
    const shake = e.shake > 0 ? rand(-4, 4) * this.k : 0;
    // preparando o golpe: recua e encolhe; no bote, avança
    const windP = e.wind > 0 ? 1 - e.wind / (e.skin ? 0.7 : 0.45) : 0;
    const lungeP = e.lungeT > 0 ? Math.sin((1 - e.lungeT / 0.32) * Math.PI) : 0;
    const dx = e.kx + windP * 10 * this.k - lungeP * (e.skin ? 46 : 34) * this.k;
    const breathe = 1 + Math.sin(t / 320) * 0.025;
    const sy = breathe * (1 - windP * 0.1) * (1 + lungeP * 0.06);
    const sx = (1 / breathe) * (1 + windP * 0.06);
    const w = sp.width * sc * sx;
    const h = sp.height * sc * sy;
    ctx.globalAlpha = this.fade * alpha;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(Math.round(e.x + dx - w * 0.3), this.groundY - this.px, Math.round(w * 0.6), this.px * 2);
    ctx.drawImage(sp, Math.round(e.x + dx - w / 2 + shake), Math.round(this.groundY - h + bob), Math.round(w), Math.round(h));
    if (windP > 0.4 && Math.floor(t / 70) % 2 === 0) {
      // olho vermelho piscando antes do bote
      ctx.globalAlpha = this.fade * alpha * 0.35;
      ctx.drawImage(this.tint(sp, '#ff1f2d'), Math.round(e.x + dx - w / 2), Math.round(this.groundY - h + bob), Math.round(w), Math.round(h));
    }
    ctx.globalAlpha = this.fade;
  }

  /** Versão pintada de um sprite (piscar ao apanhar). */
  private tint(src: HTMLCanvasElement, color: string) {
    let m = this.tintCache.get(src);
    if (!m) this.tintCache.set(src, (m = new Map()));
    let c = m.get(color);
    if (!c) {
      c = document.createElement('canvas');
      c.width = src.width;
      c.height = src.height;
      const x = c.getContext('2d')!;
      x.drawImage(src, 0, 0);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = color;
      x.fillRect(0, 0, c.width, c.height);
      m.set(color, c);
    }
    return c;
  }

  private drawProjs(t: number) {
    const ctx = this.ctx;
    const P = this.px;
    for (const p of this.projs) {
      if (p.t < 0) continue;
      const q = clamp(p.t / p.dur, 0, 1);
      const pos = this.projPos(p, q);
      const next = this.projPos(p, Math.min(1, q + 0.02));
      const ang = Math.atan2(next.y - pos.y, next.x - pos.x);
      ctx.save();
      ctx.translate(Math.round(pos.x), Math.round(pos.y));
      if (p.kind === 'arrow') {
        ctx.rotate(ang);
        ctx.fillStyle = '#8a5a33';
        ctx.fillRect(-P * 6, -P / 2, P * 8, P);
        ctx.fillStyle = '#e8e2da';
        ctx.fillRect(P * 2, -P, P * 2, P * 2);
        ctx.fillRect(P * 4, -P / 2, P, P);
        ctx.fillStyle = '#ff4d4d';
        ctx.fillRect(-P * 7, -P * 1.5, P * 2, P);
        ctx.fillRect(-P * 7, P * 0.5, P * 2, P);
      } else if (p.kind === 'dagger') {
        ctx.rotate(t / 40);
        ctx.fillStyle = '#dfe7f2';
        ctx.fillRect(-P * 2, -P / 2, P * 4, P);
        ctx.fillStyle = '#5a3a20';
        ctx.fillRect(-P * 3, -P, P, P * 2);
      } else if (p.kind === 'wave') {
        // lâmina de energia em meia-lua, com rastro
        ctx.rotate(ang);
        for (let g = 2; g >= 0; g--) {
          ctx.globalAlpha = this.fade * (g === 0 ? 1 : 0.35 / g);
          const off = -g * P * 5;
          ctx.fillStyle = g === 0 ? '#ffffff' : '#9fd8ff';
          for (let i = -6; i <= 6; i++) {
            const xx = Math.round((1 - (i * i) / 42) * P * 6) + off;
            ctx.fillRect(xx - P, i * P, P * 2, P);
          }
          if (g === 0) {
            ctx.fillStyle = '#9fd8ff';
            for (let i = -4; i <= 4; i++) ctx.fillRect(Math.round((1 - (i * i) / 20) * P * 4) - P * 2, i * P, P, P);
          }
        }
        ctx.globalAlpha = this.fade;
      } else {
        // orbes: mago, clérigo, cometa e golpes do monstro
        const r = p.kind === 'comet' ? 4 : p.kind === 'enemy' ? 3 : 2;
        const pulse = Math.sin(t / 60) > 0 ? 1 : 0;
        ctx.fillStyle = p.color;
        ctx.fillRect(-P * (r + pulse), -P * r, P * (2 * r + 2 * pulse), P * 2 * r);
        ctx.fillRect(-P * r, -P * (r + pulse), P * 2 * r, P * (2 * r + 2 * pulse));
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-P * (r - 1), -P * (r - 1), P * (2 * r - 2), P * (2 * r - 2));
        if (p.kind === 'holy') {
          ctx.fillStyle = '#ffe28a';
          ctx.fillRect(-P / 2, -P * 4, P, P * 8);
          ctx.fillRect(-P * 4, -P / 2, P * 8, P);
        }
      }
      ctx.restore();
    }
  }

  private drawRings(flat: boolean) {
    const ctx = this.ctx;
    for (const r of this.rings) {
      if (r.flat !== flat) continue;
      const q = ease(r.t / r.dur);
      const rad = r.r0 + (r.r1 - r.r0) * q;
      ctx.globalAlpha = this.fade * (1 - r.t / r.dur);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * this.k + 1;
      ctx.beginPath();
      if (r.flat) ctx.ellipse(r.x, r.y, rad, rad * 0.12, 0, 0, Math.PI * 2);
      else ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = this.fade;
  }

  /** Cortes em meia-lua, desenhados em blocos de pixel. */
  private drawSlashes() {
    const ctx = this.ctx;
    const P = this.px;
    for (const sl of this.slashes) {
      const q = sl.t / sl.dur;
      const sweep = ease(Math.min(1, q * 1.6));
      ctx.globalAlpha = this.fade * (1 - q);
      ctx.fillStyle = sl.color;
      const a0 = -1.3;
      const a1 = a0 + 2.6 * sweep;
      for (let a = a0; a <= a1; a += 0.09) {
        const th = Math.sin(((a - a0) / 2.6) * Math.PI) * 2 + 1;
        for (let j = 0; j < th; j++) {
          const rr = sl.r - j * P;
          ctx.fillRect(Math.round(sl.x + Math.cos(a) * rr * 0.6), Math.round(sl.y + Math.sin(a) * rr), P, P);
        }
      }
    }
    ctx.globalAlpha = this.fade;
  }

  private drawParts() {
    const ctx = this.ctx;
    for (const p of this.parts) {
      ctx.globalAlpha = this.fade * Math.max(0, 1 - p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = this.fade;
  }

  private drawHud(s: ExpeditionSnapshot) {
    const ctx = this.ctx;
    const k = this.k;
    const x = 14;
    const y = this.bandY + 8;
    const w = 270 * k;
    const h = this.bandH - 16;
    // painel
    ctx.fillStyle = 'rgba(10,6,16,0.78)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = s.fury ? '#ff7a1a' : '#ff1f2d';
    ctx.fillRect(x, y, 4 * k + 1, h);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const pad = x + 14 * k;
    // título
    ctx.font = `${Math.round(10 * k + 1)}px ${PIXEL}`;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('EXPEDIÇÃO DO CHAT', pad, y + 16 * k + 2);
    // andar
    ctx.font = `${Math.round(24 * k + 4)}px ${PIXEL}`;
    ctx.fillStyle = '#ffffff';
    const floorText = `ANDAR ${s.floor}`;
    ctx.fillText(floorText, pad, y + 44 * k + 6);
    const fw = ctx.measureText(floorText).width;
    ctx.font = `600 ${Math.round(12 * k + 2)}px ${UI}`;
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    const biome = EXPEDITION_BIOMES.find((b) => b.id === s.biome)?.name ?? '';
    ctx.fillText(biome, pad + fw + 10 * k, y + 44 * k + 5);
    // linha de baixo: alterna entre números e comandos
    const ly = y + h - 12 * k;
    ctx.font = `${Math.round(10 * k + 2)}px ${PIXEL}`;
    const now = Date.now() + this.offset;
    let line: { text: string; color: string };
    if (!s.running) line = s.paused ? { text: '⏸ PAUSADA', color: '#ffd23f' } : { text: '⛺ ACAMPADOS: VOLTA NA LIVE', color: '#9aa5b8' };
    else if (!s.party) line = { text: 'FALE NO CHAT PARA ENTRAR!', color: '#ffd23f' };
    else if (s.fury) line = { text: `🔥 FÚRIA x2 · ${mmss(s.fury.until - now)}`, color: '#ff9f1c' };
    else if (s.retryAt && s.retryAt > now) line = { text: `TREINANDO · CHEFE EM ${mmss(s.retryAt - now)}`, color: '#ff8a92' };
    else if (Math.floor(this.hudCycle / 6) % 2 === 1) line = { text: '!CLASSE · !SKILL · !HEROI', color: '#4cc9f0' };
    else line = { text: `${s.party} ${s.party === 1 ? 'HERÓI' : 'HERÓIS'} · ${compact(s.dps)}/s`, color: '#ffffff' };
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, pad, ly);
    // pips do andar
    const py = y + 56 * k + 6;
    if (h > 80 * k) {
      if (s.waves > 1)
        for (let i = 0; i < s.waves; i++) {
          ctx.fillStyle = i < s.wave - 1 ? '#7dff6a' : i === s.wave - 1 ? '#ffffff' : 'rgba(255,255,255,0.22)';
          ctx.fillRect(pad + i * 16 * k, py, 10 * k, 6 * k);
        }
      else {
        ctx.font = `${Math.round(9 * k + 2)}px ${PIXEL}`;
        ctx.fillStyle = '#ff4d4d';
        ctx.fillText('★ ANDAR DO CHEFE', pad, py + 7 * k);
      }
      ctx.font = `${Math.round(9 * k + 1)}px ${PIXEL}`;
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.textAlign = 'right';
      ctx.fillText(`RECORDE ${s.best}`, x + w - 10 * k, py + 7 * k);
      ctx.textAlign = 'left';
    }
  }

  private drawFloats() {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    for (const f of this.floats) {
      const a = f.life < 0.1 ? f.life / 0.1 : 1 - Math.max(0, (f.life - f.max * 0.6) / (f.max * 0.4));
      ctx.globalAlpha = this.fade * clamp(a, 0, 1);
      ctx.font = `${Math.round(f.size)}px ${PIXEL}`;
      ctx.lineWidth = Math.max(3, f.size / 5);
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = this.fade;
  }

  private drawBanner() {
    const b = this.banners[0];
    if (!b) return;
    const ctx = this.ctx;
    const k = this.k;
    const inT = clamp(b.t / 0.25, 0, 1);
    const outT = clamp((b.dur - b.t) / 0.3, 0, 1);
    const a = Math.min(inT, outT);
    const size = Math.round(22 * k + 4);
    ctx.font = `${size}px ${PIXEL}`;
    const tw = ctx.measureText(b.text).width;
    ctx.font = `600 ${Math.round(13 * k + 3)}px ${UI}`;
    const sw = b.sub ? ctx.measureText(b.sub).width : 0;
    const w = Math.max(tw, sw) + 48 * k;
    const h = (b.sub ? 62 : 42) * k + 8;
    const cx = W / 2 + 60 * k;
    const top = this.cfg.position === 'top';
    const y = top ? this.bandY + this.bandH + 10 + (1 - ease(inT)) * -20 : this.bandY - h - 10 + (1 - ease(inT)) * 20;
    ctx.globalAlpha = this.fade * a;
    ctx.fillStyle = 'rgba(10,6,16,0.9)';
    ctx.fillRect(cx - w / 2, y, w, h);
    ctx.fillStyle = b.color;
    ctx.fillRect(cx - w / 2, y, w, 4 * k + 1);
    ctx.fillRect(cx - w / 2, y + h - 3, w, 3);
    ctx.textAlign = 'center';
    ctx.font = `${size}px ${PIXEL}`;
    ctx.fillStyle = b.color === '#6d6488' ? '#d9d2ea' : b.color;
    ctx.fillText(b.text, cx, y + 32 * k + 6);
    if (b.sub) {
      ctx.font = `600 ${Math.round(13 * k + 3)}px ${UI}`;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(b.sub, cx, y + 54 * k + 6);
    }
    ctx.globalAlpha = this.fade;
  }
}

