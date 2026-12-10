import { describe, expect, it } from 'vitest';
import { BetBook, parseBetCommand } from './bets.ts';

const duel = () =>
  new BetBook(
    'duel',
    [
      { id: 'twitch:ana', label: 'Ana', aliases: ['1'] },
      { id: 'twitch:beto', label: 'Beto', aliases: ['2'] },
    ],
    { min: 10, max: 500 },
  );

describe('Palpites', () => {
  it('lê o comando', () => {
    expect(parseBetCommand('!palpite 1 100')).toEqual({ option: '1', amount: 100 });
    expect(parseBetCommand('!palpite Time Azul 1.000')).toEqual({ option: 'Time Azul', amount: 1000 });
    expect(parseBetCommand('!palpite b tudo')).toEqual({ option: 'b', amount: 'all' });
    expect(parseBetCommand('!palpite')).toEqual({ help: true });
    expect(parseBetCommand('oi')).toBeNull();
  });

  it('acha a opção por número, nome ou começo do nome; respeita mínimo, máximo e saldo', () => {
    const b = duel();
    const wallet: Record<string, number> = { a: 1000, b: 30 };
    const spend = (k: string) => (n: number) => (wallet[k] >= n ? ((wallet[k] -= n), true) : false);
    expect(b.place('a', 'A', 'be', 100, spend('a'))).toMatchObject({ ok: true, total: 100 });
    expect(b.place('a', 'A', '1', 10, spend('a'))).toMatchObject({ ok: false, reason: 'other-option' });
    expect(b.place('a', 'A', 'beto', 450, spend('a'))).toMatchObject({ ok: false, reason: 'max' });
    expect(b.place('a', 'A', 'beto', 50, spend('a'))).toMatchObject({ ok: true, total: 150, raised: true });
    expect(b.place('b', 'B', 'ana', 5, spend('b'))).toMatchObject({ ok: false, reason: 'min' });
    expect(b.place('b', 'B', 'ana', 40, spend('b'))).toMatchObject({ ok: false, reason: 'funds' });
    expect(b.place('b', 'B', 'zé', 20, spend('b'))).toMatchObject({ ok: false, reason: 'option' });
    expect(wallet.a).toBe(850);
  });

  it('quem acerta divide o bolo inteiro na proporção', () => {
    const b = duel();
    const ok = () => true;
    b.place('a', 'A', '1', 100, ok);
    b.place('c', 'C', '1', 300, ok);
    b.place('d', 'D', '2', 400, ok);
    b.close();
    expect(b.place('e', 'E', '1', 50, ok)).toMatchObject({ ok: false, reason: 'closed' });
    const s = b.settle('twitch:ana');
    expect(s.pool).toBe(800);
    expect(s.payouts.map((p) => [p.name, p.won])).toEqual([
      ['C', 600],
      ['A', 200],
    ]);
    expect(b.snapshot('moedas', '🪙').top[0]).toEqual({ name: 'C', won: 600 });
  });

  it('ninguém acertou: o bolo some; cancelado: devolve tudo', () => {
    const b = duel();
    b.place('a', 'A', '1', 100, () => true);
    expect(b.settle('twitch:beto')).toMatchObject({ payouts: [], refunded: false, pool: 100 });
    const c = duel();
    c.place('a', 'A', '1', 100, () => true);
    expect(c.settle(null)).toMatchObject({ refunded: true, payouts: [{ key: 'a', won: 100 }] });
  });
});
