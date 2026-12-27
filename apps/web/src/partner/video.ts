import { TRIAL_DAYS } from '@clipei/shared';
import { badge, brandBackground, DISPLAY, drawLogo, fitFont, framed, loadFonts, loadImage, OFF, publi, RED, rounded, shortLink, TEXT, type Ctx, type PartnerArt } from './kit.ts';

/**
 * Vídeos curtos do parceiro (Reels, Shorts e TikTok), montados quadro a quadro no navegador:
 * cenas reais dos minigames, com o código e o link dele no fim. Sem som, para a pessoa
 * escolher a música no próprio aplicativo.
 */

export const VIDEO = { w: 1080, h: 1920, fps: 30 };
const { w: W, h: H, fps: FPS } = VIDEO;

interface Clip {
  id: 'boss' | 'race' | 'kite' | 'penalty' | 'royale';
  title: string;
  cmds: string[];
}
const CLIPS: Record<Clip['id'], Clip> = {
  boss: { id: 'boss', title: 'BOSS COLETIVO', cmds: ['!atk', '!ult', '!atk'] },
  race: { id: 'race', title: 'CORRIDA', cmds: ['!correr', '!turbo', '!turbo'] },
  kite: { id: 'kite', title: 'PIPA COMBATE', cmds: ['!pipa', '!puxar', '!dibicar'] },
  penalty: { id: 'penalty', title: 'PÊNALTIS', cmds: ['!esq', '!meio', '!dir'] },
  royale: { id: 'royale', title: 'BATTLE ROYALE', cmds: ['!entrar', '!curar', '!entrar'] },
};
const PEOPLE = [
  ['PixelBR', '#ff6b7d'],
  ['LoboGG', '#5ca8ff'],
  ['Lua_Plays', '#3dff8b'],
  ['NeoMito', '#ffc300'],
  ['BraboTTV', '#c08bff'],
] as const;

interface Scene {
  dur: number;
  clip?: Clip['id'];
  draw: (c: Ctx, t: number, env: Env) => void;
}
interface Env {
  art: PartnerArt;
  logo: HTMLImageElement;
  /** quadro do minigame desta cena */
  frame: CanvasImageSource | null;
  fw: number;
  fh: number;
  dur: number;
}

export interface KitVideo {
  id: string;
  name: string;
  about: string;
  scenes: Scene[];
}

// ─── Movimento ───────────────────────────────────────────────

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const out = (v: number) => 1 - Math.pow(1 - clamp(v), 3);
const back = (v: number) => {
  const x = clamp(v) - 1;
  return 1 + 2.4 * x * x * x + 1.4 * x * x;
};
/** Aparece com um "pulo" a partir de `at`, girando em volta de (x, y). */
function pop(c: Ctx, t: number, at: number, x: number, y: number, draw: () => void, len = 0.32) {
  if (t < at) return;
  const k = (t - at) / len;
  const s = 0.55 + 0.45 * back(k);
  c.save();
  c.globalAlpha *= clamp(k * 3);
  c.translate(x, y);
  c.scale(s, s);
  c.translate(-x, -y);
  draw();
  c.restore();
}

function label(c: Ctx, s: string, y: number, size: number, color = '#fff', maxW = 980) {
  fitFont(c, s, maxW, size, 'italic 900', DISPLAY);
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.lineJoin = 'round';
  c.lineWidth = size * 0.16;
  c.strokeStyle = 'rgba(0,0,0,0.75)';
  c.strokeText(s, W / 2, y);
  c.fillStyle = color;
  c.fillText(s, W / 2, y);
}

/** Mensagem do chat: nome colorido e comando em destaque. */
function bubble(c: Ctx, who: number, cmd: string, cx: number, y: number, size = 50) {
  const [name, color] = PEOPLE[who % PEOPLE.length];
  c.font = `800 ${size}px ${TEXT}`;
  const nw = c.measureText(name).width;
  const cw = c.measureText(cmd).width;
  const pad = size * 0.6;
  const w = nw + cw + pad * 3.2;
  const h = size * 1.9;
  const x = cx - w / 2;
  c.fillStyle = 'rgba(16,16,20,0.94)';
  rounded(c, x, y, w, h, h / 2.6);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.2)';
  c.lineWidth = 3;
  c.stroke();
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.fillText(name, x + pad, y + h / 2 + 2);
  const bx = x + pad + nw + pad * 0.6;
  c.fillStyle = RED;
  rounded(c, bx, y + h * 0.17, cw + pad, h * 0.66, h * 0.18);
  c.fill();
  c.fillStyle = '#fff';
  c.fillText(cmd, bx + pad / 2, y + h / 2 + 2);
}

