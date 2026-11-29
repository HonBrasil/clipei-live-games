import '@fontsource/silkscreen/400.css';
import { DEFAULT_SETTINGS, type AvatarAction, type AvatarInfo, type AvatarsConfig } from '@clipei/shared';
import { SHOP_ITEMS } from '@clipei/shared';
import { avatarSeed, makeLook, renderPet, renderSprite, PET_H, PET_W, SPRITE_H, SPRITE_W, type AvatarSprite, type FrameId } from './sprite.ts';

/** Altura da faixa dos avatares: personagem + pulo + nomes empilhados + balão. */
const LAYER_H = 420;
const NAME_FONT = '"Silkscreen", "Press Start 2P", monospace';
const BUBBLE_FONT = '600 17px Inter, system-ui, sans-serif';
const BUBBLE_MAX_W = 250;
const GRAVITY = 2200;
/** Balões ao mesmo tempo (os mais antigos somem antes). */
const MAX_BUBBLES = 8;

type State = 'idle' | 'walk' | 'jump' | 'dance' | 'leave';

interface Bubble {
  lines: string[];
  w: number;
  until: number;
  born: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  kind: 'star' | 'heart' | 'snow' | 'fire' | 'rainbow';
  color: string;
  size: number;
}

const RAINBOW = ['#ff4d4d', '#ff9f1c', '#ffd23f', '#5ee06a', '#4cc9f0', '#9b5de5'];

interface Ent {
  info: AvatarInfo;
  sprite: AvatarSprite;
  spriteKey: string;
  x: number;
  depth: number;
  dir: 1 | -1;
  state: State;
  t: number;
  target: number;
  speed: number;
  hop: number;
  vy: number;
  frameT: number;
  blinkT: number;
  alpha: number;
  bubble: Bubble | null;
  level: number;
  enterAt: number;
  pet: { x: number; hop: number; vy: number } | null;
  parts: Particle[];
  fxT: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Avatares do Chat no OBS: cada pessoa que fala vira um personagem de pixel
 * art andando na base da tela, com o nome em cima e a fala num balão.
 */
export class AvatarLayer {
  private cfg: AvatarsConfig = DEFAULT_SETTINGS.avatars;
  private ents = new Map<string, Ent>();
  private ctx: CanvasRenderingContext2D;
  private last = performance.now();
  private busy = false;
  private hideFade = 1;
  private running = false;
  /** Já recebeu a primeira lista: quem chega depois cai do alto. */
  private hydrated = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private isBusy: () => boolean,
  ) {
    canvas.width = 1920;
    canvas.height = LAYER_H;
    this.ctx = canvas.getContext('2d')!;
    window.setInterval(() => (this.busy = this.isBusy()), 500);
    // a fonte de pixel pode chegar depois do primeiro desenho
    void document.fonts?.load(`16px ${NAME_FONT}`).catch(() => undefined);
  }

  setConfig(cfg: AvatarsConfig) {
    const prev = this.cfg;
    this.cfg = cfg;
    this.canvas.style.bottom = `${cfg.bottom}px`;
    this.canvas.hidden = !cfg.enabled;
    if (!cfg.enabled) {
      this.ents.clear();
      this.hydrated = false;
      this.stop();
      return;
    }
    // classes ou coroa mudaram: redesenha quem precisar
    if (prev.classes.join() !== cfg.classes.join() || prev.crownSubs !== cfg.crownSubs) for (const e of this.ents.values()) this.refreshSprite(e);
    this.trim();
    this.start();
  }

  setList(list: AvatarInfo[]) {
    if (!this.cfg.enabled) return;
    const keep = new Set(list.map((a) => a.key));
    for (const [k, e] of this.ents) if (!keep.has(k)) e.state = 'leave';
    for (const a of list) this.upsert(a, this.hydrated && !this.ents.has(a.key));
    this.hydrated = true;
    this.trim();
  }

