/**
 * Gerador de personagens em pixel art (todos originais).
 *
 * Cada personagem nasce de uma seed (plataforma + id do espectador + variante):
 * a mesma pessoa sempre volta com o mesmo visual. O desenho é montado em camadas
 * de "moldes" de texto 16×22 (cada letra é uma cor da paleta), depois ganha
 * sombra do lado de trás, brilho no topo e contorno escuro de 1 px.
 */
import { AVATAR_CLASSES, SHOP_ITEMS, type AvatarClassId, type AvatarEquip } from '@clipei/shared';

export const GRID_W = 16;
export const GRID_H = 22;
/** Tamanho do quadro com o contorno. */
export const SPRITE_W = GRID_W + 2;
export const SPRITE_H = GRID_H + 2;

type Rows = Record<number, string>;
type Grid = (string | null)[][];

// ─── Moldes ────────────────────────────────────────────────
// S pele · E olho · X detalhe escuro · H cabelo · T roupa · U detalhe da roupa
// P calça · B bota · C chapéu · K enfeite (ouro/metal) · M lâmina · D madeira
// G gema/brilho · R capa · L luz (reflexo) · W branco

const HEAD: Rows = {
  4: '.....SSSSSS.....',
  5: '....SSSSSSSS....',
  6: '....SSSSSSSS....',
  7: '....SSSSESES....',
  8: '....SSSSESES....',
  9: '....SSSSSSSS....',
  10: '.....SSSSSS.....',
};
const BLINK: Rows = { 7: '....SSSSSSSS....', 8: '....SSSSESES....' };
const TORSO: Rows = {
  11: '.....TTTTTT.....',
  12: '....TTTTTTTT....',
  13: '....TTTTTTTT....',
  14: '....TTTTTTTT....',
  15: '....STTTTTTS....',
  16: '.....PPPPPP.....',
};
const LEGS: Record<'n' | 'a' | 'b' | 'j', Rows> = {
  n: { 17: '.....PP..PP.....', 18: '.....PP..PP.....', 19: '.....PP..PP.....', 20: '.....BB..BB.....', 21: '.....BBB.BBB....' },
  a: { 17: '.....PP..PP.....', 18: '....PP....PP....', 19: '....PP....PP....', 20: '....BB....BB....', 21: '....BBB...BBB...' },
  b: { 17: '.....PP.PP......', 18: '.....PP.PP......', 19: '.....PP.BBB.....', 20: '.....BB.........', 21: '.....BBB........' },
  j: { 17: '....PP....PP....', 18: '....BB....BB....', 19: '...BBB...BBB....' },
};
const ROBE: Record<'n' | 'a' | 'b' | 'j', Rows> = {
  n: { 16: '.....TTTTTT.....', 17: '.....TTTTTT.....', 18: '....TTTTTTTT....', 19: '....TTTTTTTT....', 20: '....TUUUUUUT....', 21: '.....BB..BB.....' },
  a: { 16: '.....TTTTTT.....', 17: '.....TTTTTT.....', 18: '....TTTTTTTT....', 19: '...TTTTTTTTTT...', 20: '...TUUUUUUUUT...', 21: '...BB......BB...' },
  b: { 16: '.....TTTTTT.....', 17: '.....TTTTTT.....', 18: '....TTTTTTTT....', 19: '....TTTTTTTT....', 20: '....TUUUUUUT....', 21: '......BB........' },
  j: { 16: '.....TTTTTT.....', 17: '....TTTTTTTT....', 18: '....TUUUUUUT....', 19: '.....BB..BB.....' },
};

