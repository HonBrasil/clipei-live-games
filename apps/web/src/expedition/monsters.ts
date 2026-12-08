import type { ExpeditionBiomeId, ExpeditionMonsterId } from '@clipei/shared';

/**
 * Monstros da Expedição: pixel art original da Clipei. Cada forma ganha a
 * paleta da região (floresta, caverna, deserto, gelo, vulcão, castelo).
 * Letras: H corpo, D sombra, L brilho, A detalhe, E olho, W branco/osso, M boca.
 */
const SHAPES: Record<ExpeditionMonsterId, string[]> = {
  gosma: [
    '..............',
    '.....HHHH.....',
    '...HHLLHHHH...',
    '..HHLHHHHHHH..',
    '..HHHHHHHHHH..',
    '.HHHWEHHHWEHH.',
    '.HHHEEHHHEEHH.',
    '.HHHHHHHHHHHH.',
    'HHHHHMMMMHHHHH',
    'HHHHHHHHHHHHHH',
    'DHHHHHHHHHHHHD',
    '.DDDDDDDDDDDD.',
  ],
  morcego: [
    '..............',
    'D............D',
    'DD..H....H..DD',
    'DDD.HH..HH.DDD',
    'DDDDHHHHHHDDDD',
    'DDDHHWHHWHHDDD',
    '.DDHHEHHEHHDD.',
    '..D.HHHHHH.D..',
    '.....HMMH.....',
    '......HH......',
    '..............',
    '..............',
  ],
  cogumelo: [
    '....AAAAAA....',
    '..AAWAAAAWAA..',
    '.AAAAAAAWAAAA.',
    'AAWAAAAAAAAAWA',
    'AAAAAAWAAAAAAA',
    '.DDDDDDDDDDDD.',
    '....HHHHHH....',
    '....HEHHEH....',
    '....HHHHHH....',
    '....HMMMMH....',
    '...HHHHHHHH...',
    '...DD....DD...',
  ],
  lobo: [
    '..............',
    '..H.H.........',
    '..HHHH........',
    '.HHEHHH.......',
    'HHHHHHHHH.....',
    'MWHHHHHHHHHHH.',
    '..HHHHHHHHHHHH',
    '...HHHHHHHHHHH',
    '...HHHHHHHHHH.',
    '...HH.HH.HH.HH',
    '...HH.HH.HH.HH',
    '...DD.DD.DD.DD',
  ],
  esqueleto: [
    '.....WWWW.....',
    '....WWWWWW....',
    '....WEWWEW....',
    '....WWWWWW....',
    '.....WMMW.....',
    '......WW......',
    '....WWWWWW....',
    '..AW.WWWW.W...',
    '..A..WWWW.W...',
    '..A..WWWW.....',
    '.....W..W.....',
    '....WW..WW....',
  ],
  olho: [
    '.....DDDD.....',
    '...DDHHHHDD...',
    '..DHHWWWWHHD..',
    '.DHHWWWWWWHHD.',
    '.DHWWWEEWWWHD.',
    '.DHWWWEEWWWHD.',
    '.DHHWWWWWWHHD.',
    '..DHHWWWWHHD..',
    '...DDHHHHDD...',
    '..D..D..D..D..',
    '.D..D....D..D.',
    '..............',
  ],
};

