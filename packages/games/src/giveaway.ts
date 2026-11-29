import { parseCommand, type ChatEvent, type GiveawayConfig, type GiveawayHistoryItem, type GiveawaySnapshot, type GiveawayStatus, type GiveawayWinner, type Platform } from '@clipei/shared';

/** Tempo da roleta girando na tela antes de mostrar o ganhador. */
export const GIVEAWAY_ROLL_MS = 6000;
/** Depois de terminar, o resultado fica na tela por um tempo. */
const DONE_SHOW_MS = 15_000;
const REEL_LEN = 36;

interface Entrant {
  key: string;
  name: string;
  platform: Platform;
  tickets: number;
  at: number;
}

export type GiveawayChatResult =
  | { type: 'none' }
  | { type: 'entered'; name: string; tickets: number; first: boolean }
  | { type: 'denied'; name: string; reason: string }
  | { type: 'claimed'; winner: GiveawayWinner }
  | { type: 'status' };

/** Sorteia um número em [0, n) com qualidade criptográfica quando disponível. */
function defaultRandom(n: number) {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.getRandomValues) {
    const buf = new Uint32Array(1);
    // rejeição para não ter viés
    const limit = Math.floor(0x1_0000_0000 / n) * n;
    do c.getRandomValues(buf);
    while (buf[0] >= limit);
    return buf[0] % n;
  }
  return Math.floor(Math.random() * n);
}

/**
 * Sorteio do Chat: inscrição por comando, ingressos com peso (sub com mais
 * sorte, ingresso extra pago com moedas), roleta, vários ganhadores e
 * confirmação no chat.
 */
export class Giveaway {
  status: GiveawayStatus = 'idle';
  prize = '';
  private cfg: GiveawayConfig | null = null;
  private entrants = new Map<string, Entrant>();
  private recent: string[] = [];
  endsAt: number | null = null;
  winners: GiveawayWinner[] = [];
  private reel: string[] = [];
  private rollId = 0;
  rollEndsAt: number | null = null;
  private doneAt = 0;
  /** O que aconteceu no último update (para a sala anunciar). */
  events: ('closed' | 'revealed' | 'claim-expired' | 'idle')[] = [];
  dirty = false;

  constructor(private random: (n: number) => number = defaultRandom) {}

  get isActive() {
    return this.status !== 'idle';
  }

  get current(): GiveawayWinner | null {
    return this.winners[this.winners.length - 1] ?? null;
  }

  get command() {
    return this.cfg?.command ?? 'participar';
  }