const HAIR: Record<string, Rows> = {
  curto: { 3: '.....HHHHHH.....', 4: '....HHHHHHHH....', 5: '...HHHHHHHHHH...', 6: '...HHHHH........', 7: '...HHHH.........', 8: '....HH..........' },
  espetado: {
    0: '......H...H.....',
    1: '.....HH..HH..H..',
    2: '...H.HHHHHHHHH..',
    3: '...HHHHHHHHHHH..',
    4: '..HHHHHHHHHHHH..',
    5: '..HHHHHHHHHHHHH.',
    6: '..HHHHH.....H...',
    7: '...HHHH.........',
    8: '...HH...........',
  },
  longo: {
    3: '.....HHHHHH.....',
    4: '....HHHHHHHH....',
    5: '...HHHHHHHHHH...',
    6: '...HHHHH........',
    7: '...HHHH.........',
    8: '...HHHH.........',
    9: '...HHH..........',
    10: '...HHH..........',
    11: '...HHH..........',
    12: '...HH...........',
    13: '...HH...........',
  },
  rabo: {
    3: '.....HHHHHH.....',
    4: '..HHHHHHHHHH....',
    5: '.HHHHHHHHHHHH...',
    6: '.HHHHHHH........',
    7: 'HH.HHHH.........',
    8: 'HH..HH..........',
    9: 'H...............',
  },
  moicano: { 0: '.......HH.......', 1: '......HHHH......', 2: '......HHHH......', 3: '.....HHHHHH.....', 4: '.....HHHHH......' },
  careca: {},
  chanel: {
    3: '.....HHHHHH.....',
    4: '....HHHHHHHH....',
    5: '...HHHHHHHHHH...',
    6: '...HHHHHHH.HH...',
    7: '...HHHH.....H...',
    8: '...HHHH.....H...',
    9: '...HHHH.........',
    10: '....HH..........',
  },
  black: {
    0: '.....HHHHHH.....',
    1: '...HHHHHHHHHH...',
    2: '..HHHHHHHHHHHH..',
    3: '..HHHHHHHHHHHH..',
    4: '..HHHHHHHHHHHHH.',
    5: '..HHHHHHHHHHHH..',
    6: '..HHHHHH....HH..',
    7: '..HHHHH.........',
    8: '...HHH..........',
  },
  coques: {
    1: '...HHH....HHH...',
    2: '...HHH....HHH...',
    3: '....HHHHHHHH....',
    4: '....HHHHHHHH....',
    5: '...HHHHHHHHHH...',
    6: '...HHHHH........',
    7: '...HHHH.........',
  },
  franja: { 3: '....HHHHHHH.....', 4: '...HHHHHHHHHHH..', 5: '...HHHHHHHHHHHH.', 6: '...HHHH...HH....', 7: '...HHH..........' },
};
const HAIR_IDS = Object.keys(HAIR);

const HAT: Record<string, Rows> = {
  bone: { 2: '.....CCCCCC.....', 3: '....CCCCCCCC....', 4: '....CCCCCCCCCCC.' },
  gorro: { 1: '.......K........', 2: '.....CCCCCC.....', 3: '....CCCCCCCC....', 4: '....KKKKKKKK....' },
  faixa: { 5: '...CCCCCCCCCC...', 6: '.CC.............', 7: 'C...............' },
  bandana: { 3: '.....CCCCCC.....', 4: '....CCCCCCCC....', 5: '...CCCCKCCCCC...', 6: '..CC............', 7: '.C..............' },
  chifres: { 1: '...K........K...', 2: '...KK......KK...', 3: '....K......K....' },
  fones: { 2: '.....KKKKKK.....', 3: '....K......K....', 6: '....CC..........', 7: '....CC..........', 8: '....CC..........' },
  mago: {
    0: '...CC...........',
    1: '....CCC.........',
    2: '.....CCCC.......',
    3: '.....CCCCC......',
    4: '....CCCKCCC.....',
    5: '..CCCCCCCCCCCC..',
  },
  elmo: {
    0: '......KK........',
    1: '.....KKKK.......',
    2: '.....CCCCCC.....',
    3: '....CCCCCCCC....',
    4: '....CCCCCCCC....',
    5: '...CCCCCCCCCC...',
    6: '...CCCCCCCCCC...',
    7: '...CCCCCXXXXC...',
    8: '...CCCCCCCCCC...',
    9: '....CCCCCCCC....',
  },
  pirata: { 2: '.....CCCCC......', 3: '...CCCCCCCCC....', 4: '..CCCCWCCCCCC...' },
  capuz: {
    2: '.....CCCCCC.....',
    3: '....CCCCCCCC....',
    4: '...CCCCCCCCCC...',
    5: '...CCCCCCCCCC...',
    6: '...CCCCCCCCCC...',
    7: '...CCCC.........',
    8: '...CCCC.........',
    9: '...CCCCCCCCCC...',
    10: '....CCCCCCCC....',
  },
  cogumelo: {
    0: '.....CCCCCC.....',
    1: '...CCWCCCCWCC...',
    2: '..CCCCCCCWCCCC..',
    3: '..CWCCCCCCCCWC..',
    4: '.CCCCCCCCCCCCCC.',
    5: '.CCCCCCCCCCCCCC.',
  },
  antena: { 0: '........G.......', 1: '........K.......', 2: '........K.......', 3: '.......KKK......' },
  coroa: { 1: '....K.K.K.K.....', 2: '....KKKKKKK.....', 3: '....KGKKKGK.....' },
  cartola: { 0: '.....CCCCC......', 1: '.....CCCCC......', 2: '.....CCCCC......', 3: '.....KKKKK......', 4: '...CCCCCCCCC....' },
  cowboy: { 2: '......CCCC......', 3: '..C..CKKKC...C..', 4: '..CCCCCCCCCCCC..' },
  viking: { 0: '..W.........W...', 1: '..WW.CCCCC.WW...', 2: '...WCCCCCCCW....', 3: '....CCCCCCCC....', 4: '....KKKKKKKK....' },
  natal: { 0: '..W.............', 1: '..CC............', 2: '...CCCC.........', 3: '....CCCCCC......', 4: '...WWWWWWWWW....' },
  aureola: { 0: '....KKKKKK......', 1: '...K......K.....', 2: '....KKKKKK......' },
  tiara: { 3: '.......KGK......', 4: '....KKKKKKK.....' },
};
/** Item da loja → molde de chapéu (e cores fixas do item). */
const SHOP_HAT: Record<string, { hat: string; colors?: Record<string, string> }> = {
  bone: { hat: 'bone' },
  gorro: { hat: 'gorro' },
  fones: { hat: 'fones', colors: { K: '#3a3a48' } },
  cowboy: { hat: 'cowboy', colors: { K: '#3d2b1f' } },
  cartola: { hat: 'cartola', colors: { K: '#d62828' } },
  'chapeu-pirata': { hat: 'pirata' },
  'gorro-natal': { hat: 'natal', colors: { W: '#ffffff' } },
  chifres: { hat: 'chifres', colors: { K: '#fff1d6' } },
  'chapeu-mago': { hat: 'mago', colors: { K: '#ffcc33' } },
  viking: { hat: 'viking', colors: { W: '#f4efe1', K: '#8a5a33' } },
  tiara: { hat: 'tiara', colors: { K: '#ffcc33', G: '#ff4d6d' } },
  aureola: { hat: 'aureola', colors: { K: '#ffe066' } },
};
const CAT_EARS: Rows = { 1: '....H.....H.....', 2: '...HHH...HHH....', 3: '...HHH...HHH....' };
const BUNNY_EARS: Rows = { 0: '....HH.HH.......', 1: '....HH.HH.......', 2: '....HGHHG.......', 3: '....HHHHH.......' };

