import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Room } from './rooms.ts';

/** Roda o chat simulado por um tempo com a loja ligada e devolve quantos espectadores de teste compraram algo. */
function simulate(shop?: boolean) {
  const room = new Room('k', 'c1', 'Canal', false);
  room.sendChat = async () => {};
  room.updateSettings({ economy: { enabled: true, onlyLive: false } });
  room.simulator.configure({ running: true, viewers: 30, messagesPerSecond: 20, ...(shop === undefined ? {} : { shop }) });
  for (let t = 0; t < 60_000; t += 100) {
    vi.advanceTimersByTime(100);
    room.tick();
  }
  let buyers = 0;
  for (let i = 0; i < 30; i++) if ((room.economy.get(`simulator:sim-${i}`)?.i ?? []).length) buyers++;
  return buyers;
}

describe('chat simulado e a loja', () => {
  beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 11, 8, 20) }));
  afterEach(() => vi.useRealTimers());

  it('por padrão ninguém compra nada', () => {
    expect(simulate()).toBe(0);
  });

  it('só compra quando o streamer liga a opção', () => {
    expect(simulate(true)).toBeGreaterThan(0);
  });
});
