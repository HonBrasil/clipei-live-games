import type { BetGameId, BetsSnapshot } from '@clipei/shared';

export interface BetOption {
  id: string;
  label: string;
  /** Outras formas de escrever no chat (ex.: "1", "a", o nome sem acento). */
  aliases: string[];
}

interface Bet {
  name: string;
  option: string;
  amount: number;
}

export type BetPlaceResult =
  { ok: true; option: BetOption; amount: number; total: number; raised: boolean } | { ok: false; reason: 'closed' | 'option' | 'min' | 'max' | 'funds' | 'other-option'; text: string };

export interface BetSettlement {
  winner: BetOption | null;
  pool: number;
  /** Quem acertou e quanto recebe (já com o valor apostado). */
  payouts: { key: string; name: string; bet: number; won: number }[];
  /** Ninguém acertou (o bolo some) ou não deu para resolver (devolve tudo). */
  refunded: boolean;
}

const fold = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/^@/, '').trim();

/**
 * Bolo de palpites de um minigame (Duelo, Pênaltis, Corrida). Cada pessoa escolhe um lado e
 * pode aumentar o valor no mesmo lado. No fim, quem acertou divide o bolo inteiro na
 * proporção do que colocou. Se ninguém acertou, o bolo some (as moedas saem da economia).
 * Cancelado ou sem vencedor: devolve tudo.
 */
export class BetBook {
  status: BetsSnapshot['status'] = 'open';
  dirty = true;
  private bets = new Map<string, Bet>();
  private options: BetOption[];
  winner: string | null = null;
  private top: { name: string; won: number }[] = [];

  constructor(
    readonly game: BetGameId,
    options: BetOption[],
    readonly limits: { min: number; max: number },
    public closesAt: number | null = null,
  ) {
    this.options = options;
  }

  get isOpen() {
    return this.status === 'open';
  }

  get pool() {
    let t = 0;
    for (const b of this.bets.values()) t += b.amount;
    return t;
  }

  get count() {
    return this.bets.size;
  }

  /** Palpite de uma pessoa (para "tudo" respeitar o máximo). */
  betOf(key: string) {
    const b = this.bets.get(key);
    return b ? { option: b.option, amount: b.amount } : null;
  }

  /** Lista de opções (a Corrida ganha pilotos enquanto as inscrições estão abertas). */
  setOptions(options: BetOption[]) {
    this.options = options;
    this.dirty = true;
  }

  optionList() {
    return this.options;
  }

  /** Acha a opção pelo número, letra, nome ou começo do nome. */
  find(input: string): BetOption | null {
    const q = fold(input);
    if (!q) return null;
    const exact = this.options.find((o) => fold(o.label) === q || o.aliases.some((a) => fold(a) === q) || fold(o.id) === q);
    if (exact) return exact;
    const starts = this.options.filter((o) => fold(o.label).startsWith(q));
    return starts.length === 1 ? starts[0] : null;
  }

  /** Faz (ou aumenta) um palpite. `spend` tira as moedas da carteira (false = sem saldo). */
  place(key: string, name: string, optionInput: string, amount: number, spend: (n: number) => boolean): BetPlaceResult {
    if (!this.isOpen) return { ok: false, reason: 'closed', text: 'Os palpites já fecharam.' };
    const option = this.find(optionInput);
    if (!option) return { ok: false, reason: 'option', text: `Não achei "${optionInput}". Opções: ${this.options.map((o) => o.aliases[0] ?? o.label).join(', ')}.` };
    const prev = this.bets.get(key);
    if (prev && prev.option !== option.id) return { ok: false, reason: 'other-option', text: `Você já palpitou em ${this.options.find((o) => o.id === prev.option)?.label ?? 'outra opção'}.` };
    const amt = Math.floor(amount);
    const total = (prev?.amount ?? 0) + amt;
    if (!Number.isFinite(amt) || amt < this.limits.min) return { ok: false, reason: 'min', text: `O palpite mínimo é ${this.limits.min}.` };
    if (total > this.limits.max) return { ok: false, reason: 'max', text: `O máximo por pessoa é ${this.limits.max}${prev ? ` (você já colocou ${prev.amount})` : ''}.` };
    if (!spend(amt)) return { ok: false, reason: 'funds', text: 'Saldo insuficiente.' };
    this.bets.set(key, { name, option: option.id, amount: total });
    this.dirty = true;
    return { ok: true, option, amount: amt, total, raised: !!prev };
  }

  close() {
    if (this.status !== 'open') return false;
    this.status = 'closed';
    this.dirty = true;
    return true;
  }

  /** Resolve: `winnerId` null = cancelado/empate (devolve tudo). */
  settle(winnerId: string | null): BetSettlement {
    const pool = this.pool;
    const winner = winnerId ? (this.options.find((o) => o.id === winnerId) ?? null) : null;
    this.winner = winner?.id ?? null;
    if (!winner) return this.refund(pool);
    const hits = [...this.bets.entries()].filter(([, b]) => b.option === winner.id);
    const hitPool = hits.reduce((a, [, b]) => a + b.amount, 0);
    this.status = 'settled';
    this.dirty = true;
    if (!hitPool) {
      this.top = [];
      return { winner, pool, payouts: [], refunded: false };
    }
    // divide o bolo inteiro na proporção do que cada um colocou; o arredondamento sobra para quem pôs mais
    const payouts = hits.map(([key, b]) => ({ key, name: b.name, bet: b.amount, won: Math.floor((pool * b.amount) / hitPool) })).sort((a, b) => b.bet - a.bet);
    const rest = pool - payouts.reduce((a, p) => a + p.won, 0);
    if (payouts[0]) payouts[0].won += rest;
    this.top = payouts.slice(0, 3).map((p) => ({ name: p.name, won: p.won }));
    return { winner, pool, payouts, refunded: false };
  }

  private refund(pool: number): BetSettlement {
    this.status = 'refunded';
    this.dirty = true;
    this.top = [];
    return { winner: null, pool, payouts: [...this.bets.entries()].map(([key, b]) => ({ key, name: b.name, bet: b.amount, won: b.amount })), refunded: true };
  }

  snapshot(currency: string, emoji: string, now = Date.now()): BetsSnapshot {
    this.dirty = false;
    const byOption = new Map<string, { pool: number; people: number }>();
    for (const b of this.bets.values()) {
      const o = byOption.get(b.option) ?? { pool: 0, people: 0 };
      o.pool += b.amount;
      o.people++;
      byOption.set(b.option, o);
    }
    return {
      game: this.game,
      status: this.status,
      options: this.options.map((o) => ({ id: o.id, label: o.label, ...(byOption.get(o.id) ?? { pool: 0, people: 0 }) })),
      pool: this.pool,
      closesAt: this.closesAt,
      winner: this.winner,
      top: this.top,
      currency,
      emoji,
      serverNow: now,
    };
  }
}

/** "!palpite 1 100", "!palpite ana 50", "!palpite b tudo". */
export function parseBetCommand(text: string): { option: string; amount: number | 'all' } | { help: true } | null {
  const m = /^!(palpite|palpites|aposta|apostar)\b\s*(.*)$/i.exec(text.trim());
  if (!m) return null;
  const parts = m[2].trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { help: true };
  const last = parts[parts.length - 1].toLowerCase();
  const amount = last === 'tudo' || last === 'max' ? 'all' : Number(last.replace(/\./g, ''));
  if (amount !== 'all' && !Number.isFinite(amount)) return { help: true };
  return { option: parts.slice(0, -1).join(' '), amount };
}