type Pal = { H: string; D: string; L: string; A: string; W: string };
const BIOME_PAL: Record<ExpeditionBiomeId, Pal> = {
  floresta: { H: '#5bd16a', D: '#2e7d3a', L: '#c4ffcb', A: '#e63946', W: '#f1efe6' },
  caverna: { H: '#8d7bd6', D: '#4b3c8f', L: '#ded6ff', A: '#4cc9f0', W: '#e6e1f5' },
  deserto: { H: '#e0b25a', D: '#9a6a2a', L: '#ffe7a8', A: '#ff7b54', W: '#f6ecd6' },
  gelo: { H: '#7fd4f5', D: '#3a86b8', L: '#ecfcff', A: '#b9f3ff', W: '#f2fbff' },
  vulcao: { H: '#ff6b3d', D: '#a02a14', L: '#ffc29b', A: '#ffd23f', W: '#ffe2c9' },
  castelo: { H: '#9a8fb3', D: '#4b4363', L: '#e1daf0', A: '#c77dff', W: '#dcd6e8' },
};
const OUTLINE = '#120c18';

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('')}`;
}

function draw(rows: string[], colors: Record<string, string>, flash: boolean): HTMLCanvasElement {
  const h = rows.length;
  const w = rows[0].length;
  const at = (x: number, y: number) => (y >= 0 && y < h && x >= 0 && x < w && rows[y][x] !== '.' ? rows[y][x] : null);
  const cv = document.createElement('canvas');
  cv.width = w + 2;
  cv.height = h + 2;
  const ctx = cv.getContext('2d')!;
  for (let y = -1; y <= h; y++)
    for (let x = -1; x <= w; x++) {
      const ch = at(x, y);
      let col: string | null = null;
      if (ch) {
        col = colors[ch] ?? '#ff00ff';
        if (ch !== 'E' && ch !== 'M') {
          if (!at(x - 1, y)) col = shade(col, -0.18);
          else if (!at(x, y - 1)) col = shade(col, 0.16);
        }
        if (flash) col = '#ffffff';
      } else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) col = flash ? '#ffffff' : OUTLINE;
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x + 1, y + 1, 1, 1);
    }
  return cv;
}

const cache = new Map<string, HTMLCanvasElement>();
/** Sprite 16×14 (com contorno) do monstro na paleta da região. */
export function monsterSprite(id: ExpeditionMonsterId, biome: ExpeditionBiomeId, flash = false) {
  const key = `${id}:${biome}:${flash}`;
  let cv = cache.get(key);
  if (!cv) {
    const pal = BIOME_PAL[biome] ?? BIOME_PAL.floresta;
    cv = draw(SHAPES[id] ?? SHAPES.gosma, { ...pal, E: '#1a1220', M: '#3a0d12' }, flash);
    cache.set(key, cv);
  }
  return cv;
}

/** Monstros que flutuam (balançam no ar). */
export const FLYING = new Set<ExpeditionMonsterId>(['morcego', 'olho']);

// ─── Cenário de cada região ────────────────────────────────

export interface BiomeLook {
  /** faixa do fundo (de cima para baixo) */
  sky: [string, string];
  ground: string;
  groundDark: string;
  groundTop: string;
  decor: string;
  decorLight: string;
  /** brilho/partícula no ar */
  mote: string | null;
}

export const BIOME_LOOK: Record<ExpeditionBiomeId, BiomeLook> = {
  floresta: { sky: ['rgba(18,40,26,0)', 'rgba(12,30,18,0.78)'], ground: '#3f7d3a', groundDark: '#2a5527', groundTop: '#7bd66a', decor: '#163a22', decorLight: '#24573a', mote: '#d9ff9c' },
  caverna: { sky: ['rgba(20,16,36,0)', 'rgba(16,12,30,0.82)'], ground: '#4a4458', groundDark: '#2f2b3a', groundTop: '#7c7394', decor: '#1f1a33', decorLight: '#6b4fd1', mote: '#9e8cff' },
  deserto: { sky: ['rgba(60,36,12,0)', 'rgba(52,32,12,0.74)'], ground: '#c99a52', groundDark: '#93682e', groundTop: '#f0cf8a', decor: '#6b4a1f', decorLight: '#3f7d3a', mote: null },
  gelo: { sky: ['rgba(14,34,52,0)', 'rgba(12,30,48,0.78)'], ground: '#cfe9f5', groundDark: '#8fbad0', groundTop: '#ffffff', decor: '#2c5674', decorLight: '#e8f8ff', mote: '#ffffff' },
  vulcao: { sky: ['rgba(48,12,6,0)', 'rgba(40,10,6,0.82)'], ground: '#4a2219', groundDark: '#2b120d', groundTop: '#ff6b3d', decor: '#1f0a06', decorLight: '#ff9f1c', mote: '#ffb347' },
  castelo: { sky: ['rgba(22,18,34,0)', 'rgba(18,14,28,0.84)'], ground: '#3b3650', groundDark: '#262236', groundTop: '#6d6488', decor: '#15121f', decorLight: '#ffb347', mote: '#c77dff' },
};

function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const decorCache = new Map<string, HTMLCanvasElement>();
/**
 * Silhuetas do fundo (árvores, cristais, cactos, picos, rochas, torres),
 * desenhadas em blocos de pixel numa faixa que repete na horizontal.
 */
export function biomeDecor(biome: ExpeditionBiomeId, height: number, px: number) {
  const key = `${biome}:${height}:${px}`;
  const hit = decorCache.get(key);
  if (hit) return hit;
  const W = 960;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = height;
  const ctx = cv.getContext('2d')!;
  const look = BIOME_LOOK[biome];
  const r = rng(biome.length * 977 + height);
  const block = (x: number, y: number, w: number, h: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x / px) * px, Math.round(y / px) * px, Math.max(px, Math.round(w / px) * px), Math.max(px, Math.round(h / px) * px));
  };
  const base = height;
  for (let x = 0; x < W; ) {
    const s = 0.6 + r() * 0.6;
    if (biome === 'floresta' || biome === 'gelo') {
      // pinheiro em degraus
      const h = (40 + r() * 40) * s * (px / 3);
      const w = h * 0.55;
      for (let i = 0; i < 5; i++) {
        const t = i / 5;
        block(x + (w * t) / 2, base - h + h * t, w * (1 - t * 0.2) - (w * t) / 1, (h / 5) * 1.1, look.decor);
      }
      block(x + w / 2 - px, base - h * 0.25, px * 2, h * 0.25, look.decor);
      if (biome === 'gelo') block(x + w * 0.25, base - h + px, w * 0.5, px, look.decorLight);
      x += w + 18 + r() * 60;
    } else if (biome === 'caverna') {
      // aglomerados de cristal sobre rochas
      const h = (34 + r() * 46) * s * (px / 3);
      const rw = h * 1.1;
      block(x - rw * 0.2, base - h * 0.35, rw, h * 0.35, look.decor);
      for (let i = 0; i < 3; i++) {
        const ch = h * (0.55 + i * 0.22 - (i === 2 ? 0.35 : 0));
        const cx = x + i * px * 4;
        for (let j = 0; j < ch; j += px) {
          const half = Math.max(px, Math.round(((1 - j / ch) * px * 4) / px) * px);
          block(cx + px * 2 - half / 2, base - h * 0.3 - j, half, px, j > ch * 0.7 ? look.decorLight : look.decor);
        }
        block(cx + px * 2, base - h * 0.3 - ch * 0.8, px, ch * 0.5, look.decorLight);
      }
      x += rw + 40 + r() * 90;
    } else if (biome === 'deserto') {
      // cacto e dunas
      const h = (34 + r() * 30) * s * (px / 3);
      block(x, base - h, px * 3, h, look.decorLight);
      block(x - px * 3, base - h * 0.65, px * 3, px * 2, look.decorLight);
      block(x - px * 3, base - h * 0.85, px * 2, h * 0.25, look.decorLight);
      block(x + px * 3, base - h * 0.5, px * 3, px * 2, look.decorLight);
      block(x + px * 4, base - h * 0.75, px * 2, h * 0.27, look.decorLight);
      block(x + 40, base - 10, 120 * s, 10, look.decor);
      x += 120 + r() * 140;
    } else if (biome === 'vulcao') {
      // rochas com brasa
      const h = (24 + r() * 40) * s * (px / 3);
      const w = h * (0.8 + r() * 0.6);
      block(x, base - h, w, h, look.decor);
      block(x + w * 0.2, base - h - px * 2, w * 0.5, px * 2, look.decor);
      if (r() < 0.6) block(x + w * 0.4, base - h * 0.6, px, h * 0.6, look.decorLight);
      x += w + 30 + r() * 80;
    } else {
      // torres e tochas
      const h = (50 + r() * 40) * s * (px / 3);
      const w = 26 * (px / 3);
      block(x, base - h, w, h, look.decor);
      for (let i = 0; i < w; i += px * 3) block(x + i, base - h - px * 2, px * 2, px * 2, look.decor);
      block(x + w / 2 - px / 2, base - h * 0.6, px, px * 2, look.decorLight);
      x += w + 50 + r() * 90;
    }
  }
  decorCache.set(key, cv);
  return cv;
}
