import { TRIAL_DAYS } from '@clipei/shared';
import { encodeCanvas, type VideoFile } from './encode.ts';
import { badge, badgeSize, DISPLAY, drawLogo, drawQr, fitFont, loadFonts, loadImage, OFF, plate, publiChip, RED, rounded, shortLink, TEXT, type Ctx, type PartnerArt } from './kit.ts';
import { bubble, clamp, out, pop } from './video.ts';

/**
 * Vídeos em loop para o OBS: pequenos, sem som e com fundo transparente (WebM).
 * O último quadro emenda no primeiro. São arte animada, sem trecho de vídeo comercial:
 * o YouTube não permite embutir na live um anúncio em vídeo feito pelo anunciante.
 */

export const LOOP = { seconds: 12, fps: 30 };
const DUR = LOOP.seconds;
const SCENE = DUR / 3;

interface Env {
  art: PartnerArt;
  logo: HTMLImageElement;
  shots: HTMLImageElement[];
  /** QR já desenhado, para não refazer a cada quadro */
  qr: HTMLCanvasElement;
}

export interface KitLoop {
  id: string;
  name: string;
  about: string;
  /** tamanho do desenho; o arquivo sai maior (`scale`) */
  w: number;
  h: number;
  scale: number;
  draw: (c: Ctx, t: number, env: Env) => void;
}

const SHOTS = [
  { id: 'boss', cmds: ['!atk', '!ult'] },
  { id: 'race', cmds: ['!correr', '!turbo'] },
  { id: 'kite', cmds: ['!pipa', '!puxar'] },
];

const LINES: { small: string; big: string; first?: 'big' }[] = [
  { small: 'Seu chat no', big: 'controle da live' },
  { small: 'no primeiro pagamento', big: OFF, first: 'big' },
  { small: 'Teste grátis', big: `${TRIAL_DAYS} dias sem cartão` },
];

const at = (t: number) => ({ i: Math.floor(t / SCENE) % 3, u: t % SCENE });

/** Fotos dos minigames passando, com os comandos do chat pulando por cima. */
function stage(c: Ctx, t: number, env: Env, x: number, y: number, w: number, h: number, slant: [number, number]) {
  const { i, u } = at(t);
  c.save();
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x + w, y);
  c.lineTo(x + w - slant[0], y + h - slant[1]);
  c.lineTo(x, y + h);
  c.closePath();
  c.clip();
  const photo = (n: number, k: number, alpha: number) => {
    const img = env.shots[n];
    const z = 1.04 + k * 0.028;
    const s = Math.max(w / img.width, h / img.height) * z;
    c.globalAlpha = alpha;
    c.drawImage(img, x + (w - img.width * s) / 2, y + (h - img.height * s) / 2, img.width * s, img.height * s);
    c.globalAlpha = 1;
  };
  // tranco curto a cada comando
  const hit = [0.7, 1.7].reduce((v, a) => (u > a && u < a + 0.3 ? 1 - (u - a) / 0.3 : v), 0);
  c.translate(Math.sin(u * 90) * hit * 4, 0);
  if (u < 0.35) photo((i + 2) % 3, SCENE + u, 1);
  photo(i, u, clamp(u / 0.35));
  c.restore();
  const size = Math.min(20, w / 17);
  const fade = clamp((SCENE - 0.1 - u) / 0.3);
  SHOTS[i].cmds.forEach((cmd, k) => {
    const bx = x + w * (k ? 0.52 : 0.4);
    const by = y + h * (k ? 0.62 : 0.3);
    c.save();
    c.globalAlpha = fade;
    pop(c, u, 0.7 + k, bx, by, () => bubble(c, i + k, cmd, bx, by - size, size));
    c.restore();
  });
}

/** As três chamadas se revezando no mesmo lugar. */
function lines(c: Ctx, t: number, x: number, y: number, w: number, big: number) {
  const { i, u } = at(t);
  const l = LINES[i];
  const k = out(u / 0.4);
  const gone = clamp((SCENE - u) / 0.22);
  c.save();
  c.globalAlpha = Math.min(clamp(u / 0.2), gone);
  c.translate(0, (1 - k) * 22 - (1 - gone) * 14);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  const small = big * 0.68;
  const rows: [string, number, string][] =
    l.first === 'big'
      ? [
          [l.big, big * 1.14, '#ff3a46'],
          [l.small, small * 0.96, '#fff'],
        ]
      : [
          [l.small, small, '#fff'],
          [l.big, big, '#ff3a46'],
        ];
  let ty = y;
  for (const [s, size, color] of rows) {
    fitFont(c, s, w, size, 'italic 900', DISPLAY);
    ty += size * 0.86;
    c.fillStyle = color;
    c.fillText(s, x, ty);
    ty += size * 0.18;
  }
  c.restore();
}