  onAvatar(a: AvatarInfo, text?: string, action?: AvatarAction) {
    if (!this.cfg.enabled) return;
    if (action === 'leave') {
      const e = this.ents.get(a.key);
      if (e) e.state = 'leave';
      return;
    }
    const e = this.upsert(a, true);
    if (text && this.cfg.bubbles && (this.cfg.bubbleCommands || !text.startsWith('!'))) this.say(e, text);
    if (action === 'jump') this.jump(e, 620);
    if (action === 'dance') this.setState(e, 'dance', 3.2);
    if (action === 'wave') this.jump(e, 380);
    this.trim();
  }

  // ─── entidades ──────────────────────────────────────────

  private spriteKey(a: AvatarInfo) {
    return `${a.key}|${a.variant}|${a.cls ?? ''}|${this.cfg.crownSubs && a.sub ? 1 : 0}|${this.cfg.classes.join(',')}|${a.eq?.hat ?? ''}|${a.eq?.hand ?? ''}|${a.eq?.cape ?? ''}`;
  }

  private makeSprite(a: AvatarInfo) {
    return renderSprite(makeLook(avatarSeed(a.key, a.variant), { cls: a.cls, classes: this.cfg.classes, crown: this.cfg.crownSubs && a.sub, eq: a.eq }));
  }

  private refreshSprite(e: Ent) {
    const key = this.spriteKey(e.info);
    if (key === e.spriteKey) return false;
    e.sprite = this.makeSprite(e.info);
    e.spriteKey = key;
    return true;
  }

  private upsert(a: AvatarInfo, fresh: boolean): Ent {
    let e = this.ents.get(a.key);
    if (e) {
      e.info = a;
      if (e.state === 'leave') {
        e.state = 'idle';
        e.alpha = Math.max(e.alpha, 0.2);
      }
      if (this.refreshSprite(e)) this.jump(e, 520);
      return e;
    }
    e = {
      info: a,
      sprite: this.makeSprite(a),
      spriteKey: this.spriteKey(a),
      x: rand(60, 1860),
      depth: Math.floor(rand(0, 10)),
      dir: Math.random() < 0.5 ? 1 : -1,
      state: 'jump',
      t: 0,
      target: 0,
      speed: 0,
      // quem acabou de chegar cai do alto; quem já estava (lista inicial) aparece no chão
      hop: fresh ? rand(260, 340) : 0,
      vy: 0,
      frameT: Math.random(),
      blinkT: rand(2, 5),
      alpha: fresh ? 0 : 1,
      bubble: null,
      level: 0,
      enterAt: performance.now(),
      pet: null,
      parts: [],
      fxT: 0,
    };
    if (!fresh) this.setState(e, 'idle', rand(0.5, 3));
    this.ents.set(a.key, e);
    return e;
  }

  /** Passou do máximo: os mais antigos (sem falar) saem primeiro. */
  private trim() {
    const alive = [...this.ents.values()].filter((e) => e.state !== 'leave');
    const extra = alive.length - this.cfg.max;
    if (extra <= 0) return;
    // quem só está assistindo sai antes de quem fala
    alive.sort((p, q) => Number(!!q.info.lurker) - Number(!!p.info.lurker) || p.info.lastAt - q.info.lastAt);
    for (const e of alive.slice(0, extra)) e.state = 'leave';
  }

  private setState(e: Ent, s: State, t: number) {
    e.state = s;
    e.t = t;
  }

  private jump(e: Ent, power: number) {
    if (e.state === 'leave') return;
    e.state = 'jump';
    e.vy = power;
    e.hop = Math.max(e.hop, 0.1);
  }

