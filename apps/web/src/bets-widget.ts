import type { BetsSnapshot } from '@clipei/shared';

const nf = new Intl.NumberFormat('pt-BR');
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const GAME: Record<BetsSnapshot['game'], string> = { duel: 'Duelo', penalty: 'Pênaltis', race: 'Corrida' };

/** Faixa dos palpites no topo do overlay: bolo por opção, contagem e resultado. */
export class BetsWidget {
  private el: HTMLElement | null = null;
  private state: BetsSnapshot | null = null;
  private offset = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  render(s: BetsSnapshot | null) {
    this.state = s;
    if (!s) {
      this.el?.classList.add('out');
      const el = this.el;
      setTimeout(() => el?.remove(), 400);
      this.el = null;
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      return;
    }
    this.offset = s.serverNow - Date.now();
    if (!this.el) {
      this.el = document.createElement('div');
      this.el.className = 'bets-strip';
      document.body.append(this.el);
      this.timer = setInterval(() => this.paint(), 1000);
    }
    this.paint();
  }

  private paint() {
    const s = this.state;
    if (!s || !this.el) return;
    const left = s.closesAt ? Math.max(0, Math.ceil((s.closesAt - (Date.now() + this.offset)) / 1000)) : null;
    const opts = (s.game === 'race' ? [...s.options].sort((a, b) => b.pool - a.pool).slice(0, 3) : s.options).filter((o) => s.game !== 'race' || o.pool > 0);
    const max = Math.max(1, ...opts.map((o) => o.pool));
    let body = '';
    if (s.status === 'settled' || s.status === 'refunded') {
      const w = s.options.find((o) => o.id === s.winner);
      body =
        s.status === 'refunded'
          ? `<span class="bs-res">Palpites devolvidos</span>`
          : s.top.length
            ? `<span class="bs-res">Deu <b>${esc(w?.label ?? '?')}</b>!</span>${s.top.map((t) => `<span class="bs-win">${esc(t.name)} <b>+${nf.format(t.won)}</b></span>`).join('')}`
            : `<span class="bs-res">Deu <b>${esc(w?.label ?? '?')}</b>: ninguém acertou</span>`;
    } else {
      body = opts.length
        ? opts
            .map(
              (o, i) =>
                `<span class="bs-opt${s.winner === o.id ? ' win' : ''}"><i>${s.game === 'penalty' ? (i ? 'B' : 'A') : s.game === 'duel' ? i + 1 : ''}</i><b>${esc(o.label)}</b><em style="--w:${Math.round((o.pool / max) * 100)}%"></em><small>${nf.format(o.pool)} · ${o.people}</small></span>`,
            )
            .join('')
        : `<span class="bs-res">Digite <b>!palpite</b> nome do piloto e o valor</span>`;
    }
    const tag = s.status === 'open' ? (left !== null ? `fecha em ${left}s` : 'abertos') : s.status === 'closed' ? 'fechados' : '';
    this.el.className = `bets-strip ${s.status}`;
    this.el.innerHTML = `<span class="bs-head">${esc(s.emoji)} Palpites · ${GAME[s.game]}${tag ? ` <small>${tag}</small>` : ''}</span>${body}<span class="bs-pool">bolo <b>${nf.format(s.pool)}</b> ${esc(s.emoji)}</span>`;
  }
}