const OUTFIT: Record<string, Rows> = {
  liso: {},
  jaqueta: { 12: '.......UU.......', 13: '.......UU.......', 14: '.......UU.......', 15: '.......UU.......' },
  listras: { 12: '....UUUUUUUU....', 14: '....UUUUUUUU....' },
  cinto: { 16: '.....KKKGKK.....' },
  macacao: { 11: '......P..P......', 12: '......P..P......', 13: '.....PPPPPP.....', 14: '.....PPPPPP.....', 15: '.....PPPPPP.....' },
  cachecol: { 11: '.....RRRRRR.....', 12: '...RR...........', 13: '...R............' },
  armadura: { 12: '.....KKKKKK.....', 13: '......KKKK......', 16: '.....KKKKKK.....' },
};

const CAPE: Rows = {
  11: '...R............',
  12: '..RR............',
  13: '..RR............',
  14: '..RRR...........',
  15: '..RRR...........',
  16: '.RRRR...........',
  17: '.RRR............',
  18: '.RRR............',
};
const TAIL_CAT: Rows = { 13: '..H.............', 14: '.HH.............', 15: '.H..............', 16: '.H..............' };
const TAIL_DEVIL: Rows = { 15: '...D............', 16: '..D.............', 17: '.DD.............', 18: 'DDD.............' };

const ITEM: Record<string, Rows> = {
  nada: {},
  espada: {
    7: '............M...',
    8: '............M...',
    9: '............M...',
    10: '............M...',
    11: '............M...',
    12: '............M...',
    13: '...........KKK..',
    14: '............D...',
  },
  cajado: {
    4: '...........GG...',
    5: '...........GG...',
    6: '............D...',
    7: '............D...',
    8: '............D...',
    9: '............D...',
    10: '............D...',
    11: '............D...',
    12: '............D...',
    13: '............D...',
    14: '............D...',
    16: '............D...',
    17: '............D...',
    18: '............D...',
    19: '............D...',
    20: '............D...',
  },
  escudo: { 12: '..........KKK...', 13: '..........KGK...', 14: '..........KKK...', 15: '...........K....' },
  martelo: { 9: '..........MMM...', 10: '..........MMM...', 11: '...........D....', 12: '...........D....', 13: '...........D....', 14: '...........D....' },
  varinha: { 11: '.............G..', 12: '............D...', 13: '............D...', 14: '...........D....' },
  lanterna: { 14: '............K...', 15: '...........KGK..', 16: '...........KGK..', 17: '............K...' },
  microfone: { 11: '............XX..', 12: '............XX..', 13: '............K...', 14: '............K...' },
  bandeira: {
    5: '............DFFF',
    6: '............DFWF',
    7: '............DFFF',
    8: '............D...',
    9: '............D...',
    10: '............D...',
    11: '............D...',
    12: '............D...',
    13: '............D...',
    14: '............D...',
  },
};

