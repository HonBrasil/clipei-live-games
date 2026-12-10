import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatEvent } from '@clipei/shared';
import { AuditLog } from './audit.ts';
import { Room } from './rooms.ts';

const T0 = Date.UTC(2026, 11, 10, 22, 0, 0);
const MIN = 60_000;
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

describe('AuditLog', () => {
  it('sessão conta pessoas e ações, fecha na última ação quando fica parada', () => {
    const a = new AuditLog(null, T0);
    a.activity('fishing', { kind: 'fishing' }, 'twitch:ana', T0);
    a.activity('fishing', { kind: 'fishing' }, 'twitch:ana', T0 + MIN);
    a.activity('fishing', { kind: 'fishing' }, 'twitch:beto', T0 + 2 * MIN);
    a.idle('fishing', T0 + 10 * MIN, 20 * MIN);
    expect(a.isOpen('fishing')).toBe(true);
    a.idle('fishing', T0 + 30 * MIN, 20 * MIN);
    const [e] = a.list();
    expect(e).toMatchObject({ kind: 'fishing', at: T0, end: T0 + 2 * MIN, people: 2, count: 3 });
  });

  it('deploy rápido continua a sessão; parada longa fecha onde parou', () => {
    const a = new AuditLog(null, T0);
    a.begin('obs', { kind: 'obs' }, T0);
    a.touch('live', null, T0);
    const save = a.toSave(T0 + 30 * MIN);
    const quick = new AuditLog(JSON.parse(JSON.stringify(save)), T0 + 32 * MIN);
    expect(quick.isOpen('obs')).toBe(true);
    const late = new AuditLog(JSON.parse(JSON.stringify(save)), T0 + 3 * 60 * MIN);
    expect(late.isOpen('obs')).toBe(false);
    expect(late.list()[0]).toMatchObject({ kind: 'obs', at: T0, end: T0 + 30 * MIN });
  });

  it('lista do mais novo para o mais antigo e apaga o que passou de 120 dias', () => {
    const a = new AuditLog(null, T0);
    a.add({ kind: 'login', at: T0 - 200 * 86_400_000 });
    a.add({ kind: 'login', at: T0 - MIN });
    a.add({ kind: 'login', at: T0 - 5 * MIN });
    a.prune(T0);
    expect(a.list().map((e) => e.at)).toEqual([T0 - MIN, T0 - 5 * MIN]);
  });

  it('importa bosses e sorteios antigos', () => {
    const a = new AuditLog(null, T0);
    a.importHistory([{ at: T0, skin: 'dragao', name: 'Dragão', result: 'victory', durationMs: 5 * MIN, participants: 12, totalHits: 300, maxHp: 1000, finalBlow: 'ana', top: 'ana' }] as never, [
      { prize: 'Gift sub', winners: ['beto'], entries: 40, tickets: 40, at: T0 - MIN },
    ]);
    const [gv, boss] = a.list(); // sorteio (T0-1min) começou depois do boss (T0-5min)
    expect(boss).toMatchObject({ kind: 'game', game: 'boss', at: T0 - 5 * MIN, end: T0, people: 12, imported: true });
    expect(gv.detail).toBe('Gift sub · ganhou beto');
  });
});

describe('Auditoria na sala', () => {
  beforeEach(() => vi.useFakeTimers({ now: T0 }));
  afterEach(() => vi.useRealTimers());

  it('registra o minigame com origem, duração e participantes', () => {
    const room = new Room('k', 'c1', 'Canal', false);
    room.markAuditSource('painel');
    expect(room.startRace().ok).toBe(true);
    run(room, 1500);
    expect(room.audit.openEvent('game')).toMatchObject({ kind: 'game', game: 'race', source: 'painel' });
    room.handleChat(chat('ana', '!correr'));
    room.handleChat(chat('beto', '!correr'));
    room.handleChat(chat('beto', 'bora'));
    run(room, 5 * MIN);
    const race = room.audit.list().find((e) => e.kind === 'game')!;
    expect(race.end).toBeGreaterThan(race.at);
    expect(race.people).toBe(2);
    expect(race.test).toBeUndefined();
  });

  it('pescaria vira uma sessão com quem pescou', () => {
    const room = new Room('k', 'c1', 'Canal', false);
    room.updateSettings({ fishing: { enabled: true, mode: 'chat' } });
    room.handleChat(chat('ana', '!pescar'));
    room.handleChat(chat('beto', '!pescar'));
    run(room, 2000);
    expect(room.audit.openEvent('fishing')).toMatchObject({ people: 2, count: 2 });
  });

  it('salva no máximo a cada 30 s', () => {
    const room = new Room('k', 'c1', 'Canal', false);
    const saves: number[] = [];
    room.hooks = { ...room.hooks, auditSaved: () => saves.push(Date.now()) };
    room.updateSettings({ fishing: { enabled: true, mode: 'chat' } });
    for (let i = 0; i < 6; i++) {
      room.handleChat(chat(`p${i}`, '!pescar'));
      run(room, 10_000);
    }
    expect(saves.length).toBeGreaterThanOrEqual(1);
    expect(saves.length).toBeLessThanOrEqual(2);
  });
});

describe('Importação do histórico antigo (v2)', () => {
  it('reconstrói sessões de pescaria pelo último lance e não repete o que já foi importado', () => {
    const save = new AuditLog(null, T0);
    save.importHistory([], []);
    const old = { ...save.toSave(T0), importV: 1 };
    const a = new AuditLog(JSON.parse(JSON.stringify(old)), T0);
    expect(a.importV).toBe(1);
    const day = T0 - 5 * 86_400_000;
    a.importOld(
      {
        boss: [{ at: T0 - MIN, skin: 'dragao', name: 'Dragão', result: 'victory', durationMs: MIN, participants: 3, totalHits: 1, maxHp: 1, finalBlow: null, top: null }] as never,
        giveaways: [],
        challenges: [{ text: 'Fazer 10 flexões', result: 'done', votes: 7, at: day }],
        fishing: { 'twitch:a': day, 'twitch:b': day + 20 * MIN, 'twitch:c': day + 45 * MIN, 'youtube:d': day + 3 * 86_400_000, 'simulator:sim-1': day + 2 * 86_400_000 },
        expedition: {},
      },
      T0,
    );
    const list = a.list();
    // boss não volta (já era da v1); desafio entra
    expect(list.filter((e) => e.game === 'boss')).toHaveLength(0);
    expect(list.find((e) => e.game === 'challenge')?.detail).toBe('Fazer 10 flexões · cumprido');
    const fish = list.filter((e) => e.kind === 'fishing');
    expect(fish.filter((e) => !e.test).map((e) => e.people)).toEqual([1, 3]);
    expect(fish.find((e) => e.people === 3)).toMatchObject({ at: day, end: day + 45 * MIN });
    expect(fish.some((e) => e.test)).toBe(true);
    expect(a.toSave(T0).importV).toBe(2);
  });
});
