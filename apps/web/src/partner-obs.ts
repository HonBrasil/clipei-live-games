import './styles/partner-obs.css';
import { cleanPartnerCode, GAMES } from '@clipei/shared';
import { OFF, qrSvg, shortLink } from './partner/kit.ts';

// ─── Arte do parceiro para o OBS ─────────────────────────────
// Fonte de navegador com fundo transparente. Parâmetros da URL:
// ?c=codigo     código do parceiro
// &f=card       formato: faixa (padrão) ou card
// &a=10         aparece a cada 10 minutos (0 = sempre na tela)
// &d=20         quantos segundos fica na tela
// &preview=1    prévia do painel: sempre visível

const params = new URLSearchParams(location.search);
const code = cleanPartnerCode(params.get('c'));
const card = params.get('f') === 'card';
const preview = params.get('preview') === '1';
const num = (k: string, def: number, min: number, max: number) => {
  const raw = params.get(k);
  const n = Number(raw);
  return raw === null || !Number.isFinite(n) ? def : Math.min(max, Math.max(min, n));
};
const everyMs = num('a', 10, 0, 120) * 60_000;
const showMs = num('d', 20, 8, 120) * 1000;
const always = preview || everyMs === 0;

const SHOTS = ['boss', 'race', 'kite', 'penalty', 'royale'];
/** Uma cena a cada 4 s: a chamada e a oferta se alternam. */
const SCENE_MS = 4000;

const art = document.getElementById('art')!;
const size = card ? { w: 420, h: 560 } : { w: 580, h: 64 };

/** A arte tem tamanho fixo e acompanha o tamanho da fonte no OBS. */
function fit() {
  const s = Math.min(innerWidth / (size.w + 24), innerHeight / (size.h + 24));
  art.style.transform = `translate(-50%, -50%) scale(${s})`;
}

/** Código ou link compridos: diminui a letra até caber. */
function shrink() {
  const wasHidden = art.hidden;
  art.hidden = false;
  art.querySelectorAll<HTMLElement>('.pa-link, .pa-qr span, .pa-code, .pa-faixa .pa-line b, .pa-faixa .pa-line strong').forEach((box) => {
    box.style.fontSize = '';
    const inner = box.firstElementChild instanceof HTMLElement ? box.firstElementChild : box;
    inner.style.fontSize = '';
    const need = Math.max(box.scrollWidth, inner.offsetWidth);
    if (need > box.clientWidth + 1) inner.style.fontSize = `${(parseFloat(getComputedStyle(inner).fontSize) * box.clientWidth) / need}px`;
  });
  art.hidden = wasHidden;
}

function build(partner: string) {
  const link = `${location.origin}/p/${partner}`;
  const shots = SHOTS.map((id) => `<img src="/games/${id}.webp" alt="" />`).join('');
  art.className = `pa ${card ? 'pa-card' : 'pa-faixa'}`;
  art.style.width = `${size.w}px`;
  art.style.height = `${size.h}px`;
  // `partner` só tem letras, números e _ (cleanPartnerCode)
  const [host, path] = shortLink(link).split('/p/');
  if (!card) {
    // faixa fina: sem foto nem QR code, para não cobrir a live
    art.innerHTML = `
    <div class="pa-box">
      <i class="pa-shine"></i>
      <img class="pa-logo" src="/logo.png" alt="Clipei Live Games" />
      <div class="pa-lines">
        <p class="pa-line"><b><span>Seu chat no</span></b><strong><span>controle da live</span></strong></p>
        <p class="pa-line"><b><span>No primeiro pagamento</span></b><strong class="pa-off"><span>${OFF}</span></strong></p>
        <p class="pa-line"><b><span>${host}</span></b><strong><span>/p/${path}</span></strong></p>
      </div>
      <div class="pa-code"><span>${partner.toUpperCase()}</span></div>
      <em class="pa-publi">PUBLICIDADE</em>
    </div>`;
    return;
  }
  art.innerHTML = `
    <div class="pa-box">
      <i class="pa-shine"></i>
      <div class="pa-shots">${shots}<b class="pa-game"></b></div>
      <div class="pa-copy">
        <img class="pa-logo" src="/logo.png" alt="Clipei Live Games" />
        <div class="pa-lines">
          <p class="pa-line"><b>Seu chat no</b><strong>controle da live</strong></p>
          <p class="pa-line"><strong class="pa-off">${OFF}</strong><b>no primeiro pagamento</b></p>
        </div>
        <div class="pa-link"><span>${shortLink(link)}</span></div>
      </div>
      <div class="pa-qr">${qrSvg(link)}<span><i>Código <b>${partner.toUpperCase()}</b></i></span></div>
      <em class="pa-publi">PUBLICIDADE</em>
    </div>`;
}

let scene = 0;
function nextScene() {
  const imgs = art.querySelectorAll('.pa-shots img');
  imgs.forEach((el, i) => el.classList.toggle('on', i === scene % imgs.length));
  const lines = art.querySelectorAll('.pa-line');
  lines.forEach((el, i) => el.classList.toggle('on', i === scene % lines.length));
  const game = art.querySelector('.pa-game');
  if (game) game.textContent = GAMES.find((g) => g.id === SHOTS[scene % SHOTS.length])?.name ?? '';
  scene++;
}

let scenes = 0;
let hideTimer = 0;
function show() {
  if (!active) return;
  art.hidden = false;
  scene = 0;
  nextScene();
  clearInterval(scenes);
  scenes = window.setInterval(nextScene, SCENE_MS);
  // um quadro com a arte fora da tela, para a entrada animar
  requestAnimationFrame(() => requestAnimationFrame(() => art.classList.add('in')));
  clearTimeout(hideTimer);
  if (!always) hideTimer = window.setTimeout(hide, showMs);
}
function hide() {
  art.classList.remove('in');
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    art.hidden = true;
    clearInterval(scenes);
  }, 900);
}

/** Parceria encerrada: a arte sai da tela sozinha. Sem internet, continua como estava. */
let active = false;
async function check() {
  if (!code) return;
  try {
    const res = await fetch(`/api/public/partner/${code}`);
    if (res.ok && !active) {
      active = true;
      show();
    } else if (res.status === 404 && active) {
      active = false;
      hide();
    }
  } catch {
    /* tenta de novo na próxima conferência */
  }
}

if (code) {
  build(code);
  fit();
  shrink();
  void document.fonts.ready.then(shrink);
  addEventListener('resize', fit);
  void check();
  setInterval(() => void check(), 5 * 60_000);
  if (!always) setInterval(show, everyMs);
}