const BEARD: Rows = { 9: '........HHHH....', 10: '.....HHHHHHH....', 11: '......HHHHH.....', 12: '.......HHH......' };
const PATCH: Rows = { 6: '....X...........', 7: '.....X..XX......', 8: '........XX......' };
const VISOR: Rows = { 7: '....SSSGGGGS....', 8: '....SSSGGGGS....' };
const BIG_EYES: Rows = { 7: '....SSSEESEE....', 8: '....SSSEESEE....' };
const SOCKETS: Rows = { 7: '....SSSXXSXX....', 8: '....SSSXXSXX....', 10: '.....SXSXSX.....' };
const RIBS: Rows = { 12: '....TXTXTXTT....', 13: '....TXTXTXTT....', 14: '....TTTTTTTT....' };
const FANGS: Rows = { 10: '.........W.W....' };
const WHISKERS: Rows = { 9: '..........X.X...' };
const MOUTH: Rows = { 9: '.........XX.....' };

const SLIME: Record<'n' | 's', Rows> = {
  n: {
    12: '......TTTT......',
    13: '....TTTTTTTT....',
    14: '...TLLTTTTTTT...',
    15: '..TTLTTTTTTTTT..',
    16: '..TTTTTTETTETT..',
    17: '..TTTTTTETTETT..',
    18: '..TTTTTTTTTTTT..',
    19: '..TTTTTTTTTTTT..',
    20: '..TTTTTTTTTTTT..',
    21: '...TTTTTTTTTT...',
  },
  s: {
    14: '......TTTT......',
    15: '...TTLLTTTTTT...',
    16: '..TTLTTTTTTTTT..',
    17: '.TTTTTTTETTETTT.',
    18: '.TTTTTTTETTETTT.',
    19: '.TTTTTTTTTTTTTT.',
    20: '.TTTTTTTTTTTTTT.',
    21: '..TTTTTTTTTTTT..',
  },
};
const GHOST: Record<'n' | 's', Rows> = {
  n: {
    5: '.....TTTTTT.....',
    6: '....TTTTTTTT....',
    7: '...TLLTTTTTTT...',
    8: '...TLTTTETTET...',
    9: '...TTTTTETTET...',
    10: '...TTTTTTTXTT...',
    11: '..TTTTTTTTTTTT..',
    12: '..TTTTTTTTTTTT..',
    13: '...TTTTTTTTTT...',
    14: '...TTTTTTTTTT...',
    15: '...TTTTTTTTTT...',
    16: '...TTTTTTTTTT...',
    17: '...TTTTTTTTTT...',
    18: '...TT.TTT.TTT...',
    19: '...T...T...T....',
  },
  s: {
    5: '.....TTTTTT.....',
    6: '....TTTTTTTT....',
    7: '...TLLTTTTTTT...',
    8: '...TLTTTETTET...',
    9: '...TTTTTETTET...',
    10: '...TTTTTTTXTT...',
    11: '..TTTTTTTTTTTT..',
    12: '..TTTTTTTTTTTT..',
    13: '...TTTTTTTTTT...',
    14: '...TTTTTTTTTT...',
    15: '...TTTTTTTTTT...',
    16: '...TTTTTTTTTT...',
    17: '...TTTTTTTTTT...',
    18: '...TTT.TTT.TT...',
    19: '....T...T...T...',
  },
};

// ─── Paletas ───────────────────────────────────────────────

const SKIN = ['#ffe0bd', '#ffcd94', '#eac086', '#d4a373', '#b07a4a', '#8d5524', '#6b3e1f'];
const HAIR_C = ['#2b1d14', '#4a2c17', '#7a4a24', '#c8913b', '#f2d16b', '#ececec', '#e04848', '#ff8a3d', '#3b6ee8', '#33c27a', '#b04de0', '#ff6fb5', '#1c1c24'];
const CLOTH = ['#e63946', '#f4a261', '#e9c46a', '#2a9d8f', '#264653', '#4361ee', '#7209b7', '#f72585', '#06d6a0', '#118ab2', '#ef476f', '#8d99ae', '#f1f1f1', '#2d2d38', '#9c6644', '#52b788', '#ffb703', '#fb8500'];
const PANTS = ['#2b2d42', '#3a3f58', '#4a4e69', '#22333b', '#5e503f', '#1d3557', '#6c584c', '#3d405b'];
const BOOTS = ['#3d2b1f', '#1f1f24', '#5c4033', '#7a1f1f', '#2e3a59', '#4b3832'];
const GEMS = ['#3ee0ff', '#ff4d6d', '#7dff6a', '#c77dff', '#ffd166'];
const SLIME_C = ['#5ee06a', '#4cc9f0', '#ff70a6', '#ffd166', '#b388ff', '#ff8c42'];
const GHOST_C = ['#f4f1ff', '#d8f3ff', '#e9ddff', '#d6ffe9'];
const METAL = ['#b8c4d6', '#9aa5b8', '#c9ccd5', '#8fa3bf'];
const FANTASY_SKIN = { alien: ['#7bd88f', '#a78bfa', '#5eead4', '#f9a8d4'], demonio: ['#ef5350', '#e57373', '#c62828'], vampiro: ['#f3eef5', '#e9e4f0'] };

