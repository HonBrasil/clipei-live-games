import { TRIAL_DAYS } from '@clipei/shared';
import { encodeCanvas, type VideoFile } from './encode.ts';
import { badge, badgeSize, DISPLAY, drawLogo, drawQr, fitFont, loadFonts, loadImage, OFF, publiChip, rounded, shortLink, TEXT, type Ctx, type PartnerArt } from './kit.ts';
import { clamp, out } from './video.ts';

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
  /** QR já desenhado, para não refazer a cada quadro */
  qr: HTMLCanvasElement;
}

export interface KitLoop {
  id: string;
  name: string;
  about: string;
  /** tamanho do arquivo: já é o tamanho certo numa live em 1080p (números pares, por causa do vídeo) */
  w: number;
  h: number;
  draw: (c: Ctx, t: number, env: Env) => void;
}

/** Tamanho do QR no arquivo: abaixo disso o celular não lê na live. */
const QR = 148;

/** O que passa na tela: [linha pequena, linha grande, cor]. */
type Line = readonly [string, string, string];
const HOOK: Line = ['Seu chat no', 'controle da live', '#fff'];
const OFFER: Line = ['No primeiro pagamento', OFF, '#ff4a55'];
const TRIAL: Line = ['Teste grátis', `${TRIAL_DAYS} dias sem cartão`, '#fff'];

const at = (t: number) => ({ i: Math.floor(t / SCENE) % 3, u: t % SCENE });

/** As três chamadas se revezando no mesmo lugar; (x, y) = linha de base da menor. */
function lines(c: Ctx, t: number, list: readonly Line[], x: number, y: number, w: number, size: { small: number; big: number }, align: CanvasTextAlign = 'left') {
  const { i, u } = at(t);
  const [small, big, color] = list[i];
  const gone = clamp((SCENE - u) / 0.22);
  c.save();
  c.globalAlpha = Math.min(clamp(u / 0.2), gone);
  c.translate(0, (1 - out(u / 0.4)) * 9 - (1 - gone) * 6);
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#c9c9d2';
  fitFont(c, small, w, size.small, '700', TEXT);
  c.fillText(small, x, y);
  fitFont(c, big, w, size.big, 'italic 900', DISPLAY);
  c.fillStyle = color;
  c.fillText(big, x, y + size.big);
  c.restore();
}

/** Fundo escuro com borda fina, igual nas três peças. */
function panel(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.save();
  c.fillStyle = 'rgba(12,12,15,0.92)';
  c.shadowColor = 'rgba(0,0,0,0.5)';
  c.shadowBlur = 8;
  c.shadowOffsetY = 3;
  rounded(c, x, y, w, h, r);
  c.fill();
  c.restore();
  c.strokeStyle = 'rgba(255,31,45,0.75)';
  c.lineWidth = 2;
  rounded(c, x, y, w, h, r);
  c.stroke();
}

function publiText(c: Ctx, x: number, y: number, size = 9) {
  c.font = `800 ${size}px ${TEXT}`;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.fillStyle = 'rgba(255,255,255,0.7)';
  c.fillText('PUBLICIDADE', x, y);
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

export const KIT_LOOPS: KitLoop[] = [
  {
    id: 'loop-faixa',
    name: 'Faixa em loop',
    about: 'Fina, no rodapé ou no topo',
    w: 600,
    h: 84,
    // sem foto nem QR code, para não cobrir a live
    draw(c, t, env) {
      const [host, path] = shortLink(env.art.link).split('/p/');
      panel(c, 10, 8, 580, 64, 16);
      drawLogo(c, env.logo, 86, 17, 130);
      c.fillStyle = 'rgba(255,255,255,0.18)';
      c.fillRect(164, 22, 1.5, 36);
      lines(c, t, [HOOK, OFFER, [host, `/p/${path}`, '#fff']], 180, 32, 236, { small: 14, big: 26 });
      code(c, t, env, 502, 16, 152, 20);
      publiText(c, 502, 62);
      shine(c, t, 10, 8, 580, 64, 16);
    },
  },
  {
    id: 'loop-card',
    name: 'Card em loop',
    about: 'No canto, com o QR code sempre visível',
    w: 224,
    h: 330,
    draw(c, t, env) {
      panel(c, 12, 10, 200, 306, 18);
      drawLogo(c, env.logo, 112, 18, 140);
      lines(c, t, [HOOK, OFFER, TRIAL], 112, 83, 182, { small: 13, big: 23 }, 'center');
      c.drawImage(env.qr, 38, 117);
      code(c, t, env, 112, 272, 184, 17);
      publiText(c, 112, 309, 8);
      shine(c, t, 12, 10, 200, 306, 18);
    },
  },
  {
    id: 'loop-vira',
    name: 'Cartão que vira',
    about: 'O menor: de um lado a oferta, do outro o QR code',
    w: 224,
    h: 232,
    draw(c, t, env) {
      // 0–5 s frente, 5,7–11,3 s verso; o giro final cai de volta na frente
      const FLIP = 0.7;
      const turn = t < 5 ? 0 : t < 5 + FLIP ? ease((t - 5) / FLIP) : t < DUR - FLIP ? 1 : 1 + ease((t - DUR + FLIP) / FLIP);
      const cos = Math.cos(turn * Math.PI);
      const w = Math.max(0.02, Math.abs(cos));
      c.save();
      c.translate(112, 0);
      c.scale(w, 1);
      c.translate(-112, 0);
      panel(c, 12, 8, 200, 200, 20);
      if (cos >= 0) {
        drawLogo(c, env.logo, 112, 19, 168);
        c.textAlign = 'center';
        c.textBaseline = 'alphabetic';
        const beat = t < 5 ? 1 + Math.max(0, Math.sin(t * Math.PI * 1.2)) * 0.03 : 1;
        c.save();
        c.translate(112, 125);
        c.scale(beat, beat);
        fitFont(c, OFF, 176, 50, 'italic 900', DISPLAY);
        c.fillStyle = '#ff4a55';
        c.fillText(OFF, 0, 0);
        c.restore();
        c.font = `700 14px ${TEXT}`;
        c.fillStyle = '#fff';
        c.fillText('no primeiro pagamento', 112, 147);
        code(c, t, env, 112, 160, 180, 20);
      } else {
        c.drawImage(env.qr, 38, 18);
        code(c, t, env, 112, 173, 180, 18);
      }
      shine(c, t, 12, 8, 200, 200, 20);
      c.restore();
      publiChip(c, 146, 213, 8, 'right');
    },
  },
];

const ease = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);

async function loadEnv(art: PartnerArt): Promise<Env> {
  const [logo] = await Promise.all([loadImage('/logo.png'), loadFonts()]);
  const qr = document.createElement('canvas');
  qr.width = qr.height = QR;
  drawQr(qr.getContext('2d')!, art.link, 0, 0, QR);
  return { art, logo, qr };
}

/** Prepara a peça e devolve a função que desenha o instante `t` (em segundos). */
export async function prepareLoop(loop: KitLoop, art: PartnerArt, canvas: HTMLCanvasElement): Promise<(t: number) => void> {
  const env = await loadEnv(art);
  canvas.width = loop.w;
  canvas.height = loop.h;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  return (t) => {
    c.clearRect(0, 0, loop.w, loop.h);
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
