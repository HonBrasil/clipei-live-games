import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatEvent, ServerMessage } from '@clipei/shared';
import type { ExpeditionSave } from '@clipei/games';
import { Room } from './rooms.ts';

const chat = (userId: string, text: string, platform: ChatEvent['platform'] = 'twitch'): ChatEvent => ({
  id: Math.random().toString(36),
  platform,
  channelId: 'c1',
  text,
  ts: Date.now(),
  user: { id: userId, login: userId, displayName: userId, isSub: false, isVip: false, isMod: false, isBroadcaster: false },
});

describe('Expedição na sala', () => {
  beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 11, 8, 20) }));
  afterEach(() => vi.useRealTimers());

  it('chat vira herói, a faixa recebe o estado, moedas caem na carteira e o progresso é salvo', () => {
    const room = new Room('k', 'c1', 'Canal', false);
    let saved = null as ExpeditionSave | null;
    room.expeditionSave = { get: () => saved, set: (s) => (saved = s) };
    const sent: string[] = [];
    room.sendChat = async (t) => void sent.push(t);
    const msgs: ServerMessage[] = [];
    room.attach({ readyState: 1, send: (raw: string) => msgs.push(JSON.parse(raw)), on: () => {} } as never);
    room.updateSettings({ expedition: { enabled: true, coinsPerKill: 2 }, economy: { enabled: true, onlyLive: false } });

    for (let i = 0; i < 6; i++) room.handleChat(chat(`u${i}`, i === 0 ? '!classe mago' : 'boa noite'));
    for (let t = 0; t < 4 * 60_000; t += 100) {
      vi.advanceTimersByTime(100);
      room.tick();
    }
    const snaps = msgs.filter((m): m is Extract<ServerMessage, { type: 'expedition' }> => m.type === 'expedition');
    expect(snaps.length).toBeGreaterThan(10);
    const last = snaps.at(-1)!.state;
    expect(last.party).toBe(6);
    expect(last.kills).toBeGreaterThan(0);
    expect(last.heroes.find((h) => h.name === 'u0')?.cls).toBe('mago');
    expect(sent.some((t) => /u0 agora é Mago/.test(t))).toBe(true);
    expect(room.economy.get('twitch:u1')!.c).toBeGreaterThan(0);
    expect(saved).not.toBeNull();
    expect(Object.keys(saved!.heroes)).toHaveLength(6);
  });

  it('chat simulado usa uma expedição de teste e não mexe no progresso de verdade', () => {
    const room = new Room('k', 'c1', 'Canal', false);
    let saved = null as ExpeditionSave | null;
    room.expeditionSave = { get: () => saved, set: (s) => (saved = s) };
    room.updateSettings({ expedition: { enabled: true } });
    room.handleChat(chat('real', 'oi'));
    room.simulator.configure({ running: true, viewers: 10, messagesPerSecond: 5 });
    for (let t = 0; t < 60_000; t += 100) {
      vi.advanceTimersByTime(100);
      room.tick();
    }
    expect(room.expeditionOverview().totalHeroes).toBeGreaterThan(1);
    room.simulator.stop();
    room.saveExpeditionNow();
    expect(room.expeditionOverview().totalHeroes).toBe(1);
    expect(Object.keys(saved?.heroes ?? {})).toEqual(['twitch:real']);
  });
});