export const OUTLINE = '#120c18';

// ─── Sorteio determinístico ────────────────────────────────

export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed >>> 0 || 1;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    pick: <T,>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)],
    chance: (p: number) => next() < p,
  };
}

// ─── Visual ────────────────────────────────────────────────

export type AvatarKind = 'human' | 'slime' | 'ghost';

export interface AvatarLook {
  cls: AvatarClassId;
  kind: AvatarKind;
  colors: Record<string, string>;
  hair: string | null;
  hat: string | null;
  outfit: string;
  item: string;
  robe: boolean;
  cape: boolean;
  extras: Rows[];
  under: Rows[];
}

const CLASS_WEIGHT: Partial<Record<AvatarClassId, number>> = { aventureiro: 5, cavaleiro: 2, mago: 2, ninja: 2, pirata: 1.5, slime: 1.2, fantasma: 1.2 };

/** Monta o visual a partir da seed. `cls` força uma classe (!avatar mago). */
export function makeLook(seed: number, opts: { cls?: AvatarClassId | null; classes?: readonly AvatarClassId[]; crown?: boolean; eq?: AvatarEquip } = {}): AvatarLook {
  const r = rng(seed);
  const pool = (opts.classes?.length ? opts.classes : AVATAR_CLASSES.map((c) => c.id)) as AvatarClassId[];
  let cls = opts.cls && pool.includes(opts.cls) ? opts.cls : opts.cls ?? null;
  if (!cls) {
    const total = pool.reduce((a, c) => a + (CLASS_WEIGHT[c] ?? 1), 0);
    let roll = r.next() * total;
    cls = pool[pool.length - 1];
    for (const c of pool) {
      roll -= CLASS_WEIGHT[c] ?? 1;
      if (roll <= 0) {
        cls = c;
        break;
      }
    }
  }

  const colors: Record<string, string> = {
    S: r.pick(SKIN),
    E: '#1a1220',
    X: '#2a1d2e',
    H: r.pick(HAIR_C),
    T: r.pick(CLOTH),
    U: r.pick(CLOTH),
    P: r.pick(PANTS),
    B: r.pick(BOOTS),
    C: r.pick(CLOTH),
    K: '#ffcc33',
    M: '#dfe7f2',
    D: '#8a5a33',
    G: r.pick(GEMS),
    R: r.pick(CLOTH),
    L: '#ffffff',
    W: '#ffffff',
  };
  if (colors.U === colors.T) colors.U = '#ffffff';
  const look: AvatarLook = { cls, kind: 'human', colors, hair: r.pick(HAIR_IDS), hat: null, outfit: r.pick(Object.keys(OUTFIT).filter((o) => o !== 'armadura')), item: 'nada', robe: false, cape: false, extras: [], under: [] };
  const hatRoll = r.next();

  switch (cls) {
    case 'aventureiro':
      look.hat = hatRoll < 0.45 ? null : r.pick(['bone', 'gorro', 'faixa', 'bandana', 'fones']);
      look.item = r.chance(0.45) ? r.pick(['espada', 'lanterna', 'varinha', 'martelo']) : 'nada';
      look.cape = r.chance(0.15);
      break;
    case 'cavaleiro':
      look.hat = 'elmo';
      look.hair = null;
      colors.C = r.pick(METAL);
      colors.T = r.pick(METAL);
      colors.K = r.chance(0.5) ? '#ffcc33' : r.pick(['#e63946', '#4361ee', '#52b788']);
      colors.P = '#5b6478';
      look.outfit = 'armadura';
      look.item = r.pick(['espada', 'escudo', 'martelo']);
      look.cape = r.chance(0.6);
      break;
    case 'mago':
      look.hat = 'mago';
      look.robe = true;
      colors.C = colors.T;
      colors.H = r.pick(['#ececec', '#c9c9c9', colors.H]);
      look.item = r.pick(['cajado', 'cajado', 'varinha']);
      if (r.chance(0.6)) look.extras.push(BEARD);
      look.outfit = 'cinto';
      break;
    case 'ninja':
      look.hat = 'capuz';
      look.hair = null;
      colors.C = r.pick(['#1f1f2b', '#2b2d42', '#3c1642', '#14213d', '#6a040f']);
      colors.T = colors.C;
      colors.P = colors.C;
      colors.R = r.pick(['#e63946', '#ffcc33', '#4cc9f0', '#f1f1f1']);
      look.outfit = 'cachecol';
      look.item = r.pick(['espada', 'nada']);
      break;
    case 'pirata':
      look.hat = 'pirata';
      colors.C = r.pick(['#1f1f2b', '#5e3023', '#3a2618']);
      look.outfit = 'listras';
      colors.T = '#f1f1f1';
      colors.U = r.pick(['#e63946', '#1d3557']);
      look.extras.push(PATCH);
      look.item = r.pick(['espada', 'nada']);
      break;
    case 'robo':
      colors.S = r.pick(METAL);
      colors.T = r.pick(METAL);
      colors.P = '#5b6478';
      colors.B = '#3d4455';
      colors.G = r.pick(['#3ee0ff', '#ff4d6d', '#7dff6a']);
      look.hair = null;
      look.hat = 'antena';
      look.extras.push(VISOR);
      look.outfit = r.pick(['liso', 'cinto', 'armadura']);
      break;
    case 'alien':
      colors.S = r.pick(FANTASY_SKIN.alien);
      look.hair = null;
      look.hat = 'antena';
      colors.K = colors.S;
      look.extras.push(BIG_EYES);
      look.item = r.chance(0.3) ? 'varinha' : 'nada';
      break;
    case 'esqueleto':
      colors.S = '#ebe6d6';
      colors.T = '#ebe6d6';
      colors.P = '#d9d2bd';
      colors.B = '#cfc7ae';
      look.hair = null;
      look.hat = r.chance(0.3) ? r.pick(['pirata', 'bone']) : null;
      look.extras.push(SOCKETS, RIBS);
      look.outfit = 'liso';
      look.item = r.chance(0.4) ? 'espada' : 'nada';
      break;
    case 'vampiro':
      colors.S = r.pick(FANTASY_SKIN.vampiro);
      colors.H = '#1c1c24';
      colors.E = '#d62828';
      colors.T = '#1c1c24';
      colors.R = '#9d0208';
      colors.P = '#1c1c24';
      look.hair = 'franja';
      look.cape = true;
      look.outfit = 'jaqueta';
      colors.U = '#f1f1f1';
      look.extras.push(FANGS);
      break;
    case 'demonio':
      colors.S = r.pick(FANTASY_SKIN.demonio);
      colors.K = '#fff1d6';
      colors.D = '#8e1b1b';
      look.hat = 'chifres';
      look.under.push(TAIL_DEVIL);
      break;
    case 'gato':
      look.extras.push(CAT_EARS, WHISKERS);
      look.under.push(TAIL_CAT);
      look.hair = r.pick(['curto', 'chanel', 'franja']);
      break;
    case 'coelho':
      look.extras.push(BUNNY_EARS);
      colors.G = '#ffb3c6';
      look.hair = r.pick(['curto', 'chanel']);
      break;
    case 'cogumelo':
      look.hat = 'cogumelo';
      look.hair = null;
      colors.C = r.pick(['#e63946', '#d62828', '#8e44ad', '#f4a261']);
      colors.S = r.pick(['#ffe8c2', '#f1d7b0']);
      look.outfit = 'macacao';
      break;
    case 'slime':
      look.kind = 'slime';
      colors.T = r.pick(SLIME_C);
      break;
    case 'fantasma':
      look.kind = 'ghost';
      colors.T = r.pick(GHOST_C);
      colors.X = '#3a2e4a';
      break;
  }
  if (look.kind === 'human' && !look.extras.includes(VISOR) && !look.extras.includes(BIG_EYES) && !look.extras.includes(SOCKETS) && r.chance(0.25)) look.extras.push(MOUTH);
  if (opts.crown) look.hat = 'coroa';
  // itens da loja por cima do sorteio
  const eq = opts.eq;
  if (eq?.hat && SHOP_HAT[eq.hat]) {
    const h = SHOP_HAT[eq.hat];
    const item = SHOP_ITEMS.find((i) => i.id === eq.hat);
    look.hat = h.hat;
    if (item?.color) colors.C = item.color;
    Object.assign(colors, h.colors ?? {});
    // capuz/elmo escondiam o cabelo: volta um cabelo curto
    if (!look.hair && look.kind === 'human' && (cls === 'ninja' || cls === 'cavaleiro')) look.hair = 'curto';
  }
  if (eq?.hand && ITEM[eq.hand] && look.kind === 'human') {
    look.item = eq.hand;
    const item = SHOP_ITEMS.find((i) => i.id === eq.hand);
    if (item?.color) colors.F = item.color;
    if (eq.hand === 'cajado') colors.G = '#3ee0ff';
  }
  if (eq?.cape && look.kind === 'human') {
    const item = SHOP_ITEMS.find((i) => i.id === eq.cape);
    look.cape = true;
    if (item?.color) colors.R = item.color;
  }
  colors.F ??= '#2fbf71';
  return look;
}