  private say(e: Ent, text: string) {
    const ctx = this.ctx;
    ctx.font = BUBBLE_FONT;
    const words = text.split(' ');
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const tryLine = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(tryLine).width <= BUBBLE_MAX_W) cur = tryLine;
      else {
        if (cur) lines.push(cur);
        cur = w;
        // palavra gigante: corta
        while (ctx.measureText(cur).width > BUBBLE_MAX_W && cur.length > 4) {
          let cut = cur.length - 1;
          while (cut > 1 && ctx.measureText(cur.slice(0, cut)).width > BUBBLE_MAX_W) cut--;
          lines.push(cur.slice(0, cut));
          cur = cur.slice(cut);
        }
      }
      if (lines.length >= 3) break;
    }
    if (cur && lines.length < 3) lines.push(cur);
    if (lines.length === 3 && words.join(' ').length > lines.join(' ').length) {
      let l = lines[2];
      while (l.length > 1 && ctx.measureText(`${l}…`).width > BUBBLE_MAX_W) l = l.slice(0, -1);
      lines[2] = `${l}…`;
    }
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const now = performance.now();
    e.bubble = { lines, w, born: now, until: now + Math.min(9000, 3500 + text.length * 55) };
    const live = [...this.ents.values()].filter((x) => x.bubble && x.bubble.until > now).sort((a, b) => b.bubble!.born - a.bubble!.born);
    for (const x of live.slice(MAX_BUBBLES)) x.bubble!.until = Math.min(x.bubble!.until, now);
  }

  // ─── laço ───────────────────────────────────────────────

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

  private update(dt: number, now: number) {
    const idleMs = this.cfg.idleMin * 60_000;
    const speedMul = [0, 0.65, 1, 1.5][this.cfg.speed];
    const wall = Date.now();
    for (const [k, e] of this.ents) {
      // quem está no chat (lista da Twitch) só sai quando o servidor tirar
      if (e.state !== 'leave' && !e.info.lurker && wall - e.info.lastAt > idleMs) e.state = 'leave';
      if (e.state === 'leave') {
        e.alpha -= dt * 1.8;
        if (e.alpha <= 0) this.ents.delete(k);
        continue;
      }
      e.alpha = Math.min(1, e.alpha + dt * 3);
      e.frameT += dt;
      e.blinkT -= dt;
      if (e.blinkT < -0.14) e.blinkT = rand(2, 6);
      if (e.bubble && now > e.bubble.until + 300) e.bubble = null;

      switch (e.state) {
        case 'idle':
          e.t -= dt;
          if (e.t <= 0) {
            const r = Math.random();
            if (r < 0.08) this.jump(e, rand(380, 560));
            else if (r < 0.75) {
              const dist = rand(120, 620) * (Math.random() < 0.5 ? -1 : 1);
              e.target = Math.max(40, Math.min(1880, e.x + dist));
              e.dir = e.target >= e.x ? 1 : -1;
              e.speed = rand(55, 95) * speedMul;
              this.setState(e, 'walk', 0);
            } else this.setState(e, 'idle', rand(1.5, 4));
          }
          break;
        case 'walk': {
          const step = e.speed * dt;
          if (Math.abs(e.target - e.x) <= step) {
            e.x = e.target;
            this.setState(e, 'idle', rand(1.2, 5));
          } else e.x += e.dir * step;
          break;
        }
        case 'jump':
          e.hop += e.vy * dt;
          e.vy -= GRAVITY * dt;
          if (e.hop <= 0) {
            e.hop = 0;
            e.vy = 0;
            this.setState(e, 'idle', rand(0.6, 2.5));
          }
          break;
        case 'dance':
          e.t -= dt;
          e.dir = Math.floor(e.t * 5) % 2 ? 1 : -1;
          e.hop = Math.abs(Math.sin(e.t * 10)) * 14;
          if (e.t <= 0) {
            e.hop = 0;
            this.setState(e, 'idle', rand(1, 3));
          }
          break;
      }
      this.updatePet(e, dt);
      this.updateFx(e, dt);
    }
    if (!this.ents.size && !this.cfg.enabled) this.stop();
  }

  /** O pet segue o dono um pouco atrás, pulando quando anda. */
  private updatePet(e: Ent, dt: number) {
    if (!e.info.eq?.pet) {
      e.pet = null;
      return;
    }
    const s = this.cfg.size;
    const want = e.x - e.dir * (SPRITE_W * s * 0.55 + 6);
    if (!e.pet) e.pet = { x: want, hop: 0, vy: 0 };
    const p = e.pet;
    const dx = want - p.x;
    p.x += Math.sign(dx) * Math.min(Math.abs(dx), Math.max(40, Math.abs(dx) * 3) * dt);
    if (p.hop <= 0 && Math.abs(dx) > 6) p.vy = 260;
    p.hop = Math.max(0, p.hop + p.vy * dt);
    p.vy -= 1400 * dt;
    if (p.hop <= 0) p.vy = 0;
  }

  private updateFx(e: Ent, dt: number) {
    for (const p of e.parts) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    e.parts = e.parts.filter((p) => p.life > 0);
    const fx = e.info.eq?.fx;
    if (!fx || e.state === 'leave') return;
    const s = this.cfg.size;
    const w = SPRITE_W * s;
    const h = SPRITE_H * s;
    const H = this.canvas.height;
    const foot = H - 6 - e.depth - e.hop;
    const moving = e.state === 'walk' || e.state === 'jump' || e.state === 'dance';
    const every = fx === 'arco-iris' ? (moving ? 0.035 : 0.25) : fx === 'fogo' ? (moving ? 0.03 : 0.09) : fx === 'neve' ? 0.18 : 0.22;
    e.fxT -= dt;
    if (e.fxT > 0 || e.parts.length > 40) return;
    e.fxT = every;
    const add = (p: Omit<Particle, 'max'>) => e.parts.push({ ...p, max: p.life });
    if (fx === 'brilho') add({ kind: 'star', x: e.x + rand(-w / 2, w / 2), y: foot - rand(0, h), vx: 0, vy: -8, life: rand(0.5, 0.9), color: Math.random() < 0.5 ? '#fff3b0' : '#ffd23f', size: s });
    if (fx === 'coracoes') add({ kind: 'heart', x: e.x + rand(-w / 3, w / 3), y: foot - h * 0.8, vx: rand(-10, 10), vy: rand(-45, -30), life: 1.4, color: Math.random() < 0.6 ? '#ff4d6d' : '#ff8fab', size: Math.max(1, s - 1) });
    if (fx === 'neve') add({ kind: 'snow', x: e.x + rand(-w * 0.7, w * 0.7), y: foot - h - rand(10, 30), vx: rand(-8, 8), vy: rand(22, 34), life: 2.2, color: '#ffffff', size: s });
    if (fx === 'fogo') add({ kind: 'fire', x: e.x + rand(-w / 4, w / 4), y: foot - 2, vx: rand(-10, 10), vy: rand(-70, -40), life: rand(0.3, 0.5), color: RAINBOW[Math.floor(Math.random() * 3)], size: s + 1 });
    if (fx === 'arco-iris') {
      const back = e.x - e.dir * (w * 0.25);
      RAINBOW.forEach((c, i) => add({ kind: 'rainbow', x: back, y: foot - h * 0.55 + i * s * 1.2, vx: 0, vy: 0, life: 0.7, color: c, size: s }));
    }
  }

  private frameOf(e: Ent): FrameId {
    if (e.state === 'jump' && e.hop > 2) return 'jump';
    if (e.state === 'walk') return (['walk0', 'walk1', 'walk2', 'walk3'] as const)[Math.floor(e.frameT * 8) % 4];
    if (e.state === 'dance') return Math.floor(e.t * 8) % 2 ? 'walk1' : 'walk3';
    return e.blinkT < 0 ? 'blink' : 'idle';
  }

  private drawParticle(p: Particle) {
    const ctx = this.ctx;
    const a = Math.max(0, Math.min(1, p.life / p.max));
    const prev = ctx.globalAlpha;
    ctx.globalAlpha = prev * (p.kind === 'star' ? Math.sin(a * Math.PI) : a);
    ctx.fillStyle = p.color;
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    const s = p.size;
    if (p.kind === 'star') {
      ctx.fillRect(x - s, y, s * 3, s);
      ctx.fillRect(x, y - s, s, s * 3);
    } else if (p.kind === 'heart') {
      ctx.fillRect(x - 2 * s, y, s * 2, s);
      ctx.fillRect(x + s, y, s * 2, s);
      ctx.fillRect(x - 2 * s, y + s, s * 5, s);
      ctx.fillRect(x - s, y + 2 * s, s * 3, s);
      ctx.fillRect(x, y + 3 * s, s, s);
    } else if (p.kind === 'rainbow') {
      ctx.fillRect(x - s * 2, y, s * 4, Math.ceil(s * 1.2));
    } else ctx.fillRect(x, y, s, s);
    ctx.globalAlpha = prev;
  }

  private draw(now: number) {
    const ctx = this.ctx;
    const H = this.canvas.height;
    ctx.clearRect(0, 0, this.canvas.width, H);
    const hide = this.cfg.hideDuringGames && this.busy;
    this.hideFade += ((hide ? 0 : 1) - this.hideFade) * 0.12;
    if (this.hideFade < 0.02) return;

    const s = this.cfg.size;
    const w = SPRITE_W * s;
    const h = SPRITE_H * s;
    const ents = [...this.ents.values()].sort((a, b) => a.depth - b.depth || a.enterAt - b.enterAt);
    ctx.imageSmoothingEnabled = false;

    // personagens
    for (const e of ents) {
      const kind = e.sprite.look.kind;
      const bob = kind === 'ghost' ? Math.sin(now / 380 + e.enterAt) * 4 + 8 : e.state === 'walk' && kind === 'human' ? (Math.floor(e.frameT * 8) % 2) * -s : 0;
      const baseY = H - 6 - e.depth;
      const top = Math.round(baseY - h - e.hop - bob);
      ctx.globalAlpha = e.alpha * this.hideFade;
      // sombra no chão
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      const sh = Math.max(0.35, 1 - e.hop / 260);
      ctx.beginPath();
      ctx.ellipse(e.x, baseY - 1, (w / 3) * sh, 4 * sh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(Math.round(e.x), top);
      if (e.dir === -1) ctx.scale(-1, 1);
      ctx.drawImage(e.sprite.frames[this.frameOf(e)], -Math.round(w / 2), 0, w, h);
      ctx.restore();
      if (e.pet && e.info.eq?.pet) {
        const pet = renderPet(e.info.eq.pet);
        if (pet) {
          const pw = (PET_W + 2) * s;
          const ph = (PET_H + 2) * s;
          const fly = pet.fly ? 18 + Math.sin(now / 260 + e.enterAt) * 5 : 0;
          ctx.save();
          ctx.translate(Math.round(e.pet.x), Math.round(baseY - ph - e.pet.hop - fly));
          // o pet olha para onde o dono olha
          if (e.dir === -1) ctx.scale(-1, 1);
          ctx.drawImage(pet.frame, -Math.round(pw / 2), 0, pw, ph);
          ctx.restore();
        }
      }
      for (const p of e.parts) this.drawParticle(p);
    }

    // nomes empilhados para não encavalar
    const fs = 9 + s * 2;
    const lineH = fs + 4;
    const placed: { l: number; x0: number; x1: number }[] = [];
    if (this.cfg.names) {
      ctx.font = `${fs}px ${NAME_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineJoin = 'round';
      const byX = [...ents].sort((a, b) => a.x - b.x);
      for (const e of byX) {
        const label = e.info.name.toUpperCase();
        const tw = ctx.measureText(label).width + 8;
        const x0 = e.x - tw / 2;
        const x1 = e.x + tw / 2;
        const free = (l: number) => !placed.some((p) => p.l === l && p.x1 > x0 && p.x0 < x1);
        let l = free(e.level) ? e.level : 0;
        while (!free(l) && l < 6) l++;
        e.level = l;
        placed.push({ l, x0, x1 });
        // todas as linhas de nome alinhadas (o nível só sobe), acompanhando o pulo
        const y = Math.round(H - 12 - h - e.hop - l * lineH);
        ctx.globalAlpha = e.alpha * this.hideFade;
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#000';
        ctx.strokeText(label, e.x, y);
        const nameItem = e.info.eq?.name;
        if (nameItem === 'nome-arco-iris') {
          const grad = ctx.createLinearGradient(x0, 0, x1, 0);
          const shift = (now / 1200) % 1;
          RAINBOW.forEach((c, i) => grad.addColorStop((i / RAINBOW.length + shift) % 1, c));
          ctx.fillStyle = grad;
        } else
          ctx.fillStyle =
            (nameItem && SHOP_ITEMS.find((i) => i.id === nameItem)?.color) ||
            (e.info.sub && this.cfg.crownSubs ? '#ffd54a' : e.info.mod ? '#8dffb0' : e.info.lurker ? '#c9cede' : '#ffffff');
        ctx.fillText(label, e.x, y);
        (e as Ent & { nameY?: number }).nameY = y - fs;
      }
    }

    // balões (os mais novos por cima)
    if (this.cfg.bubbles) {
      const withBubble = ents.filter((e) => e.bubble).sort((a, b) => a.bubble!.born - b.bubble!.born);
      ctx.font = BUBBLE_FONT;
      ctx.textAlign = 'left';
      const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
      const layout: { b: Bubble; bx: number; by: number; bw: number; bh: number; tx: number; anchor: number; alpha: number }[] = [];
      for (const e of withBubble) {
        const b = e.bubble!;
        const kind = e.sprite.look.kind;
        const headroom = kind === 'slime' ? h * 0.5 : kind === 'ghost' ? h * 0.2 + 8 : 0;
        const anchor = this.cfg.names ? ((e as Ent & { nameY?: number }).nameY ?? 0) - 6 : Math.round(H - 6 - e.depth - h - e.hop + headroom - 8);
        const pad = 10;
        const bw = Math.ceil(b.w + pad * 2);
        const bh = b.lines.length * 21 + pad * 2 - 4;
        const bx = Math.round(Math.max(6, Math.min(this.canvas.width - bw - 6, e.x - bw / 2)));
        let by = Math.round(anchor - bh - 8);
        // não encavala com os balões que já estão na tela: sobe por cima deles
        for (let tries = 0; tries < 8; tries++) {
          const hit = boxes.find((o) => o.x1 + 6 > bx && o.x0 - 6 < bx + bw && o.y1 + 14 > by && o.y0 - 6 < by + bh);
          if (!hit) break;
          by = hit.y0 - bh - 16;
        }
        by = Math.max(4, by);
        boxes.push({ x0: bx, x1: bx + bw, y0: by, y1: by + bh });
        const life = Math.min((now - b.born) / 160, 1, (b.until + 300 - now) / 300);
        const tx = Math.round(Math.max(bx + 10, Math.min(bx + bw - 10, e.x)));
        layout.push({ b, bx, by, bw, bh, tx, anchor, alpha: Math.max(0, life) * e.alpha * this.hideFade });
      }
      // primeiro as linhas (de quem subiu), depois os balões: nenhuma linha passa por cima de texto
      for (const L of layout) {
        if (L.anchor - (L.by + L.bh) <= 20) continue;
        ctx.globalAlpha = L.alpha;
        ctx.fillStyle = '#0d0a12';
        ctx.fillRect(L.tx - 2, L.by + L.bh + 8, 4, L.anchor - (L.by + L.bh) - 10);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(L.tx - 1, L.by + L.bh + 8, 2, L.anchor - (L.by + L.bh) - 10);
      }
      for (const L of layout) {
        const { bx, by, bw, bh, tx } = L;
        ctx.globalAlpha = L.alpha;
        // caixa com borda de pixel
        ctx.fillStyle = '#0d0a12';
        ctx.fillRect(bx - 3, by, bw + 6, bh);
        ctx.fillRect(bx, by - 3, bw, bh + 6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx, by, bw, bh);
        // rabinho apontando para o personagem
        ctx.fillStyle = '#0d0a12';
        ctx.fillRect(tx - 6, by + bh, 12, 6);
        ctx.fillRect(tx - 3, by + bh + 6, 6, 5);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(tx - 3, by + bh - 1, 6, 5);
        ctx.fillRect(tx - 1, by + bh + 4, 2, 3);
        ctx.fillStyle = '#16121c';
        L.b.lines.forEach((line, i) => ctx.fillText(line, bx + 10, by + 24 + i * 21));
      }
    }
    ctx.globalAlpha = 1;
  }
}
