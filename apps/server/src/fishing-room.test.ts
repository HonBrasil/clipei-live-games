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

function setup(mode: 'screen' | 'chat') {
  const room = new Room('k', 'c1', 'Canal', false);
  const msgs: ServerMessage[] = [];
  // o que o bot fala também vai para o painel como aviso (a fila do chat é assíncrona)
  const sent: string[] = [];
  room.attach({
    readyState: 1,
    send: (raw: string) => {
      const m = JSON.parse(raw) as ServerMessage;
      msgs.push(m);
      if (m.type === 'toast') sent.push(m.text);
    },
    on: () => {},
  } as never);
  room.updateSettings({ fishing: { enabled: true, mode, announce: 'nunca' } });
  return { room, sent, msgs };
}

function run(room: Room, ms: number) {
  for (let t = 0; t < ms; t += 100) {
    vi.advanceTimersByTime(100);
    room.tick();
  }
}

describe('Pescaria na sala', () => {
  beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 11, 9, 22) }));
  afterEach(() => vi.useRealTimers());

  it('só no chat: o bot conta cada pesca, juntando as que saem perto', () => {
    const { room, sent, msgs } = setup('chat');
    for (const n of ['ana', 'beto', 'caio']) room.handleChat(chat(n, '!pescar'));
    run(room, 15_000);
    const reports = sent.filter((t) => t.startsWith('🎣'));
    expect(reports.length).toBeGreaterThanOrEqual(1);
    expect(reports.length).toBeLessThanOrEqual(3);
    for (const n of ['ana', 'beto', 'caio']) expect(reports.join(' ')).toContain(n);
    // o overlay recebe o modo e não mostra o lago
    const last = msgs.filter((m): m is Extract<ServerMessage, { type: 'fishing' }> => m.type === 'fishing').at(-1);
    expect(last?.state.mode).toBe('chat');
  });

  it('só no chat: avisa quanto falta para lançar de novo (uma vez)', () => {
    const { room, sent } = setup('chat');
    room.handleChat(chat('ana', '!pescar'));
    run(room, 12_000);
    room.handleChat(chat('ana', '!pescar'));
    room.handleChat(chat('ana', '!pescar'));
    run(room, 5000);
    expect(sent.filter((t) => t.startsWith('⏳ ana, sua linha volta em'))).toHaveLength(1);
  });

  it('só no chat: continua pescando com outro minigame na tela', () => {
    const { room, sent } = setup('chat');
    room.startRace();
    expect(room.activeGame()).toBe('race');
    room.handleChat(chat('ana', '!pescar'));
    run(room, 12_000);
    expect(room.fishingStats().totalCatches).toBe(1);
    run(room, 30_000);
    expect(sent.some((t) => t.includes('ana') && t.startsWith('🎣'))).toBe(true);
  });

  it('na tela: pausa com outro minigame e não fala cada pesca no chat', () => {
    const { room, sent } = setup('screen');
    room.handleChat(chat('beto', '!pescar'));
    run(room, 12_000);
    expect(sent.some((t) => t.includes('beto'))).toBe(false);
    room.startRace();
    room.handleChat(chat('caio', '!pescar'));
    run(room, 12_000);
    expect(room.fishingStats().totalCatches).toBe(1);
  });

  it('na tela com "todos": o bot conta cada pesca, juntando as que saem perto', () => {
    const { room, sent } = setup('screen');
    room.updateSettings({ fishing: { announce: 'todos' } });
    expect(room.fishingInChat()).toBe(false);
    const names = ['ana', 'beto', 'caio', 'duda', 'edu', 'fabi'];
    for (const n of names) room.handleChat(chat(n, '!pescar'));
    run(room, 25_000);
    const reports = sent.filter((t) => names.some((n) => t.includes(n)));
    for (const n of names) expect(reports.join(' ')).toContain(n);
    // peixe épico ou lendário sai sozinho; o resto vai junto
    expect(reports.length).toBeLessThan(names.length);
    expect(room.fishingStats().totalCatches).toBe(names.length);
  });

  it('loja única: peixe rende moedas e itens de pescaria funcionam na hora', () => {
    const { room, sent } = setup('chat');
    room.updateSettings({ economy: { enabled: true, onlyLive: false, fishPct: 100 } });
    room.handleChat(chat('ana', '!pescar'));
    // a fisgada tem tempo aleatório e o relatório sai em lote; lixo não mostra moedas na mensagem
    const reported = () => sent.some((t) => t.includes('🪙') || t.includes('veio…'));
    for (let i = 0; i < 6 && !reported(); i++) run(room, 5_000);
    const coins = room.economy.get('twitch:ana')!.c;
    expect(coins).toBeGreaterThan(0);
    expect(reported()).toBe(true);
    room.economy.earn('twitch:ana', 'ana', 5000, Date.now());
    room.handleChat(chat('ana', '!comprar isca rara'));
    run(room, 3000);
    expect(sent.some((t) => t.startsWith('🪱 ana colocou a Isca rara'))).toBe(true);
    room.handleChat(chat('ana', '!comprar linha turbo'));
    run(room, 3000);
    expect(sent.some((t) => t.startsWith('⚡ ana usou a Linha turbo'))).toBe(true);
    // pagou os dois itens; a pesca da linha turbo já saiu (só no chat é na hora) e pode ter rendido moedas
    expect(room.economy.get('twitch:ana')!.c).toBeGreaterThanOrEqual(coins + 5000 - 150 - 60);
  });

  it('só no chat o peixe sai na hora; na tela tem a espera da fisgada', () => {
    const chatRoom = setup('chat');
    chatRoom.room.handleChat(chat('ana', '!pescar'));
    run(chatRoom.room, 1500);
    expect(chatRoom.room.fisherDetail('twitch:ana')?.catches).toBe(1);
    const screen = setup('screen');
    screen.room.handleChat(chat('ana', '!pescar'));
    run(screen.room, 1500);
    expect(screen.room.fisherDetail('twitch:ana')?.catches ?? 0).toBe(0);
    run(screen.room, 10_000);
    expect(screen.room.fisherDetail('twitch:ana')?.catches).toBe(1);
  });
});

describe('Pescaria "na tela" sem OBS aberto', () => {
  beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 11, 10, 22) }));
  afterEach(() => vi.useRealTimers());

  it('sem nenhum overlay conectado, a pesca aparece no chat (ninguém veria na tela)', () => {
    const room = new Room('k', 'c1', 'Canal', false);
    const sent: string[] = [];
    // só o painel aberto: não conta como OBS
    room.attach(
      {
        readyState: 1,
        send: (raw: string) => {
          const m = JSON.parse(raw) as ServerMessage;
          if (m.type === 'toast') sent.push(m.text);
        },
        on: () => {},
      } as never,
      'panel',
    );
    room.updateSettings({ fishing: { enabled: true, mode: 'screen', announce: 'epico' } });
    expect(room.overlayCount).toBe(0);
    expect(room.fishingInChat()).toBe(true);
    room.handleChat(chat('ana', '!pescar'));
    for (let i = 0; i < 8 && !sent.some((t) => t.includes('ana')); i++) run(room, 5_000);
    expect(sent.some((t) => t.includes('ana'))).toBe(true);
  });
});
