import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { PARTNER_DISCOUNT, PARTNER_LINK_DAYS, PARTNER_REWARD_DAYS, TIER_INFO, type PartnerView } from '@clipei/shared';
import { api, nf } from '../api.ts';
import { Card, Check, Options } from '../components/ui.tsx';
import { useApp } from '../state.tsx';
import { download, KIT_CLEAR, KIT_IMAGES, qrSvg, renderImage, type KitImage, type PartnerArt } from '../../partner/kit.ts';
import { KIT_LOOPS, LOOP, prepareLoop, renderLoop, type KitLoop } from '../../partner/loop.ts';
import { drawPoster, KIT_VIDEOS, renderVideo, videoSeconds, type KitVideo } from '../../partner/video.ts';

const PCT = `${Math.round(PARTNER_DISCOUNT * 100)}%`;

/** Área do parceiro: só aparece para quem a Clipei convidou no Admin. */
export function PartnerPage() {
  const { me, toast, refresh } = useApp();
  const [data, setData] = useState<PartnerView | null>(null);
  const [error, setError] = useState('');
  const invited = Boolean(me?.partner);
  useEffect(() => {
    if (!invited) return;
    const load = () =>
      api<PartnerView>('/api/partner')
        .then((d) => (setData(d), setError('')))
        .catch((e: Error) => setError(e.message));
    void load();
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), 60_000);
    return () => clearInterval(t);
  }, [invited]);

  if (me && !invited) return <Navigate to="/app" replace />;
  if (error && !data)
    return (
      <div className="banner error">
        <div className="grow">
          <b>Não deu para abrir a área de parceiros</b>
          <span>{error}</span>
        </div>
      </div>
    );
  if (!data) return <div className="loading">Carregando…</div>;

  return (
    <>
      <section className="hero">
        <div>
          <h1>
            Par<span>ceiros</span>
          </h1>
          <p>
            Divulgue o seu link: quem assina por ele paga {PCT} menos no primeiro pagamento, e você ganha {PARTNER_REWARD_DAYS} dias do Completo por pessoa.
          </p>
        </div>
      </section>
      {data.acceptedAt === null ? (
        <Rules
          onAccept={async () => {
            try {
              setData(await api<PartnerView>('/api/partner/accept', {}));
              toast('Parceria ativada. Boas-vindas! 🎉', 'ok');
              void refresh();
            } catch (err) {
              toast((err as Error).message, 'err');
            }
          }}
        />
      ) : (
        <Area data={data} />
      )}
    </>
  );
}

const RULES = [
  `Quem assina pelo seu link ou código paga ${PCT} menos no primeiro pagamento do Essencial ou do Completo. Os passes não entram.`,
  `Você ganha ${PARTNER_REWARD_DAYS} dias do Completo por pessoa que assinar, na hora em que o pagamento é confirmado. Se o pagamento for devolvido, os dias saem.`,
  'Avise que é publicidade sempre que divulgar o link, como manda o Conar. As artes já vêm com o aviso.',
  'Apresente a plataforma como ferramenta de interação para lives. Não associe a marca a apostas, cassino, rifas ou promessa de dinheiro.',
  'Não use o próprio link, não crie contas para ganhar dias e não envie spam. A Clipei pode encerrar a parceria se isso acontecer.',
];

function Rules({ onAccept }: { onAccept: () => Promise<void> }) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <div className="narrow-wide">
      <Card title="Você recebeu um convite de parceria" subtitle="Leia as regras para liberar o seu link e as artes">
        <ul className="partner-rules">
          {RULES.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <Check checked={ok} onChange={setOk}>
          Li e aceito as regras da parceria
        </Check>
        <button
          className="btn primary partner-accept"
          disabled={!ok || busy}
          onClick={() => {
            setBusy(true);
            void onAccept().finally(() => setBusy(false));
          }}
        >
          Ativar minha parceria
        </button>
      </Card>
    </div>
  );
}

function useCopy() {
  const { toast } = useApp();
  return async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(done, 'ok');
    } catch {
      toast('O navegador não deixou copiar. Selecione o texto e copie.', 'err');
    }
  };
}

