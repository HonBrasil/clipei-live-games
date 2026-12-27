import type { Output as MediaOutput } from 'mediabunny';

/** Montagem do arquivo de vídeo no navegador do parceiro (WebCodecs): nada passa pelo servidor. */

export interface VideoFile {
  blob: Blob;
  /** false = o navegador não tem H.264; alguns aplicativos podem recusar o arquivo */
  universal: boolean;
}

export interface EncodeOptions {
  canvas: HTMLCanvasElement;
  fps: number;
  /** total de quadros */
  total: number;
  bitrate: number;
  /** true = WebM com transparência (OBS); false = MP4 (redes sociais) */
  transparent?: boolean;
  progress: (p: number) => void;
  signal?: AbortSignal;
  /** Desenha os quadros em ordem e chama `add` a cada quadro pronto. */
  frames: (add: (i: number) => Promise<void>) => Promise<void>;
}

/** `progress` vai de 0 a 1. */
export async function encodeCanvas({ canvas, fps, total, bitrate, transparent = false, progress, signal, frames }: EncodeOptions): Promise<VideoFile> {
  const { BufferTarget, CanvasSource, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, WebMOutputFormat } = await import('mediabunny');
  const size = { width: canvas.width, height: canvas.height, bitrate };
  // o OBS lê a transparência do WebM em VP9 e em VP8
  const codec = await getFirstEncodableVideoCodec(transparent ? ['vp9', 'vp8'] : ['avc', 'hevc', 'vp9', 'av1'], size);
  if (!codec) throw new Error('Este navegador não consegue montar o vídeo. Abra esta página no Chrome ou no Edge atualizado.');
  const target = new BufferTarget();
  const output: MediaOutput = new Output({ format: transparent ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2, alpha: transparent ? 'keep' : 'discard' });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();
  try {
    await frames(async (i) => {
      if (signal?.aborted) throw new DOMException('cancelado', 'AbortError');
      await source.add(i / fps, 1 / fps);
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
  return { blob: new Blob([target.buffer!], { type: transparent ? 'video/webm' : 'video/mp4' }), universal: codec === 'avc' };
}
