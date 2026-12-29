import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoShow, SWITCH_AFTER_MS } from './demo.ts';
import { Room } from './rooms.ts';

const run = (room: Room, ms: number) => {
  for (let t = 0; t < ms; t += 100) {
    vi.advanceTimersByTime(100);
    room.tick();
  }
};

describe('modo demo', () => {
  beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 11, 29, 20) }));
  afterEach(() => vi.useRealTimers());

  it('já abre com um boss apanhando do chat simulado, e o boss cai', () => {
    const room = new Room('demo', 'demo', 'Demo', true);
    const show = new DemoShow(room);
    expect(show.play().game).toBe('boss');
    run(room, 5000);
    expect(room.currentSnapshot()!.participants).toBeGreaterThan(10);
    run(room, 85_000);
    expect(room.history[0]?.result).toBe('victory');
    // ninguém pediu outra partida: o chat simulado para sozinho
    run(room, 6000);
    expect(room.simulator.status.running).toBe(false);
  });

  it('outro visitante chegando não reinicia a partida', () => {
    const room = new Room('demo', 'demo', 'Demo', true);
    const show = new DemoShow(room);
    show.play();
    run(room, 3000);
    const started = room.currentSnapshot()!.startedAt;
    expect(show.play().game).toBe('boss');
    expect(room.currentSnapshot()!.startedAt).toBe(started);
  });

  it('"ver outro minigame" passa por todos, mas não atropela quem acabou de abrir', () => {
    const room = new Room('demo', 'demo', 'Demo', true);
    const show = new DemoShow(room);
    show.play();
    expect(show.play(true).game).toBe('boss');
    const seen: (string | null)[] = [];
    for (let i = 0; i < 3; i++) {
      run(room, SWITCH_AFTER_MS);
      seen.push(show.play(true).game);
    }
    expect(seen).toEqual(['race', 'penalty', 'boss']);
  });

  it('a corrida e os pênaltis chegam ao fim com o chat simulado', () => {
    for (const turns of [1, 2]) {
      const room = new Room('demo', 'demo', 'Demo', true);
      const show = new DemoShow(room);
      show.play();
      for (let i = 0; i < turns; i++) {
        run(room, SWITCH_AFTER_MS);
        show.play(true);
      }
      run(room, 300_000);
      expect(room.activeGame()).toBeNull();
      expect((turns === 1 ? room.race : room.penalty)!.status).toBe('finished');
    }
  });

  it('não encerra um minigame que alguém abriu pelo painel', () => {
    const room = new Room('demo', 'demo', 'Demo', true);
    room.startTermo();
    const show = new DemoShow(room);
    expect(show.play(true).game).toBe('termo');
    expect(room.simulator.status.running).toBe(true);
  });
});
