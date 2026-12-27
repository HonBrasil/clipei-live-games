import qrcode from 'qrcode-generator';
import { PARTNER_DISCOUNT } from '@clipei/shared';

/**
 * Peças de divulgação do parceiro. Tudo é desenhado no navegador dele, já com o link,
 * o código e o QR code: o servidor não guarda imagem nenhuma.
 */

export interface PartnerArt {
  name: string;
  code: string;
  /** endereço completo, ex.: https://site/p/codigo */
  link: string;
}

export const OFF = `${Math.round(PARTNER_DISCOUNT * 100)}% OFF`;
/** Link sem o https://, para mostrar na tela. */
export const shortLink = (link: string) => link.replace(/^https?:\/\//, '');

// ─── QR code ─────────────────────────────────────────────────

/** Matriz do QR code. Em maiúsculas o código fica menor e mais fácil de ler na live (o site aceita os dois). */
export function qrMatrix(link: string): boolean[][] {
  const upper = link.toUpperCase();
  const alnum = /^[0-9A-Z $%*+\-./:]+$/.test(upper);
  const qr = qrcode(0, 'M');
  qr.addData(alnum ? upper : link, alnum ? 'Alphanumeric' : 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => qr.isDark(y, x)));
}

/** QR em SVG (arte do OBS e página do parceiro), com a margem branca que a câmera precisa. */
export function qrSvg(link: string): string {
  const m = qrMatrix(link);
  const n = m.length + 4;
  let d = '';
  m.forEach((row, y) => row.forEach((on, x) => on && (d += `M${x + 2} ${y + 2}h1v1h-1z`)));
  return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR code do link"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#0b0b0d"/></svg>`;
}

// ─── Desenho ─────────────────────────────────────────────────

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export const DISPLAY = "'Exo 2', 'Inter', sans-serif";
export const TEXT = "'Inter', system-ui, sans-serif";
export const RED = '#ff1f2d';

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error('Não deu para carregar as imagens. Tente de novo.'));
    img.src = src;
  });
}

/** As fontes precisam estar prontas antes de desenhar no canvas. */
export async function loadFonts() {
  await Promise.all([document.fonts.load(`italic 900 80px 'Exo 2'`), document.fonts.load(`italic 800 40px 'Exo 2'`), document.fonts.load(`800 40px 'Inter'`), document.fonts.load(`600 30px 'Inter'`)]).catch(() => {});
}

export function rounded(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

/** Maior tamanho de fonte em que o texto cabe na largura. */
export function fitFont(c: Ctx, text: string, maxW: number, size: number, style: string, family: string) {
  let s = size;
  c.font = `${style} ${s}px ${family}`;
  const w = c.measureText(text).width;
  if (w > maxW) s = Math.floor((s * maxW) / w);
  c.font = `${style} ${s}px ${family}`;
  return s;
}

/** Fundo da marca: preto com brilho vermelho e riscos na diagonal. */
export function brandBackground(c: Ctx, W: number, H: number, cx = 0.5, cy = 0.35) {
  c.fillStyle = '#060607';
  c.fillRect(0, 0, W, H);
  const r = Math.max(W, H) * 0.75;
  const g = c.createRadialGradient(W * cx, H * cy, 0, W * cx, H * cy, r);
  g.addColorStop(0, 'rgba(229, 9, 20, 0.5)');
  g.addColorStop(0.45, 'rgba(120, 0, 10, 0.24)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  c.save();
  c.globalAlpha = 0.06;
  c.fillStyle = '#fff';
  const step = Math.max(W, H) / 9;
  for (let x = -H; x < W + H; x += step) {
    c.beginPath();
    c.moveTo(x, H);
    c.lineTo(x + H * 0.35, 0);
    c.lineTo(x + H * 0.35 + step * 0.12, 0);
    c.lineTo(x + step * 0.12, H);
    c.fill();
  }
  c.restore();
}

/** Imagem preenchendo a caixa, com cantos redondos, borda e sombra. */
export function framed(c: Ctx, img: CanvasImageSource, iw: number, ih: number, x: number, y: number, w: number, h: number, r: number, border = 'rgba(255,255,255,0.85)', bw = 6) {
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.7)';
  c.shadowBlur = w * 0.06;
  c.shadowOffsetY = w * 0.02;
  c.fillStyle = '#000';
  rounded(c, x, y, w, h, r);
  c.fill();
  c.restore();
  c.save();
  rounded(c, x, y, w, h, r);
  c.clip();
  const s = Math.max(w / iw, h / ih);
  c.drawImage(img, x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s);
  c.restore();
  c.strokeStyle = border;
  c.lineWidth = bw;
  rounded(c, x, y, w, h, r);
  c.stroke();
}

export function drawQr(c: Ctx, link: string, x: number, y: number, size: number) {
  const m = qrMatrix(link);
  const n = m.length + 4;
  c.save();
  c.fillStyle = '#fff';
  rounded(c, x, y, size, size, size * 0.06);
  c.fill();
  c.fillStyle = '#0b0b0d';
  // bordas em pixel inteiro: sem linhas claras entre os quadrados
  const at = (i: number) => Math.round((size * (i + 2)) / n);
  m.forEach((row, j) => row.forEach((on, i) => on && c.fillRect(x + at(i), y + at(j), at(i + 1) - at(i), at(j + 1) - at(j))));
  c.restore();
}

/** Selo vermelho com texto em itálico. (x, y) = canto de cima à esquerda; devolve a largura. */
export function badge(c: Ctx, text: string, x: number, y: number, size: number, opts: { align?: 'left' | 'center'; bg?: string; fg?: string; family?: string; style?: string } = {}) {
  c.save();
  c.font = `${opts.style ?? 'italic 900'} ${size}px ${opts.family ?? DISPLAY}`;
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  const pad = size * 0.5;
  const w = c.measureText(text).width + pad * 2;
  const h = size * 1.5;
  const left = opts.align === 'center' ? x - w / 2 : x;
  c.fillStyle = opts.bg ?? RED;
  rounded(c, left, y, w, h, size * 0.35);
  c.fill();
  c.fillStyle = opts.fg ?? '#fff';
  c.fillText(text, left + pad, y + h / 2 + size * 0.05);
  c.restore();
  return w;
}

/** Aviso de publicidade (o link dá benefício ao parceiro, então a peça precisa avisar). */
export function publi(c: Ctx, W: number, size: number, y = size, right = size) {
  c.save();
  c.font = `800 ${size}px ${TEXT}`;
  c.textAlign = 'right';
  c.textBaseline = 'top';
  c.fillStyle = 'rgba(255,255,255,0.75)';
  c.fillText('PUBLICIDADE', W - right, y);
  c.restore();
}

function text(c: Ctx, s: string, x: number, y: number, font: string, color = '#fff', align: CanvasTextAlign = 'left') {
  c.font = font;
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  c.fillText(s, x, y);
}

function tilted(c: Ctx, cx: number, cy: number, deg: number, draw: () => void) {
  c.save();
  c.translate(cx, cy);
  c.rotate((deg * Math.PI) / 180);
  c.translate(-cx, -cy);
  draw();
  c.restore();
}

export function drawLogo(c: Ctx, logo: HTMLImageElement, cx: number, y: number, w: number) {
  const h = (w * logo.height) / logo.width;
  c.drawImage(logo, cx - w / 2, y, w, h);
  return h;
}

// ─── Imagens para baixar ─────────────────────────────────────

export interface KitImage {
  id: string;
  name: string;
  use: string;
  w: number;
  h: number;
  shots: string[];
  /** fundo transparente: a prévia mostra o xadrez */
  clear?: boolean;
  draw: (c: Ctx, art: PartnerArt, img: { logo: HTMLImageElement; shots: HTMLImageElement[] }) => void;
}

const shot = (id: string) => `/games/${id}.webp`;

export const KIT_IMAGES: KitImage[] = [
  {
    id: 'espera',
    name: 'Tela de espera',
    use: 'Cena de pausa no OBS (1920 × 1080)',
    w: 1920,
    h: 1080,
    shots: ['race', 'kite', 'boss'].map(shot),
    draw(c, art, { logo, shots }) {
      brandBackground(c, 1920, 1080, 0.72, 0.35);
      tilted(c, 1580, 230, 5, () => framed(c, shots[0], 960, 540, 1320, 80, 540, 304, 22));
      tilted(c, 1540, 600, -4, () => framed(c, shots[1], 960, 540, 1280, 440, 560, 315, 22));
      tilted(c, 1290, 400, -4, () => framed(c, shots[2], 960, 540, 980, 225, 620, 349, 24, '#fff', 8));
      text(c, 'JÁ VOLTO!', 88, 290, `italic 900 160px ${DISPLAY}`);
      text(c, 'Enquanto isso, conheça', 96, 392, `600 42px ${TEXT}`, '#d6d6dd');
      text(c, 'os minigames que o chat', 96, 446, `600 42px ${TEXT}`, '#d6d6dd');
      text(c, 'controla ao vivo.', 96, 500, `600 42px ${TEXT}`, '#d6d6dd');
      drawLogo(c, logo, 330, 570, 480);
      c.fillStyle = 'rgba(10,10,12,0.92)';
      rounded(c, 70, 800, 1780, 220, 34);
      c.fill();
      c.strokeStyle = 'rgba(255,31,45,0.7)';
      c.lineWidth = 3;
      c.stroke();
      drawQr(c, art.link, 95, 825, 170);
      text(c, OFF, 310, 935, `italic 900 118px ${DISPLAY}`, RED);
      const off = c.measureText(OFF).width;
      text(c, 'no primeiro pagamento', 312, 990, `700 34px ${TEXT}`);
      const x = 310 + off + 80;
      fitFont(c, shortLink(art.link), 1790 - x, 44, '800', TEXT);
      c.fillStyle = '#fff';
      c.fillText(shortLink(art.link), x, 895);
      text(c, 'Código', x, 972, `600 34px ${TEXT}`, '#c4c4cc');
      badge(c, art.code.toUpperCase(), x + 140, 930, 42);
      publi(c, 1920, 20, 26, 32);
    },
  },
  {
    id: 'painel',
    name: 'Painel do canal',
    use: 'Painel “Sobre” da Twitch, com o seu link no clique (640 × 400)',
    w: 640,
    h: 400,
    shots: [shot('boss')],
    draw(c, art, { logo, shots }) {
      brandBackground(c, 640, 400, 0.2, 0.3);
      tilted(c, 500, 150, 4, () => framed(c, shots[0], 960, 540, 376, 52, 330, 186, 14, '#fff', 4));
      drawLogo(c, logo, 170, 26, 270);
      text(c, OFF, 28, 232, `italic 900 82px ${DISPLAY}`, RED);
      text(c, 'no primeiro pagamento', 30, 276, `800 25px ${TEXT}`);
      c.fillStyle = '#fff';
      rounded(c, 28, 302, 584, 70, 16);
      c.fill();
      text(c, 'Código', 52, 347, `700 27px ${TEXT}`, '#55555e');
      fitFont(c, art.code.toUpperCase(), 270, 36, 'italic 900', DISPLAY);
      c.fillStyle = '#0b0b0d';
      c.fillText(art.code.toUpperCase(), 160, 349);
      text(c, 'clique aqui ›', 590, 346, `800 24px ${TEXT}`, RED, 'right');
      publi(c, 640, 13, 14, 16);
    },
  },
  {
    id: 'post',
    name: 'Post do feed',
    use: 'Instagram, X e Discord (1080 × 1350)',
    w: 1080,
    h: 1350,
    shots: ['kite', 'penalty', 'boss'].map(shot),
    draw(c, art, { logo, shots }) {
      brandBackground(c, 1080, 1350);
      drawLogo(c, logo, 540, 56, 470);
      text(c, 'SEU CHAT NO', 540, 330, `italic 900 104px ${DISPLAY}`, '#fff', 'center');
      text(c, 'CONTROLE DA LIVE', 540, 432, `italic 900 104px ${DISPLAY}`, RED, 'center');
      tilted(c, 270, 640, -7, () => framed(c, shots[0], 960, 540, 20, 520, 500, 281, 20));
      tilted(c, 810, 640, 7, () => framed(c, shots[1], 960, 540, 560, 520, 500, 281, 20));
      framed(c, shots[2], 960, 540, 190, 580, 700, 394, 26, '#fff', 8);
      offerBox(c, art, 60, 1020, 960, 270);
      publi(c, 1080, 20, 26, 30);
    },
  },
  {
    id: 'story',
    name: 'Story',
    use: 'Instagram e WhatsApp, cole o link no adesivo (1080 × 1920)',
    w: 1080,
    h: 1920,
    shots: ['race', 'penalty', 'boss'].map(shot),
    draw(c, art, { logo, shots }) {
      brandBackground(c, 1080, 1920);
      drawLogo(c, logo, 540, 250, 560);
      text(c, 'SEU CHAT NO', 540, 575, `italic 900 118px ${DISPLAY}`, '#fff', 'center');
      text(c, 'CONTROLE DA LIVE', 540, 690, `italic 900 108px ${DISPLAY}`, RED, 'center');
      tilted(c, 300, 880, -6, () => framed(c, shots[0], 960, 540, 30, 760, 590, 332, 22));
      tilted(c, 780, 1130, 6, () => framed(c, shots[1], 960, 540, 470, 1000, 590, 332, 22));
      framed(c, shots[2], 960, 540, 150, 850, 780, 439, 28, '#fff', 8);
      offerBox(c, art, 60, 1370, 960, 270);
      publi(c, 1080, 22, 200, 40);
    },
  },
];

/** Texto com contorno escuro grosso: dá para ler em cima de qualquer live. */
export function outlined(c: Ctx, s: string, x: number, y: number, size: number, color = '#fff', opts: { align?: CanvasTextAlign; maxW?: number; style?: string; family?: string } = {}) {
  const px = fitFont(c, s, opts.maxW ?? Infinity, size, opts.style ?? 'italic 900', opts.family ?? DISPLAY);
  c.textAlign = opts.align ?? 'left';
  c.textBaseline = 'alphabetic';
  c.lineJoin = 'round';
  c.lineWidth = px * 0.24;
  c.strokeStyle = '#0b0b0d';
  c.strokeText(s, x, y);
  c.fillStyle = color;
  c.fillText(s, x, y);
  return c.measureText(s).width;
}

/** Placa escura com borda vermelha: segura o logo branco em fundo claro. */
export function plate(c: Ctx, x: number, y: number, w: number, h: number, r: number, border = 4) {
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.55)';
  c.shadowBlur = Math.min(16, h * 0.08);
  c.shadowOffsetY = 5;
  c.fillStyle = '#0c0c0f';
  rounded(c, x, y, w, h, r);
  c.fill();
  c.restore();
  c.save();
  rounded(c, x, y, w, h, r);
  c.clip();
  const g = c.createRadialGradient(x + w * 0.2, y, 0, x + w * 0.2, y, Math.max(w, h) * 0.8);
  g.addColorStop(0, 'rgba(229,9,20,0.5)');
  g.addColorStop(1, 'rgba(229,9,20,0)');
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
  c.restore();
  c.strokeStyle = RED;
  c.lineWidth = border;
  rounded(c, x, y, w, h, r);
  c.stroke();
}

/** Aviso de publicidade com fundo próprio, para peças sem fundo. (x, y) = canto de cima; devolve a largura. */
export function publiChip(c: Ctx, x: number, y: number, size: number, align: 'left' | 'right' = 'left') {
  c.save();
  c.font = `800 ${size}px ${TEXT}`;
  const w = c.measureText('PUBLICIDADE').width + size * 1.2;
  const left = align === 'right' ? x - w : x;
  c.fillStyle = 'rgba(0,0,0,0.78)';
  rounded(c, left, y, w, size * 1.8, size * 0.5);
  c.fill();
  c.fillStyle = '#fff';
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillText('PUBLICIDADE', left + size * 0.6, y + size * 0.95);
  c.restore();
  return w;
}

/** Maior letra em que o selo inteiro cabe na largura. */
export function badgeSize(c: Ctx, label: string, maxW: number, max: number) {
  c.font = `italic 900 100px ${DISPLAY}`;
  return Math.min(max, maxW / (c.measureText(label).width / 100 + 1));
}

/** Artes sem fundo, para pôr por cima da live, da câmera ou de uma cena do parceiro. */
export const KIT_CLEAR: KitImage[] = [
  {
    id: 'faixa-transparente',
    name: 'Faixa solta',
    use: 'Rodapé ou topo da live (1800 × 320)',
    w: 1800,
    h: 320,
    shots: [],
    clear: true,
    draw(c, art, { logo }) {
      plate(c, 24, 60, 470, 200, 36, 5);
      drawLogo(c, logo, 259, 84, 420);
      const off = outlined(c, OFF, 536, 172, 136, RED);
      const x = 536 + off + 44;
      outlined(c, 'no primeiro pagamento', x, 94, 38, '#fff', { maxW: 1500 - x });
      badge(c, art.code.toUpperCase(), x, 114, badgeSize(c, art.code.toUpperCase(), 1500 - x, 54));
      outlined(c, shortLink(art.link), 540, 248, 42, '#fff', { style: '800', family: TEXT, maxW: 950 });
      drawQr(c, art.link, 1530, 38, 244);
      publiChip(c, 24, 274, 17);
    },
  },
  {
    id: 'selo-transparente',
    name: 'Selo com QR code',
    use: 'Canto da live ou cena de pausa (900 × 900)',
    w: 900,
    h: 900,
    shots: [shot('boss')],
    clear: true,
    draw(c, art, { logo, shots }) {
      tilted(c, 450, 330, -4, () => framed(c, shots[0], 960, 540, 70, 130, 760, 428, 34, '#fff', 12));
      plate(c, 240, 24, 420, 178, 34, 5);
      drawLogo(c, logo, 450, 44, 380);
      outlined(c, OFF, 50, 684, 150, RED, { maxW: 510 });
      outlined(c, 'no primeiro pagamento', 54, 738, 42, '#fff', { maxW: 500 });
      badge(c, art.code.toUpperCase(), 52, 766, badgeSize(c, art.code.toUpperCase(), 510, 56));
      drawQr(c, art.link, 600, 580, 260);
      publiChip(c, 860, 854, 17, 'right');
    },
  },
  {
    id: 'moldura-camera',
    name: 'Moldura da câmera',
    use: 'Por cima da webcam em 16:9 (1280 × 900)',
    w: 1280,
    h: 900,
    shots: [],
    clear: true,
    draw(c, art, { logo }) {
      // janela da câmera: 1200 × 675 em (40, 40)
      const ring = (w: number, color: string | CanvasGradient) => {
        c.strokeStyle = color;
        c.lineWidth = w;
        rounded(c, 40 - w / 2, 40 - w / 2, 1200 + w, 675 + w, 30 + w / 2);
        c.stroke();
      };
      const g = c.createLinearGradient(0, 0, 1280, 760);
      g.addColorStop(0, '#ff4a55');
      g.addColorStop(0.5, '#a3000c');
      g.addColorStop(1, '#ff1f2d');
      ring(28, '#0b0b0d');
      ring(16, g);
      plate(c, 14, 690, 1252, 190, 36, 5);
      drawLogo(c, logo, 205, 722, 340);
      text(c, OFF, 396, 792, `italic 900 92px ${DISPLAY}`, RED);
      const x = 396 + c.measureText(OFF).width + 34;
      const w = 1072 - x;
      fitFont(c, 'no primeiro pagamento', w, 32, '700', TEXT);
      c.fillStyle = '#fff';
      c.fillText('no primeiro pagamento', x, 744);
      badge(c, art.code.toUpperCase(), x, 758, badgeSize(c, art.code.toUpperCase(), w, 34));
      fitFont(c, shortLink(art.link), 672, 32, '700', TEXT);
      c.fillStyle = '#fff';
      c.fillText(shortLink(art.link), 398, 850);
      drawQr(c, art.link, 1096, 708, 154);
      publiChip(c, 1226, 54, 16, 'right');
    },
  },
  {
    id: 'logo-e-codigo',
    name: 'Logo e código',
    use: 'Discreto, para deixar fixo na tela (900 × 500)',
    w: 900,
    h: 500,
    shots: [],
    clear: true,
    draw(c, art, { logo }) {
      plate(c, 90, 20, 720, 296, 50, 6);
      drawLogo(c, logo, 450, 50, 640);
      badge(c, `${OFF} · ${art.code.toUpperCase()}`, 450, 288, badgeSize(c, `${OFF} · ${art.code.toUpperCase()}`, 860, 66), { align: 'center' });
      outlined(c, shortLink(art.link), 450, 440, 40, '#fff', { style: '800', family: TEXT, maxW: 860, align: 'center' });
      publiChip(c, 520, 462, 17, 'right');
    },
  },
];

/** Caixa com a oferta, o código e o QR code. */
function offerBox(c: Ctx, art: PartnerArt, x: number, y: number, w: number, h: number) {
  c.fillStyle = 'rgba(10,10,12,0.94)';
  rounded(c, x, y, w, h, 34);
  c.fill();
  c.strokeStyle = RED;
  c.lineWidth = 4;
  c.stroke();
  const q = h - 50;
  drawQr(c, art.link, x + w - q - 25, y + 25, q);
  const tw = w - q - 95;
  text(c, OFF, x + 40, y + 108, `italic 900 104px ${DISPLAY}`, RED);
  text(c, 'no primeiro pagamento', x + 42, y + 150, `700 31px ${TEXT}`);
  text(c, 'Código', x + 42, y + 203, `600 29px ${TEXT}`, '#c4c4cc');
  badge(c, art.code.toUpperCase(), x + 160, y + 170, Math.min(32, 460 / Math.max(8, art.code.length)));
  fitFont(c, shortLink(art.link), tw, 27, '700', TEXT);
  c.fillStyle = '#fff';
  c.fillText(shortLink(art.link), x + 42, y + 246);
}

export async function renderImage(kit: KitImage, art: PartnerArt): Promise<HTMLCanvasElement> {
  const [logo, ...shots] = await Promise.all([loadImage('/logo.png'), ...kit.shots.map(loadImage), loadFonts() as never]);
  const canvas = document.createElement('canvas');
  canvas.width = kit.w;
  canvas.height = kit.h;
  kit.draw(canvas.getContext('2d')!, art, { logo, shots });
  return canvas;
}

export function download(blob: Blob, file: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
