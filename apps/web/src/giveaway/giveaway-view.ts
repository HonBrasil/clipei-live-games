import type { GiveawaySnapshot } from '@clipei/shared';
import type { Sfx } from '../arena/sfx.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clock = (ms: number) => {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
const ROW_H = 74;

/**
 * Sorteio do Chat no OBS:
 *  - inscrições: cartão compacto num canto (prêmio, comando, inscritos, tempo);
 *  - roleta: cartão grande no centro com os nomes passando até parar no ganhador;
 *  - ganhador: nome grande, confete e contagem para responder no chat.
 */
export class GiveawayView {
  private s: GiveawaySnapshot | null = null;
  private offset = 0;
  private rolledId = 0;
  private revealedKey = '';
  private reelStart = 0;
  private reelEl: HTMLElement | null = null;
  private lastTick = -1;
  private claimSpan = 1;
  private lastWinHtml = '';

  constructor(
    private corner: HTMLElement,
    private center: HTMLElement,
    private sfx: Sfx | null,
    private confetti: () => void,
  ) {
    const loop = () => {
      this.frame();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  setState(next: GiveawaySnapshot) {
    this.s = next;
    this.offset = next.serverNow - Date.now();
    const st = next.status;

    // cartão do canto: inscrições abertas, encerradas e o resumo final
    const showCorner = st === 'open' || st === 'closed' || st === 'done';
    this.corner.hidden = !showCorner;
    this.corner.className = `gw-corner gw-${next.corner}`;
    if (showCorner) {
      const winners = next.winners.filter((w) => w.claimed !== false);
      this.corner.innerHTML =
        st === 'done'
          ? `<header><b>🏁 Sorteio encerrado</b></header>
             <p class="gw-prize">${esc(next.prize)}</p>
             <p class="gw-sub">${winners.length ? `${winners.length === 1 ? 'Ganhador' : 'Ganhadores'}:` : 'Sem ganhador'}</p>
             <ul class="gw-winners">${winners.map((w) => `<li>🎉 ${esc(w.name)}</li>`).join('')}</ul>`
          : `<header><b>🎁 Sorteio</b><em data-k="t">${st === 'closed' ? 'Fechado' : ''}</em></header>
             <p class="gw-prize">${esc(next.prize)}</p>
             ${
               st === 'open'
                 ? `<p class="gw-join">Digite <kbd>!${esc(next.command)}</kbd> para entrar${next.coinTicket ? ` <small>(+ingressos com moedas)</small>` : ''}</p>`
                 : `<p class="gw-join">Inscrições encerradas · a roleta vem aí!</p>`
             }
             <div class="gw-count"><b>${next.entries}</b> ${next.entries === 1 ? 'pessoa' : 'pessoas'}${next.tickets !== next.entries ? ` · ${next.tickets} ingressos` : ''}</div>
             <div class="gw-recent">${next.recent
               .slice(0, 5)
               .map((n) => `<span>${esc(n)}</span>`)
               .join('')}</div>`;
    }

    // centro: roleta e ganhador
    const showCenter = st === 'rolling' || st === 'winner';
    this.center.hidden = !showCenter;
    if (st === 'rolling' && next.rollId !== this.rolledId) {
      this.rolledId = next.rollId;
      this.revealedKey = '';
      this.reelStart = Date.now();
      this.lastTick = -1;
      this.center.innerHTML = `<div class="gw-card">
        <p class="gw-kicker">🎁 Sorteando</p>
        <p class="gw-title">${esc(next.prize)}</p>
        <div class="gw-reel"><div class="gw-reel-list">${next.reel.map((n) => `<div>${esc(n)}</div>`).join('')}</div><i></i></div>
        <p class="gw-foot">${next.entries} ${next.entries === 1 ? 'pessoa' : 'pessoas'} · ${next.tickets} ingressos</p>
      </div>`;
      this.reelEl = this.center.querySelector('.gw-reel-list');
      this.sfx?.play('warn');
    }
    if (st === 'winner') {
      const w = next.winners[next.winners.length - 1];
      if (w && w.key + next.rollId !== this.revealedKey) {
        this.revealedKey = w.key + next.rollId;
        this.reelEl = null;
        this.claimSpan = w.claimEndsAt ? Math.max(1, w.claimEndsAt - next.serverNow) : 1;
        this.sfx?.play('victory');
        this.confetti();
      }
      if (w) {
        const confirmed = next.winners.filter((x) => x.claimed === true).length;
        const html = `<div class="gw-card gw-win ${w.claimed === true ? 'is-ok' : w.claimed === false ? 'is-out' : ''}">
          <p class="gw-kicker">🎉 ${next.winnersWanted > 1 ? `Ganhador ${Math.min(confirmed + (w.claimed === true ? 0 : 1), next.winnersWanted)} de ${next.winnersWanted}` : 'Temos um ganhador!'}</p>
          <p class="gw-name">${esc(w.name)}</p>
          <p class="gw-title">${esc(next.prize)}</p>
          ${
            w.claimed === true
              ? `<p class="gw-claim ok">✅ Confirmou no chat${w.message ? `: <q>${esc(w.message)}</q>` : '!'}</p>`
              : w.claimed === false
                ? `<p class="gw-claim out">⏰ Não respondeu a tempo</p>`
                : w.claimEndsAt
                  ? `<p class="gw-claim">Responda no chat para confirmar <em data-k="c"></em></p><div class="gw-bar"><i data-k="b"></i></div>`
                  : ''
          }
        </div>`;
        // só redesenha quando muda (para a animação de entrada não repetir)
        if (html !== this.lastWinHtml) {
          this.lastWinHtml = html;
          this.center.innerHTML = html;
        }
      }
    }
  }

  private frame() {
    const s = this.s;
    if (!s) return;
    const now = Date.now() + this.offset;
    const t = this.corner.querySelector<HTMLElement>('[data-k="t"]');
    if (t && s.status === 'open') t.textContent = s.endsAt ? clock(s.endsAt - now) : 'Aberto';

    // roleta: desacelera até parar no último nome
    if (s.status === 'rolling' && this.reelEl && s.rollEndsAt) {
      const total = Math.max(1, s.rollEndsAt - s.serverNow);
      const p = Math.min(1, (Date.now() - this.reelStart) / total);
      const eased = 1 - Math.pow(1 - p, 4);
      const last = s.reel.length - 1;
      const pos = eased * last;
      this.reelEl.style.transform = `translateY(${-(pos * ROW_H) + ROW_H}px)`;
      const idx = Math.floor(pos);
      if (idx !== this.lastTick) {
        this.lastTick = idx;
        if (p < 1) this.sfx?.play('hit');
      }
    }

    // contagem para o ganhador responder
    const w = s.winners[s.winners.length - 1];
    if (s.status === 'winner' && w?.claimEndsAt && w.claimed === null) {
      const c = this.center.querySelector<HTMLElement>('[data-k="c"]');
      const b = this.center.querySelector<HTMLElement>('[data-k="b"]');
      const left = w.claimEndsAt - now;
      if (c) c.textContent = clock(left);
      if (b) {
        b.style.width = `${Math.max(0, Math.min(100, (left / this.claimSpan) * 100))}%`;
      }
    }
  }
}
