import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatEvent, ServerMessage } from '@clipei/shared';
import { Room } from './rooms.ts';

const chat = (id: string, text: string): ChatEvent => ({
  id: Math.random().toString(36),
  platform: 'twitch',
  channelId: 'c1',
  text,
  ts: Date.now(),
  user: { id, login: id, displayName: id, isSub: false, isVip: false, isMod: false, isBroadcaster: false },
});
const run = (room: Room, ms: number) => {
  for (let t = 0; t < ms; t += 100) {
    vi.advanceTimersByTime(100);
    room.tick();
  }
};

function setup() {
  const room = new Room('k', 'c1', 'Canal', false);
  const toasts: string[] = [];
  const bets: unknown[] = [];
  room.attach({
    readyState: 1,
    send: (raw: string) => {
      const m = JSON.parse(raw) as ServerMessage;
      if (m.type === 'toast') toasts.push(m.text);
      if (m.type === 'bets') bets.push(m.state);
    },
    on: () => {},
  } as never);
  room.updateSettings({ economy: { enabled: true, onlyLive: false, perMessage: 0 } });
  return { room, toasts, bets };
}
const coins = (room: Room, who: string) => room.economy.get(`twitch:${who}`)?.c ?? 0;

describe('Moedas nos minigames', () => {
  beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 11, 10, 22) }));
  afterEach(() => vi.useRealTimers());

  it('Duelo: palpites abrem na encarada, quem acerta divide o bolo e o vencedor ganha o prêmio', () => {
    const { room, toasts, bets } = setup();
    for (const p of ['caio', 'duda', 'eva']) room.economy.earn(`twitch:${p}`, p, 1000, Date.now());
    expect(room.startDuel().ok).toBe(true);
    room.handleChat(chat('ana', '!duelo'));
    room.handleChat(chat('beto', '!duelo'));
    run(room, 300);
    expect(toasts.some((t) => t.includes('Palpites abertos'))).toBe(true);
    room.handleChat(chat('caio', '!palpite 1 100'));
    room.handleChat(chat('duda', '!palpite beto 300'));
    room.handleChat(chat('eva', '!palpite ana 9999'));
    expect(coins(room, 'caio')).toBe(900);
    expect(coins(room, 'duda')).toBe(700);
    expect(coins(room, 'eva')).toBe(1000); // acima do máximo: nada sai
    expect(bets.at(-1)).toMatchObject({ game: 'duel', status: 'open' });
    // encarada de pelo menos 15 s; depois os duelistas atiram até acabar
    run(room, 16_000);
    expect(toasts.some((t) => t.includes('Palpites fechados'))).toBe(true);
    for (let i = 0; i < 60 && room.activeGame(); i++) {
      room.handleChat(chat('ana', '!bang'));
      room.handleChat(chat('beto', '!bang'));
      run(room, 1000);
    }
    expect(room.activeGame()).toBeNull();
    const total = coins(room, 'caio') + coins(room, 'duda');
    // o bolo (400) voltou inteiro para quem acertou
    expect(total).toBe(900 + 700 + 400);
    // vencedor leva o 1º lugar; o outro, a participação
    expect([coins(room, 'ana'), coins(room, 'beto')].sort((a, b) => a - b)).toEqual([5, 100]);
    expect(toasts.some((t) => t.includes('Prêmios em moedas'))).toBe(true);
    // e o duelo entrou no ranking: o vencedor com 1 vitória, os dois com 1 partida
    const rank = room.stats.ranking('duel', 'week');
    expect(rank).toHaveLength(2);
    expect(rank[0]).toMatchObject({ wins: 1, games: 1, score: 11 });
    expect(rank[1]).toMatchObject({ wins: 0, games: 1, score: 1 });
  });

  it('Pênaltis cancelado: palpites devolvidos', () => {
    const { room, toasts } = setup();
    room.economy.earn('twitch:caio', 'caio', 500, Date.now());
    room.startPenalty();
    room.handleChat(chat('caio', '!palpite a 200'));
    expect(coins(room, 'caio')).toBe(300);
    room.stopPenalty();
    run(room, 500);
    expect(coins(room, 'caio')).toBe(500);
    expect(toasts.some((t) => t.includes('Palpites devolvidos'))).toBe(true);
  });

  it('sem moedas ligadas ou com palpites desligados, nada abre; !palpite responde', () => {
    const { room, toasts } = setup();
    room.updateSettings({ economy: { bets: { enabled: false } } });
    room.startPenalty();
    expect(toasts.some((t) => t.includes('Palpites abertos'))).toBe(false);
    room.handleChat(chat('caio', '!palpite a 10'));
    expect(toasts.some((t) => t.includes('Não tem palpite aberto'))).toBe(true);
  });

  it('prêmios: 1º/2º/3º, participação e jogos desligados', () => {
    const { room } = setup();
    const r = {
      ranked: [
        { key: 'twitch:a', name: 'a', place: 1 },
        { key: 'twitch:b', name: 'b', place: 2 },
      ],
      team: [],
      players: [
        { key: 'twitch:a', name: 'a' },
        { key: 'twitch:b', name: 'b' },
        { key: 'twitch:c', name: 'c' },
      ],
    };
    room.payGameRewards('race', r);
    expect([coins(room, 'a'), coins(room, 'b'), coins(room, 'c')]).toEqual([100, 50, 5]);
    room.updateSettings({ economy: { rewards: { off: ['race'] } } });
    room.payGameRewards('race', r);
    expect(coins(room, 'a')).toBe(100);
    room.payGameRewards('defense', { ranked: [], team: [{ key: 'twitch:c', name: 'c' }], players: [{ key: 'twitch:c', name: 'c' }] });
    expect(coins(room, 'c')).toBe(45);
  });
});