const tiny = [0, 1].map(() => document.createElement('canvas'));
/** Fundo: o próprio minigame, desfocado e escuro. */
function blurred(c: Ctx, env: Env) {
  if (!env.frame) return brandBackground(c, W, H);
  // reduz e amplia em etapas: desfoque leve que funciona em todo navegador
  const [a, b] = tiny;
  a.width = 36;
  a.height = 64;
  b.width = 144;
  b.height = 256;
  const ca = a.getContext('2d')!;
  const cb = b.getContext('2d')!;
  const s = Math.max(36 / env.fw, 64 / env.fh);
  ca.imageSmoothingQuality = cb.imageSmoothingQuality = 'high';
  ca.drawImage(env.frame, (36 - env.fw * s) / 2, (64 - env.fh * s) / 2, env.fw * s, env.fh * s);
  cb.drawImage(a, 0, 0, 144, 256);
  c.save();
  c.imageSmoothingQuality = 'high';
  c.drawImage(b, -40, -70, W + 80, H + 140);
  c.restore();
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(5,5,7,0.86)');
  g.addColorStop(0.5, 'rgba(5,5,7,0.5)');
  g.addColorStop(1, 'rgba(5,5,7,0.9)');
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
}

// ─── Cenas ───────────────────────────────────────────────────

const words = (lines: [string, string?][], extra: (c: Ctx, t: number) => void): Scene => ({
  dur: 2.4,
  draw(c, t) {
    brandBackground(c, W, H, 0.5, 0.4 + Math.sin(t * 2) * 0.02);
    lines.forEach(([s, color], i) => pop(c, t, 0.05 + i * 0.2, W / 2, 560 + i * 165, () => label(c, s, 600 + i * 165, 168, color)));
    extra(c, t);
  },
});

/** Minigame em destaque, com os comandos do chat chegando embaixo. */
const showcase = (id: Clip['id'], dur: number): Scene => ({
  dur,
  clip: id,
  draw(c, t, env) {
    const clip = CLIPS[id];
    blurred(c, env);
    const slide = (1 - out(t / 0.35)) * W;
    c.save();
    c.translate(slide, 0);
    const z = 1 + t * 0.012;
    c.translate(W / 2, 910);
    c.scale(z, z);
    c.translate(-W / 2, -910);
    if (env.frame) framed(c, env.frame, env.fw, env.fh, 40, 535, 1000, 750, 40, '#fff', 9);
    c.restore();
    pop(c, t, 0.12, W / 2, 420, () => label(c, clip.title, 460, 138));
    clip.cmds.forEach((cmd, i) => pop(c, t, 0.45 + i * 0.36, W / 2, 1390 + i * 118, () => bubble(c, i + clip.title.length, cmd, W / 2 + [-120, 130, -40][i], 1345 + i * 118)));
  },
});

/** Montagem rápida: um minigame por batida. */
const beat = (id: Clip['id'], n: number, total: number): Scene => ({
  dur: 1.3,
  clip: id,
  draw(c, t, env) {
    blurred(c, env);
    const dir = n % 2 ? 1 : -1;
    const k = out(t / 0.26);
    c.save();
    c.translate(W / 2 + dir * (1 - k) * W, 960);
    c.rotate(((dir * -2.2 * k) / 180) * Math.PI);
    const z = 1.0 + t * 0.03;
    c.scale(z, z);
    if (env.frame) framed(c, env.frame, env.fw, env.fh, -510, -382, 1020, 765, 42, '#fff', 10);
    c.restore();
    c.save();
    c.font = `800 44px ${TEXT}`;
    c.textAlign = 'center';
    c.fillStyle = '#fff';
    c.fillText('O chat digita. A live se mexe.', W / 2, 330);
    c.restore();
    pop(c, t, 0.08, W / 2, 480, () => label(c, CLIPS[id].title, 500, 142, '#fff'), 0.22);
    pop(c, t, 0.2, W / 2, 1440, () => badge(c, CLIPS[id].cmds[0], W / 2, 1400, 92, { align: 'center' }), 0.24);
    for (let i = 0; i < total; i++) {
      c.fillStyle = i === n ? RED : 'rgba(255,255,255,0.35)';
      rounded(c, W / 2 - total * 32 + i * 64 + 6, 1600, 52, 12, 6);
      c.fill();
    }
  },
});