function Area({ data }: { data: PartnerView }) {
  const copy = useCopy();
  const art = useMemo<PartnerArt>(() => ({ name: data.name, code: data.code, link: data.link }), [data.name, data.code, data.link]);
  const approved = data.sales.filter((s) => s.status === 'approved').length;
  return (
    <>
      <div className="kpis">
        <Kpi label="Visitas no link" value={data.clicks} hint="Uma por pessoa por dia" />
        <Kpi label="Contas pelo link" value={data.signups} hint="Entraram no painel" />
        <Kpi label="Assinaturas" value={approved} hint="Primeiro pagamento confirmado" />
        <Kpi label="Dias ganhos" value={data.daysEarned} hint="Do plano Completo" />
      </div>

      <div className="grid">
        <Card title="Seu link" subtitle={`A indicação vale por ${PARTNER_LINK_DAYS} dias depois do clique`}>
          <div className="partner-link">
            <div className="partner-qr" dangerouslySetInnerHTML={{ __html: qrSvg(data.link) }} />
            <div className="grow">
              <div className="copy-row">
                <input className="input" readOnly value={data.link} onFocus={(e) => e.currentTarget.select()} aria-label="Seu link de parceiro" />
                <button className="btn primary" onClick={() => void copy(data.link, 'Link copiado!')}>
                  Copiar
                </button>
              </div>
              <div className="partner-code">
                <span>Código para digitar na página do Plano</span>
                <button type="button" onClick={() => void copy(data.code.toUpperCase(), 'Código copiado!')} title="Copiar o código">
                  {data.code.toUpperCase()}
                </button>
              </div>
            </div>
          </div>
        </Card>
        <Card title="Assinaturas pelo seu link" subtitle="Os dias entram sozinhos no seu plano">
          {data.sales.length ? (
            <ul className="partner-sales">
              {data.sales.map((s) => (
                <li key={s.at} className={s.status}>
                  <span>
                    <b>
                      {TIER_INFO[s.plan].name} {s.cycle === 'yearly' ? 'anual' : 'mensal'}
                    </b>
                    <small>{new Date(s.at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}</small>
                  </span>
                  <em>{s.status === 'approved' ? `+${s.days} dias` : 'devolvida'}</em>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Nenhuma assinatura ainda. Coloque a arte no OBS e deixe o link na descrição da live.</p>
          )}
        </Card>
      </div>

      <ObsArt code={data.code} />

      <div className="plans-head">
        <h2>Vídeos em loop para o OBS</h2>
        <p className="muted">
          Fundo transparente, sem som e com o seu link e código. No OBS: Fontes → + → Fonte de mídia → escolha o arquivo e marque a opção de repetir (loop). Use pequeno, num canto ou no rodapé: em
          tela cheia vira comercial, e isso pode dar problema com as regras da Twitch e do YouTube.
        </p>
      </div>
      <div className="kit-grid loops">
        {KIT_LOOPS.map((l) => (
          <LoopCard key={l.id} loop={l} art={art} />
        ))}
      </div>

      <div className="plans-head">
        <h2>Artes com fundo transparente</h2>
        <p className="muted">Imagens PNG para pôr por cima da live, da câmera ou das suas cenas. No OBS: Fontes → + → Imagem.</p>
      </div>
      <div className="kit-grid">
        {KIT_CLEAR.map((k) => (
          <ImageCard key={k.id} kit={k} art={art} />
        ))}
      </div>

      <Texts data={data} />

      <div className="plans-head">
        <h2>Imagens</h2>
        <p className="muted">Já saem com o seu código, link e QR code.</p>
      </div>
      <div className="kit-grid">
        {KIT_IMAGES.map((k) => (
          <ImageCard key={k.id} kit={k} art={art} />
        ))}
      </div>

      <div className="plans-head">
        <h2>Vídeos para Reels, Shorts e TikTok</h2>
        <p className="muted">
          Montados no seu navegador, com o seu código no fim. Vêm sem som: escolha a música no aplicativo. Use nas redes, não dentro da live. Para o OBS, use os vídeos em loop.
        </p>
      </div>
      <div className="kit-grid videos">
        {KIT_VIDEOS.map((v) => (
          <VideoCard key={v.id} video={v} art={art} />
        ))}
      </div>
    </>
  );
}

function Kpi({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="kpi">
      <span>{label}</span>
      <b>{nf.format(value)}</b>
      <small>{hint}</small>
    </div>
  );
}

/** Fonte de navegador com a arte animada. */
function ObsArt({ code }: { code: string }) {
  const copy = useCopy();
  const [format, setFormat] = useState<'faixa' | 'card'>('faixa');
  const [every, setEvery] = useState(10);
  const [secs, setSecs] = useState(20);
  const url = `${location.origin}/parceiro.html?c=${code}&f=${format}&a=${every}&d=${secs}`;
  const size = format === 'faixa' ? '604 × 88' : '440 × 580';
  return (
    <section className="partner-obs">
      <Card title="Arte animada para o OBS" subtitle="Fundo transparente, com o seu link e código">
        <div className="partner-obs-grid">
          <div className={`partner-stage ${format}`}>
            <iframe key={format} title="Prévia da arte do OBS" src={`/parceiro.html?c=${code}&f=${format}&preview=1`} />
          </div>
          <div>
            <div className="field">
              <span className="field-label">Formato</span>
              <Options
                name="art-format"
                value={format}
                onChange={setFormat}
                options={[
                  { value: 'faixa', label: 'Faixa', hint: 'Fina, embaixo ou no topo' },
                  { value: 'card', label: 'Card', hint: 'No canto, com QR code' },
                ]}
              />
            </div>
            <div className="partner-obs-row">
              <label className="field">
                <span className="field-label">Aparece</span>
                <select className="input" value={every} onChange={(e) => setEvery(Number(e.target.value))}>
                  {[5, 10, 15, 20, 30, 60].map((m) => (
                    <option key={m} value={m}>
                      a cada {m} min
                    </option>
                  ))}
                  <option value={0}>sempre na tela</option>
                </select>
              </label>
              <label className="field">
                <span className="field-label">Fica na tela</span>
                <select className="input" value={secs} disabled={every === 0} onChange={(e) => setSecs(Number(e.target.value))}>
                  {[12, 20, 30, 45].map((s) => (
                    <option key={s} value={s}>
                      {s} segundos
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="copy-row">
              <input className="input" readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Link da arte para o OBS" />
              <button className="btn primary" onClick={() => void copy(url, 'Link do OBS copiado!')}>
                Copiar
              </button>
            </div>
            <p className="muted foot-note">
              No OBS: Fontes → + → Navegador → cole o link. Largura e altura: {size}. A arte aparece assim que a fonte abre e depois no intervalo escolhido. Mudou uma opção aqui? Copie o link de novo.
            </p>
          </div>
        </div>
      </Card>
    </section>
  );
}

function Texts({ data }: { data: PartnerView }) {
  const copy = useCopy();
  const texts = [
    {
      title: 'Descrição e painel do canal',
      text: `Quer minigames que o seu chat controla ao vivo? Conheça a Clipei Live Games, ferramenta de interação para lives na Twitch, Kick e YouTube. Teste 7 dias grátis, sem cartão, e tenha ${PCT} de desconto no primeiro pagamento pelo meu link: ${data.link} #publi`,
    },
    { title: 'Mensagem para o chat', text: `Faz live? Seu chat pode controlar minigames na tela com a Clipei Live Games. Pelo meu link você tem ${PCT} de desconto no primeiro pagamento: ${data.link} #publi` },
  ];
  return (
    <div className="grid partner-texts">
      {texts.map((t) => (
        <Card
          key={t.title}
          title={t.title}
          subtitle="Texto pronto, já com o aviso de publicidade"
          right={
            <button className="btn sm" onClick={() => void copy(t.text, 'Texto copiado!')}>
              Copiar
            </button>
          }
        >
          <p className="partner-text">{t.text}</p>
        </Card>
      ))}
    </div>
  );
}

function ImageCard({ kit, art }: { kit: KitImage; art: PartnerArt }) {
  const { toast } = useApp();
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    renderImage(kit, art)
      .then((c) => {
        if (!alive) return;
        box.current?.replaceChildren(c);
        setCanvas(c);
      })
      .catch((e: Error) => alive && toast(e.message, 'err'));
    return () => {
      alive = false;
    };
  }, [kit, art, toast]);
  return (
    <article className="kit-card">
      <div className={`kit-shot${kit.clear ? ' clear' : ''}`} ref={box} role="img" aria-label={`Prévia: ${kit.name}`} />
      <div className="kit-info">
        <b>{kit.name}</b>
        <span>{kit.use}</span>
        <button className="btn block" disabled={!canvas} onClick={() => canvas?.toBlob((b) => b && download(b, `clipei-${art.code}-${kit.id}.png`), 'image/png')}>
          Baixar imagem
        </button>
      </div>
    </article>
  );
}

/** Prévia ao vivo no próprio card; o arquivo só é montado quando a pessoa pede. */
function LoopCard({ loop, art }: { loop: KitLoop; art: PartnerArt }) {
  const { toast } = useApp();
  const canvas = useRef<HTMLCanvasElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [ready, setReady] = useState<{ blob: Blob; art: PartnerArt } | null>(null);
  const busy = progress !== null;
  useEffect(() => {
    const el = canvas.current;
    if (!el || busy) return;
    let alive = true;
    let visible = true;
    let raf = 0;
    const seen = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    seen.observe(el);
    prepareLoop(loop, art, el)
      .then((draw) => {
        if (!alive) return;
        const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
        draw(1);
        const tick = (now: number) => {
          if (!alive) return;
          if (visible) draw(now / 1000);
          raf = requestAnimationFrame(tick);
        };
        if (!still) tick(performance.now());
      })
      .catch((e: Error) => alive && toast(e.message, 'err'));
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      seen.disconnect();
    };
  }, [loop, art, busy, toast]);
  useEffect(() => () => abort.current?.abort(), [loop, art]);

  const save = (blob: Blob) => download(blob, `clipei-${art.code}-${loop.id}.webm`);
  async function make() {
    if (ready?.art === art) return save(ready.blob);
    abort.current = new AbortController();
    setProgress(0);
    try {
      const { blob } = await renderLoop(loop, art, setProgress, abort.current.signal);
      setReady({ blob, art });
      save(blob);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') toast((err as Error).message || 'Não deu para montar o vídeo.', 'err');
    } finally {
      setProgress(null);
    }
  }
  const pct = progress === null ? null : Math.round(progress * 100);
  return (
    <article className="kit-card">
      <div className="kit-shot clear">
        <canvas ref={canvas} role="img" aria-label={`Prévia: ${loop.name}`} />
        {pct !== null && (
          <div className="kit-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
      <div className="kit-info">
        <b>{loop.name}</b>
        <span>
          {loop.about} · {LOOP.seconds} s · {Math.round((loop.w * loop.scale) / 2) * 2} × {Math.round((loop.h * loop.scale) / 2) * 2}
        </span>
        <button className="btn primary block" disabled={busy} onClick={() => void make()}>
          {pct === null ? 'Baixar loop (WebM)' : `Montando… ${pct}%`}
        </button>
        {busy && <span>Deixe esta aba aberta na frente até terminar.</span>}
      </div>
    </article>
  );
}

function VideoCard({ video, art }: { video: KitVideo; art: PartnerArt }) {
  const { toast } = useApp();
  const canvas = useRef<HTMLCanvasElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [file, setFile] = useState<{ url: string; blob: Blob; universal: boolean } | null>(null);
  useEffect(() => {
    if (canvas.current) drawPoster(video, art, canvas.current).catch(() => {});
    return () => abort.current?.abort();
  }, [video, art]);
  useEffect(() => () => void (file && URL.revokeObjectURL(file.url)), [file]);

  async function make() {
    if (!canvas.current) return;
    abort.current = new AbortController();
    setProgress(0);
    try {
      const out = await renderVideo(video, art, canvas.current, setProgress, abort.current.signal);
      setFile({ ...out, url: URL.createObjectURL(out.blob) });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') toast((err as Error).message || 'Não deu para montar o vídeo.', 'err');
    } finally {
      setProgress(null);
    }
  }
  const pct = progress === null ? null : Math.round(progress * 100);
  return (
    <article className="kit-card">
      <div className="kit-shot video">
        <canvas ref={canvas} hidden={!!file} aria-label={`Prévia: ${video.name}`} />
        {file && <video src={file.url} controls autoPlay muted loop playsInline />}
        {pct !== null && (
          <div className="kit-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
      <div className="kit-info">
        <b>{video.name}</b>
        <span>
          {video.about} · {Math.round(videoSeconds(video))} s · 1080 × 1920
        </span>
        {file ? (
          <button className="btn primary block" onClick={() => download(file.blob, `clipei-${art.code}-${video.id}.mp4`)}>
            Baixar vídeo (MP4)
          </button>
        ) : (
          <button className="btn primary block" disabled={pct !== null} onClick={() => void make()}>
            {pct === null ? 'Montar meu vídeo' : `Montando… ${pct}%`}
          </button>
        )}
        {pct !== null && <span>Deixe esta aba aberta na frente até terminar.</span>}
        {file && !file.universal && <span>Seu navegador não gera o formato mais aceito. Se o aplicativo recusar o arquivo, monte de novo no Chrome ou no Edge do computador.</span>}
      </div>
    </article>
  );
}