/** Brilho que atravessa a peça uma vez por cena. */
function shine(c: Ctx, t: number, x: number, y: number, w: number, h: number, r: number) {
  const { u } = at(t);
  const k = (u - 2.2) / 1.1;
  if (k <= 0 || k >= 1) return;
  c.save();
  rounded(c, x, y, w, h, r);
  c.clip();
  const px = x - h * 0.5 + k * (w + h);
  const g = c.createLinearGradient(px - 45, 0, px + 45, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.3)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.transform(1, 0, -0.3, 1, 0.3 * (y + h / 2), 0);
  c.fillStyle = g;
  c.fillRect(px - 45, y - 20, 90, h + 40);
  c.restore();
}

const link = (c: Ctx, env: Env, x: number, y: number, w: number, size: number, align: CanvasTextAlign = 'left') => {
  fitFont(c, shortLink(env.art.link), w, size, '800', TEXT);
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#fff';
  c.fillText(shortLink(env.art.link), x, y);
};

/** Código em destaque, com um pulso leve. */
function code(c: Ctx, t: number, env: Env, cx: number, y: number, w: number, max: number) {
  const s = 1 + Math.max(0, Math.sin((t / DUR) * Math.PI * 2 * 6)) * 0.035;
  const label = env.art.code.toUpperCase();
  c.save();
  const size = badgeSize(c, label, w, max);
  c.translate(cx, y + size * 0.75);
  c.scale(s, s);
  badge(c, label, 0, -size * 0.75, size, { align: 'center' });
  c.restore();
}

const STRIP = { w: 600, h: 84 };

/** Faixa fina: logo, uma chamada por vez e o código. Sem foto nem QR code, para não cobrir a live. */
function strip(c: Ctx, t: number, env: Env) {
  const { i, u } = at(t);
  const { art } = env;
  c.fillStyle = 'rgba(12,12,15,0.92)';
  rounded(c, 10, 8, 580, 64, 16);
  c.shadowColor = 'rgba(0,0,0,0.5)';
  c.shadowBlur = 8;
  c.shadowOffsetY = 3;
  c.fill();
  c.shadowColor = 'transparent';
  c.strokeStyle = 'rgba(255,31,45,0.75)';
  c.lineWidth = 2;
  c.stroke();
  drawLogo(c, env.logo, 86, 17, 130);
  c.fillStyle = 'rgba(255,255,255,0.18)';
  c.fillRect(164, 22, 1.5, 36);

  const [host, path] = shortLink(art.link).split('/p/');
  const [small, big, color] = (
    [
      ['Seu chat no', 'controle da live', '#fff'],
      ['No primeiro pagamento', OFF, '#ff4a55'],
      [host, `/p/${path}`, '#fff'],
    ] as const
  )[i];
  const gone = clamp((SCENE - u) / 0.22);
  c.save();
  c.globalAlpha = Math.min(clamp(u / 0.2), gone);
  c.translate(0, (1 - out(u / 0.4)) * 9 - (1 - gone) * 6);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#c9c9d2';
  fitFont(c, small, 236, 14, '700', TEXT);
  c.fillText(small, 180, 32);
  fitFont(c, big, 236, 26, 'italic 900', DISPLAY);
  c.fillStyle = color;
  c.fillText(big, 180, 58);
  c.restore();

  code(c, t, env, 502, 16, 152, 20);
  c.font = `800 9px ${TEXT}`;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.fillStyle = 'rgba(255,255,255,0.7)';
  c.fillText('PUBLICIDADE', 502, 62);
  shine(c, t, 10, 8, 580, 64, 16);
}