  open(prize: string, cfg: GiveawayConfig, now: number): string | null {
    if (this.status !== 'idle' && this.status !== 'done') return 'Já tem um sorteio rolando. Encerre antes de abrir outro.';
    const p = prize.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!p) return 'Escreva o prêmio do sorteio.';
    this.cfg = cfg;
    this.prize = p;
    this.entrants.clear();
    this.recent = [];
    this.winners = [];
    this.reel = [];
    this.rollEndsAt = null;
    this.endsAt = cfg.minutes > 0 ? now + cfg.minutes * 60_000 : null;
    this.status = 'open';
    this.dirty = true;
    return null;
  }

  /** Fecha as inscrições (o sorteio fica esperando você sortear). */
  close() {
    if (this.status !== 'open') return false;
    this.status = 'closed';
    this.endsAt = null;
    this.dirty = true;
    return true;
  }

  get entryCount() {
    return this.entrants.size;
  }

  get ticketCount() {
    let t = 0;
    for (const e of this.entrants.values()) t += e.tickets;
    return t;
  }

  /** Sorteia o próximo ganhador (ou outro, se o anterior não respondeu). */
  draw(now: number): string | null {
    if (this.status === 'open') this.close();
    if (this.status !== 'closed' && this.status !== 'winner') return 'Abra um sorteio primeiro.';
    const won = new Set(this.winners.filter((w) => w.claimed !== false).map((w) => w.key));
    const pool = [...this.entrants.values()].filter((e) => !won.has(e.key));
    if (!pool.length) return this.entrants.size ? 'Todo mundo que entrou já ganhou.' : 'Ninguém entrou no sorteio ainda.';
    const total = pool.reduce((a, e) => a + e.tickets, 0);
    let roll = this.random(total);
    let pick = pool[pool.length - 1];
    for (const e of pool) {
      if (roll < e.tickets) {
        pick = e;
        break;
      }
      roll -= e.tickets;
    }
    // a roleta mostra nomes do sorteio passando e para no ganhador
    const names = pool.map((e) => e.name);
    this.reel = Array.from({ length: REEL_LEN - 1 }, () => names[this.random(names.length)]);
    this.reel.push(pick.name);
    this.rollId += 1;
    this.rollEndsAt = now + GIVEAWAY_ROLL_MS;
    this.winners.push({ key: pick.key, name: pick.name, platform: pick.platform, tickets: pick.tickets, claimed: null, claimEndsAt: null });
    this.status = 'rolling';
    this.dirty = true;
    return null;
  }

  /** O ganhador atual não vale (não respondeu ou não pode): marca e deixa sortear outro. */
  rejectCurrent() {
    const w = this.current;
    if (!w || this.status !== 'winner' || w.claimed === true) return false;
    w.claimed = false;
    w.claimEndsAt = null;
    this.dirty = true;
    return true;
  }

  remove(key: string) {
    const ok = this.entrants.delete(key);
    if (ok) this.dirty = true;
    return ok;
  }

  /** Termina e devolve o item do histórico. */
  finish(now: number): GiveawayHistoryItem | null {
    if (this.status === 'idle') return null;
    const item: GiveawayHistoryItem = {
      prize: this.prize,
      winners: this.winners.filter((w) => w.claimed !== false).map((w) => w.name),
      entries: this.entrants.size,
      tickets: this.ticketCount,
      at: now,
    };
    this.status = 'done';
    this.doneAt = now;
    this.endsAt = null;
    this.rollEndsAt = null;
    this.dirty = true;
    return item;
  }

  cancel() {
    this.status = 'idle';
    this.entrants.clear();
    this.winners = [];
    this.endsAt = null;
    this.rollEndsAt = null;
    this.dirty = true;
  }

  /**
   * Mensagem do chat: inscrição (!participar [ingressos extras]) e a
   * confirmação do ganhador. `spend` cobra as moedas dos ingressos extras.
   */
  handle(e: ChatEvent, now: number, spend?: (key: string, amount: number) => boolean): GiveawayChatResult {
    if (!this.cfg || this.status === 'idle') return { type: 'none' };
    const key = `${e.platform}:${e.user.id}`;
    const name = e.user.displayName || e.user.login;
    const w = this.current;
    if (this.status === 'winner' && w && w.key === key && w.claimed === null) {
      w.claimed = true;
      w.message = e.text.slice(0, 120);
      w.claimEndsAt = null;
      this.dirty = true;
      return { type: 'claimed', winner: w };
    }
    const cmd = parseCommand(e.text);
    if (!cmd) return { type: 'none' };
    if (cmd.name === 'sorteio' && !cmd.args.length) return { type: 'status' };
    if (cmd.name !== this.cfg.command || this.status !== 'open') return { type: 'none' };

    const cfg = this.cfg;
    if (e.user.isBroadcaster) return { type: 'none' };
    if (!cfg.modsEnter && e.user.isMod) return { type: 'denied', name, reason: 'mods não participam deste sorteio' };
    if (cfg.who === 'subs' && !e.user.isSub) return { type: 'denied', name, reason: 'este sorteio é só para subs' };

    const base = e.user.isSub ? cfg.subLuck : 1;
    const cur = this.entrants.get(key);
    // !participar 3 → compra ingressos extras com moedas (se o canal vender)
    const wantExtra = cfg.coinTicket > 0 ? Math.max(0, Math.min(99, Math.floor(Number(cmd.args[0]) || 0))) : 0;
    const have = cur?.tickets ?? 0;
    const target = Math.min(cfg.maxTickets, Math.max(have, base) + wantExtra);
    const extra = Math.max(0, target - Math.max(have, base));
    if (extra > 0) {
      if (!spend?.(key, extra * cfg.coinTicket)) return { type: 'denied', name, reason: `faltam moedas para ${extra} ingresso${extra > 1 ? 's' : ''} extra${extra > 1 ? 's' : ''}` };
    }
    const tickets = Math.max(have, base) + extra;
    if (cur && tickets === cur.tickets) return { type: 'entered', name, tickets, first: false };
    this.entrants.set(key, { key, name, platform: e.platform, tickets, at: cur?.at ?? now });
    if (!cur) {
      this.recent.unshift(name);
      this.recent = this.recent.slice(0, 8);
    }
    this.dirty = true;
    return { type: 'entered', name, tickets, first: !cur };
  }

  update(now: number) {
    this.events = [];
    if (this.status === 'open' && this.endsAt && now >= this.endsAt) {
      this.close();
      this.events.push('closed');
    }
    if (this.status === 'rolling' && this.rollEndsAt && now >= this.rollEndsAt) {
      this.status = 'winner';
      this.rollEndsAt = null;
      const w = this.current;
      if (w && this.cfg && this.cfg.claimSec > 0) w.claimEndsAt = now + this.cfg.claimSec * 1000;
      else if (w) w.claimed = true;
      this.dirty = true;
      this.events.push('revealed');
    }
    const w = this.current;
    if (this.status === 'winner' && w && w.claimed === null && w.claimEndsAt && now >= w.claimEndsAt) {
      w.claimed = false;
      w.claimEndsAt = null;
      this.dirty = true;
      this.events.push('claim-expired');
    }
    if (this.status === 'done' && now - this.doneAt >= DONE_SHOW_MS) {
      this.status = 'idle';
      this.dirty = true;
      this.events.push('idle');
    }
  }

  /** Quantos ganhadores confirmados faltam. */
  get missing() {
    return Math.max(0, (this.cfg?.winners ?? 1) - this.winners.filter((w) => w.claimed === true).length);
  }

  entrantList() {
    return [...this.entrants.values()].sort((a, b) => b.at - a.at);
  }

  snapshot(now: number): GiveawaySnapshot {
    this.dirty = false;
    return {
      status: this.status,
      prize: this.prize,
      command: this.command,
      endsAt: this.endsAt,
      entries: this.entrants.size,
      tickets: this.ticketCount,
      recent: this.recent,
      winnersWanted: this.cfg?.winners ?? 1,
      winners: this.winners,
      reel: this.status === 'rolling' ? this.reel : [],
      rollId: this.rollId,
      rollEndsAt: this.rollEndsAt,
      corner: this.cfg?.corner ?? 'top-right',
      coinTicket: this.cfg?.coinTicket ?? 0,
      serverNow: now,
    };
  }
}

export function giveawayOpenAnnouncement(prize: string, cfg: GiveawayConfig, coinName: string | null) {
  const parts = [`🎁 SORTEIO: ${prize}! Digite !${cfg.command} para entrar.`];
  if (cfg.minutes > 0) parts.push(`Inscrições até daqui ${cfg.minutes} min.`);
  if (cfg.who === 'subs') parts.push('Só para subs.');
  else if (cfg.subLuck > 1) parts.push(`Subs entram com ${cfg.subLuck} ingressos.`);
  if (cfg.coinTicket > 0 && coinName) parts.push(`Ingresso extra: ${cfg.coinTicket} ${coinName} (ex.: !${cfg.command} 2).`);
  return parts.join(' ');
}