/** Fim: a oferta, o código e o link do parceiro. */
const cta: Scene = {
  dur: 4,
  draw(c, t, env) {
    const { art, logo } = env;
    brandBackground(c, W, H, 0.5, 0.42);
    pop(c, t, 0, W / 2, 370, () => drawLogo(c, logo, W / 2, 250, 720));
    pop(c, t, 0.25, W / 2, 740, () => label(c, OFF, 800, 270, RED, 1000), 0.4);
    pop(c, t, 0.5, W / 2, 880, () => label(c, 'NO PRIMEIRO PAGAMENTO', 905, 80));
    pop(c, t, 0.8, W / 2, 1090, () => {
      c.fillStyle = '#fff';
      rounded(c, 110, 985, 860, 210, 40);
      c.fill();
      c.textAlign = 'center';
      c.textBaseline = 'alphabetic';
      c.fillStyle = '#5a5a64';
      c.font = `700 40px ${TEXT}`;
      c.fillText('use o código', W / 2, 1045);
      fitFont(c, art.code.toUpperCase(), 780, 118, 'italic 900', DISPLAY);
      c.fillStyle = '#0b0b0d';
      c.fillText(art.code.toUpperCase(), W / 2, 1158);
    });
    pop(c, t, 1.1, W / 2, 1290, () => {
      c.textAlign = 'center';
      c.textBaseline = 'alphabetic';
      c.fillStyle = '#fff';
      fitFont(c, shortLink(art.link), 960, 50, '800', TEXT);
      c.fillText(shortLink(art.link), W / 2, 1290);
      c.fillStyle = '#c9c9d2';
      c.font = `600 42px ${TEXT}`;
      c.fillText(`Teste ${TRIAL_DAYS} dias grátis, sem cartão`, W / 2, 1365);
      fitFont(c, `Indicação de ${art.name}`, 900, 38, '600', TEXT);
      c.fillStyle = '#9a9aa5';
      c.fillText(`Indicação de ${art.name}`, W / 2, 1430);
    });
  },
};

const hookBubbles = (c: Ctx, t: number) => {
  [
    ['!atk', 300],
    ['!turbo', 760],
    ['!pipa', 420],
  ].forEach(([cmd, x], i) => pop(c, t, 0.95 + i * 0.22, Number(x), 1330 + i * 125, () => bubble(c, i, String(cmd), Number(x), 1285 + i * 125, 54)));
};

const MONTAGE: Clip['id'][] = ['penalty', 'race', 'boss', 'kite', 'royale'];

export const KIT_VIDEOS: KitVideo[] = [
  {
    id: 'chat-no-controle',
    name: 'O chat no controle',
    about: 'Chamada, três minigames e o seu código no fim',
    scenes: [words([['E SE O SEU'], ['CHAT', RED], ['CONTROLASSE'], ['A SUA LIVE?']], hookBubbles), showcase('boss', 2.6), showcase('race', 2.4), showcase('penalty', 2.6), cta],
  },
  {
    id: 'minigames-em-sequencia',
    name: 'Minigames em sequência',
    about: 'Montagem rápida com cinco minigames e o seu código no fim',
    scenes: [...MONTAGE.map((id, i) => beat(id, i, MONTAGE.length)), cta],
  },
];

export const videoSeconds = (v: KitVideo) => v.scenes.reduce((s, x) => s + x.dur, 0);

// ─── Montagem ────────────────────────────────────────────────

const clipUrl = (id: string) => `/parceiros/${id}.webm`;