export const KIT_LOOPS: KitLoop[] = [
  {
    id: 'loop-faixa',
    name: 'Faixa em loop',
    about: 'Fina e discreta, no rodapé ou no topo',
    w: STRIP.w,
    h: STRIP.h,
    scale: 1,
    draw: strip,
  },
  {
    id: 'loop-card',
    name: 'Card em loop',
    about: 'Canto da tela',
    w: 460,
    h: 600,
    scale: 1.2,
    draw(c, t, env) {
      plate(c, 20, 18, 420, 560, 28, 4);
      c.save();
      rounded(c, 22, 20, 416, 556, 26);
      c.clip();
      stage(c, t, env, 22, 20, 416, 226, [0, 24]);
      c.restore();
      drawLogo(c, env.logo, 144, 246, 200);
      lines(c, t, 44, 318, 374, 46);
      c.drawImage(env.qr, 44, 418, 124, 124);
      c.font = `700 17px ${TEXT}`;
      c.textAlign = 'center';
      c.textBaseline = 'alphabetic';
      c.fillStyle = '#d5d5dc';
      c.fillText('use o código', 301, 458);
      code(c, t, env, 301, 472, 240, 32);
      link(c, env, 230, 565, 380, 17, 'center');
      shine(c, t, 20, 18, 420, 560, 28);
      publiChip(c, 426, 30, 10, 'right');
    },
  },
  {
    id: 'loop-vira',
    name: 'Cartão que vira',
    about: 'Pequeno: de um lado a oferta, do outro o QR code',
    w: 440,
    h: 440,
    scale: 1.2,
    draw(c, t, env) {
      // 0–5 s frente, 5,7–11,3 s verso; o giro final cai de volta na frente
      const FLIP = 0.7;
      const turn = t < 5 ? 0 : t < 5 + FLIP ? ease((t - 5) / FLIP) : t < DUR - FLIP ? 1 : 1 + ease((t - DUR + FLIP) / FLIP);
      const cos = Math.cos(turn * Math.PI);
      const front = cos >= 0;
      const w = Math.max(0.02, Math.abs(cos));
      c.save();
      c.translate(220, 218);
      // meio do giro: chega um pouco mais perto
      const near = 1 + (1 - w) * 0.05;
      c.scale(w * near, near);
      c.translate(-220, -218);
      plate(c, 24, 22, 392, 392, 40, 5);
      if (front) {
        drawLogo(c, env.logo, 220, 50, 330);
        c.textAlign = 'center';
        c.textBaseline = 'alphabetic';
        const beat = t < 5 ? 1 + Math.max(0, Math.sin(t * Math.PI * 1.2)) * 0.03 : 1;
        c.save();
        c.translate(220, 256);
        c.scale(beat, beat);
        fitFont(c, OFF, 340, 100, 'italic 900', DISPLAY);
        c.fillStyle = '#ff3a46';
        c.fillText(OFF, 0, 0);
        c.restore();
        c.font = `800 27px ${TEXT}`;
        c.fillStyle = '#fff';
        c.fillText('no primeiro pagamento', 220, 298);
        code(c, t, env, 220, 322, 350, 38);
      } else {
        c.drawImage(env.qr, 85, 42, 270, 270);
        code(c, t, env, 220, 322, 340, 26);
        link(c, env, 220, 388, 350, 18, 'center');
      }
      shine(c, t, 24, 22, 392, 392, 40);
      c.restore();
      publiChip(c, 220 + 40, 418, 10, 'right');
    },
  },
];

const ease = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);

async function loadEnv(art: PartnerArt): Promise<Env> {
  const [logo, ...shots] = await Promise.all([loadImage('/logo.png'), ...SHOTS.map((s) => loadImage(`/games/${s.id}.webp`)), loadFonts() as never]);
  const qr = document.createElement('canvas');
  qr.width = qr.height = 540;
  drawQr(qr.getContext('2d')!, art.link, 0, 0, 540);
  return { art, logo, shots: shots.slice(0, SHOTS.length), qr };
}

/** Prepara a peça e devolve a função que desenha o instante `t` (em segundos). */
export async function prepareLoop(loop: KitLoop, art: PartnerArt, canvas: HTMLCanvasElement): Promise<(t: number) => void> {
  const env = await loadEnv(art);
  canvas.width = Math.round((loop.w * loop.scale) / 2) * 2;
  canvas.height = Math.round((loop.h * loop.scale) / 2) * 2;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  return (t) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.setTransform(canvas.width / loop.w, 0, 0, canvas.height / loop.h, 0, 0);
    loop.draw(c, ((t % DUR) + DUR) % DUR, env);
  };
}

/** Monta o WebM transparente. `progress` vai de 0 a 1. */
export async function renderLoop(loop: KitLoop, art: PartnerArt, progress: (p: number) => void, signal?: AbortSignal): Promise<VideoFile> {
  const canvas = document.createElement('canvas');
  const draw = await prepareLoop(loop, art, canvas);
  const total = DUR * LOOP.fps;
  return encodeCanvas({
    canvas,
    fps: LOOP.fps,
    total,
    bitrate: 4_000_000,
    transparent: true,
    progress,
    signal,
    frames: async (add) => {
      for (let i = 0; i < total; i++) {
        draw(i / LOOP.fps);
        await add(i);
      }
    },
  });
}