// ─── Desenho ───────────────────────────────────────────────

function blank(): Grid {
  return Array.from({ length: GRID_H }, () => Array<string | null>(GRID_W).fill(null));
}

function paint(g: Grid, rows: Rows, colors: Record<string, string>, dy = 0) {
  for (const [k, line] of Object.entries(rows)) {
    const y = Number(k) + dy;
    if (y < 0 || y >= GRID_H) continue;
    for (let x = 0; x < GRID_W; x++) {
      const ch = line[x];
      if (!ch || ch === '.') continue;
      g[y][x] = colors[ch] ?? ch;
    }
  }
}

export type FrameId = 'idle' | 'blink' | 'walk0' | 'walk1' | 'walk2' | 'walk3' | 'jump';
export const FRAME_IDS: FrameId[] = ['idle', 'blink', 'walk0', 'walk1', 'walk2', 'walk3', 'jump'];

function buildGrid(look: AvatarLook, frame: FrameId): Grid {
  const g = blank();
  const c = look.colors;
  if (look.kind === 'slime') {
    paint(g, frame === 'walk1' || frame === 'walk3' ? SLIME.s : SLIME.n, c);
    if (look.hat) paint(g, HAT[look.hat], c, look.hat === 'coroa' ? (frame === 'walk1' || frame === 'walk3' ? 11 : 9) : frame === 'walk1' || frame === 'walk3' ? 10 : 8);
    return g;
  }
  if (look.kind === 'ghost') {
    paint(g, frame === 'walk1' || frame === 'walk3' ? GHOST.s : GHOST.n, c);
    if (look.hat) paint(g, HAT[look.hat], c, look.hat === 'coroa' ? 2 : 1);
    return g;
  }
  const legs = frame === 'jump' ? 'j' : frame === 'walk1' ? 'a' : frame === 'walk3' ? 'b' : 'n';
  for (const u of look.under) paint(g, u, c);
  if (look.cape) paint(g, CAPE, c);
  paint(g, HEAD, c);
  if (frame === 'blink') paint(g, BLINK, c);
  paint(g, TORSO, c);
  if (look.robe) paint(g, ROBE[legs], c);
  else paint(g, LEGS[legs], c);
  if (!look.robe || look.outfit !== 'cinto') paint(g, OUTFIT[look.outfit] ?? {}, c);
  for (const e of look.extras) if (e !== BEARD && e !== CAT_EARS && e !== BUNNY_EARS) paint(g, e, c);
  if (look.hair) paint(g, HAIR[look.hair], c);
  if (look.extras.includes(BEARD)) paint(g, BEARD, c);
  if (look.extras.includes(CAT_EARS)) paint(g, CAT_EARS, c);
  if (look.extras.includes(BUNNY_EARS)) paint(g, BUNNY_EARS, c);
  if (look.hat) paint(g, HAT[look.hat], c);
  paint(g, ITEM[look.item] ?? {}, c);
  // a mão da frente fica por cima do cabo
  if (look.item !== 'nada' && look.item !== 'escudo') g[15][11] = c.S;
  return g;
}

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('')}`;
}

/** Sombra do lado de trás, brilho no topo e contorno. */
function finish(g: Grid): Grid {
  const out: Grid = Array.from({ length: SPRITE_H }, () => Array<string | null>(SPRITE_W).fill(null));
  const filled = (x: number, y: number) => y >= 0 && y < GRID_H && x >= 0 && x < GRID_W && g[y][x] !== null;
  for (let y = 0; y < GRID_H; y++)
    for (let x = 0; x < GRID_W; x++) {
      const col = g[y][x];
      if (!col) continue;
      let v = col;
      if (col !== '#1a1220' && col !== OUTLINE) {
        if (!filled(x - 1, y)) v = shade(col, -0.22);
        else if (!filled(x, y - 1)) v = shade(col, 0.18);
      }
      out[y + 1][x + 1] = v;
    }
  for (let y = 0; y < SPRITE_H; y++)
    for (let x = 0; x < SPRITE_W; x++) {
      if (out[y][x]) continue;
      const gx = x - 1;
      const gy = y - 1;
      if (filled(gx - 1, gy) || filled(gx + 1, gy) || filled(gx, gy - 1) || filled(gx, gy + 1)) out[y][x] = OUTLINE;
    }
  return out;
}

export interface AvatarSprite {
  look: AvatarLook;
  frames: Record<FrameId, HTMLCanvasElement>;
}

/** Desenha todos os quadros em canvas 18×24 (1 px por célula). */
export function renderSprite(look: AvatarLook): AvatarSprite {
  const frames = {} as Record<FrameId, HTMLCanvasElement>;
  for (const id of FRAME_IDS) {
    const grid = finish(buildGrid(look, id));
    const cv = document.createElement('canvas');
    cv.width = SPRITE_W;
    cv.height = SPRITE_H;
    const ctx = cv.getContext('2d')!;
    for (let y = 0; y < SPRITE_H; y++)
      for (let x = 0; x < SPRITE_W; x++) {
        const col = grid[y][x];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    frames[id] = cv;
  }
  return { look, frames };
}

// ─── Pets ──────────────────────────────────────────────────

export const PET_W = 10;
export const PET_H = 7;
const PETS: Record<string, { rows: Rows; fly?: boolean; colors?: Record<string, string> }> = {
  gato: { rows: { 0: '......H..H', 1: '......HHHH', 2: '......HEHE', 3: 'H.....HHHH', 4: 'H.HHHHHHH.', 5: '.HHHHHHHH.', 6: '..H.H..H.H' } },
  cachorro: { rows: { 0: '......HH..', 1: '.....DHHHH', 2: '.....DHEHH', 3: 'H....HHHHX', 4: 'HHHHHHHH..', 5: '.HHHHHHH..', 6: '.H.H..H.H.' }, colors: { D: '#7a4a24' } },
  passarinho: { rows: { 0: '......HH..', 1: '.....HHEHK', 2: 'HH..HHHHH.', 3: '.HHHHHHH..', 4: '..HHHHH...', 5: '...K.K....' }, fly: true, colors: { K: '#ffb703' } },
  'mini-slime': { rows: { 2: '...HHHH...', 3: '..HLHHHH..', 4: '.HHHHEHEH.', 5: '.HHHHHHHH.', 6: '..HHHHHH..' }, colors: { L: '#ffffff' } },
  fantasminha: { rows: { 0: '...HHHH...', 1: '..HHHHHH..', 2: '..HEHHEH..', 3: '..HHHHHH..', 4: '..HHHHHH..', 5: '..H.HH.H..' }, fly: true, colors: { E: '#3a2e4a' } },
  dragaozinho: { rows: { 0: '.......HH.', 1: '......HHEH', 2: '..K...HHHH', 3: '.KKK.HHHH.', 4: 'H.HHHHHHH.', 5: '.HHHHHHH..', 6: '..H.H.H.H.' }, colors: { K: '#ffcc33' } },
};

/** Desenha uma grade qualquer com sombra e contorno (pets). */
function renderRows(rows: Rows, colors: Record<string, string>, w: number, h: number): HTMLCanvasElement {
  const g: Grid = Array.from({ length: h }, () => Array<string | null>(w).fill(null));
  for (const [k, line] of Object.entries(rows)) {
    const y = Number(k);
    for (let x = 0; x < w; x++) {
      const ch = line[x];
      if (ch && ch !== '.') g[y][x] = colors[ch] ?? ch;
    }
  }
  const filled = (x: number, y: number) => y >= 0 && y < h && x >= 0 && x < w && g[y][x] !== null;
  const cv = document.createElement('canvas');
  cv.width = w + 2;
  cv.height = h + 2;
  const ctx = cv.getContext('2d')!;
  for (let y = -1; y <= h; y++)
    for (let x = -1; x <= w; x++) {
      let col: string | null = filled(x, y) ? g[y][x] : null;
      if (col && col !== '#1a1220') {
        if (!filled(x - 1, y)) col = shade(col, -0.22);
        else if (!filled(x, y - 1)) col = shade(col, 0.18);
      }
      if (!col && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) col = OUTLINE;
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x + 1, y + 1, 1, 1);
    }
  return cv;
}

export interface PetSprite {
  frame: HTMLCanvasElement;
  fly: boolean;
}

const petCache = new Map<string, PetSprite>();
export function renderPet(id: string): PetSprite | null {
  const def = PETS[id];
  if (!def) return null;
  const hit = petCache.get(id);
  if (hit) return hit;
  const color = SHOP_ITEMS.find((i) => i.id === id)?.color ?? '#f4a261';
  const sp = { frame: renderRows(def.rows, { H: color, E: '#1a1220', X: '#1a1220', W: '#ffffff', ...(def.colors ?? {}) }, PET_W, PET_H), fly: !!def.fly };
  petCache.set(id, sp);
  return sp;
}

/** Seed do espectador: o mesmo nome sempre volta com o mesmo personagem. */
export function avatarSeed(key: string, variant: number) {
  return hashSeed(`${key}#${variant}`);
}