/** Desenha o vídeo inteiro, quadro a quadro. `onFrame` recebe cada quadro pronto. */
async function play(video: KitVideo, art: PartnerArt, c: CanvasRenderingContext2D, onFrame: (i: number) => Promise<void>) {
  const { ALL_FORMATS, CanvasSink, Input, UrlSource } = await import('mediabunny');
  const [logo] = await Promise.all([loadImage('/logo.png'), loadFonts()]);
  let i = 0;
  for (const scene of video.scenes) {
    const frames = Math.round(scene.dur * FPS);
    const env: Env = { art, logo, frame: null, fw: 0, fh: 0, dur: scene.dur };
    let next: (() => Promise<void>) | null = null;
    let close = () => {};
    if (scene.clip) {
      const input = new Input({ source: new UrlSource(new URL(clipUrl(scene.clip), location.href).href), formats: ALL_FORMATS });
      const track = await input.getPrimaryVideoTrack().catch(() => null);
      if (track && (await track.canDecode())) {
        const sink = new CanvasSink(track, { poolSize: 2 });
        const it = sink.canvasesAtTimestamps(Array.from({ length: frames }, (_, k) => k / FPS));
        next = async () => {
          const r = await it.next();
          // o trecho acabou antes da cena: segura o último quadro
          if (!r.done && r.value) Object.assign(env, { frame: r.value.canvas, fw: r.value.canvas.width, fh: r.value.canvas.height });
        };
        close = () => void it.return();
      } else {
        // navegador sem suporte ao trecho: usa a foto do minigame
        const img = await loadImage(`/games/${scene.clip}.webp`);
        Object.assign(env, { frame: img, fw: img.width, fh: img.height });
      }
    }
    for (let k = 0; k < frames; k++) {
      await next?.();
      c.save();
      scene.draw(c, k / FPS, env);
      c.restore();
      publi(c, W, 24, 190, 44);
      // clarão curto na troca de cena
      if (k < 3 && i > 0) {
        c.fillStyle = `rgba(255,255,255,${0.3 - k * 0.1})`;
        c.fillRect(0, 0, W, H);
      }
      await onFrame(i++);
    }
    close();
  }
}

export interface VideoFile {
  blob: Blob;
  /** false = o navegador não tem H.264; alguns aplicativos podem recusar o arquivo */
  universal: boolean;
}

/** Monta o MP4 no navegador. `progress` vai de 0 a 1. */
export async function renderVideo(video: KitVideo, art: PartnerArt, canvas: HTMLCanvasElement, progress: (p: number) => void, signal?: AbortSignal): Promise<VideoFile> {
  const { BufferTarget, CanvasSource, getFirstEncodableVideoCodec, Mp4OutputFormat, Output } = await import('mediabunny');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d', { alpha: false })!;
  const bitrate = 9_000_000;
  const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: W, height: H, bitrate });
  if (!codec) throw new Error('Este navegador não consegue montar o vídeo. Abra esta página no Chrome ou no Edge atualizado.');
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const source = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: FPS });
  await output.start();
  const total = video.scenes.reduce((n, s) => n + Math.round(s.dur * FPS), 0);
  try {
    await play(video, art, c, async (i) => {
      if (signal?.aborted) throw new DOMException('cancelado', 'AbortError');
      await source.add(i / FPS, 1 / FPS);
      if (i % 5 === 0) {
        progress(i / total);
        // deixa a tela respirar
        await new Promise((r) => setTimeout(r));
      }
    });
    await output.finalize();
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  }
  progress(1);
  return { blob: new Blob([output.target.buffer!], { type: 'video/mp4' }), universal: codec === 'avc' };
}

/** Um quadro parado, para a capa do card. */
export async function drawPoster(video: KitVideo, art: PartnerArt, canvas: HTMLCanvasElement) {
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d', { alpha: false })!;
  const scene = video.scenes.find((s) => s.clip)!;
  const [logo, img] = await Promise.all([loadImage('/logo.png'), loadImage(`/games/${scene.clip}.webp`), loadFonts()]);
  scene.draw(c, scene.dur - 0.1, { art, logo, frame: img, fw: img.width, fh: img.height, dur: scene.dur });
  publi(c, W, 24, 190, 44);
}
