import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatEvent, ServerMessage } from '@clipei/shared';
import { decodeValue, encodeValue } from './live-state.ts';
import { Room, type LiveRoomDump } from './rooms.ts';

function chat(userId: string, text: string, role: 'viewer' | 'mod' = 'viewer'): ChatEvent {
  return {
    id: Math.random().toString(36),
    platform: 'twitch',
    channelId: 'c1',
    text,
    ts: Date.now(),
    user: { id: userId, login: userId, displayName: userId, isSub: false, isVip: false, isMod: role === 'mod', isBroadcaster: false },
  };
}

function makeRoom() {
  const room = new Room('key', 'c1', 'Canal', false);
  const sent: string[] = [];
  const msgs: ServerMessage[] = [];
  room.sendChat = async (t) => {
    sent.push(t);
  };
  const socket = { readyState: 1, send: (raw: string) => msgs.push(JSON.parse(raw)), on: () => {} };
  room.attach(socket as never);
  return { room, sent, msgs };
}

/** Passa pelo banco de verdade: vira texto e volta. */
const viaJson = (d: LiveRoomDump) => JSON.parse(JSON.stringify(d)) as LiveRoomDump;
/** Igual tirando a marca de "mudou" (a sala restaurada marca tudo para mandar de novo à tela). */
const sameDump = (d: LiveRoomDump) => JSON.stringify(d, (k, v) => (k === 'dirty' ? undefined : v));

function tick(room: Room, ms: number) {
  for (let t = 0; t < ms; t += 100) {
    vi.advanceTimersByTime(100);
    room.tick();
  }
}

/** Snapshots de tudo o que a tela mostra (sem os campos que mudam a cada leitura). */
function view(room: Room) {
  const strip = (x: unknown) => JSON.parse(JSON.stringify(x ?? null, (k, v) => (k === 'serverNow' || k === 'recentHits' ? undefined : v)));
  return strip({
    active: room.activeGame(),
    boss: room.game ? room.game.snapshot() : null,
    race: room.raceSnapshot(),
    duel: room.duelSnapshot(),
    royale: room.royaleSnapshot(),
    kite: room.kiteSnapshot(),
    defense: room.defenseSnapshot(),
    termo: room.termoSnapshot(),
    penalty: room.penaltySnapshot(),
    challenge: room.challengeSnapshot(),
    giveaway: room.giveawaySnapshot(),
  });
}

describe('live-state: codificação', () => {
  it('guarda Map, Set, undefined, Infinity e chaves com $', () => {
    const v = { m: new Map([['a', new Set([1, 2])]]), u: undefined, inf: -Infinity, $x: 1, list: [new Map([[1, 'b']])] };
    const back = decodeValue(JSON.parse(JSON.stringify(encodeValue(v)))) as typeof v;
    expect(back.m.get('a')).toEqual(new Set([1, 2]));
    expect('u' in back && back.u === undefined).toBe(true);
    expect(back.inf).toBe(-Infinity);
    expect(back.$x).toBe(1);
    expect(back.list[0].get(1)).toBe('b');
  });

  it('empurra só os horários pelo tempo da troca', () => {
    const back = decodeValue({ at: 1_700_000_000_000, hp: 5000 }, 3000) as { at: number; hp: number };
    expect(back).toEqual({ at: 1_700_000_003_000, hp: 5000 });
  });

  it('recusa objetos de classe (que perderiam os métodos)', () => {
    class X {
      a = 1;
    }
    expect(() => encodeValue({ x: new X() })).toThrow(/classe/);
  });
});

describe('live-state: a sala continua depois da troca de servidor', () => {
  beforeEach(() => vi.useFakeTimers({ now: 1_700_000_000_000 }));
  afterEach(() => vi.useRealTimers());

  const cases: [string, (r: Room) => void, string[]][] = [
    ['boss', (r) => r.startBoss(r.lastConfig, 'fixed'), ['!atk', '!atk', '!ult']],
    ['corrida', (r) => r.startRace(), ['!correr', '!entrar']],
    ['duelo', (r) => r.startDuel(), ['!duelo', '!1']],
    ['battle royale', (r) => r.startRoyale(), ['!entrar', '!cair praia']],
    ['pipa', (r) => r.startKite(), ['!pipa', '!pipa raia']],
    ['defesa', (r) => r.startDefense(), ['!arqueiro', '!mago']],
    ['termo', (r) => r.startTermo(), ['!t casal', '!t porta']],
    ['pênalti', (r) => r.startPenalty(), ['!a', '!b']],
    ['desafio', (r) => r.startChallengeVote(), ['!1', '!2']],
  ];

  for (const [name, start, cmds] of cases) {
    it(name, () => {
      const a = makeRoom();
      start(a.room);
      a.room.startGiveaway('Gift card', { minutes: 5 });
      for (let i = 0; i < 12; i++) a.room.handleChat(chat(`u${i}`, cmds[i % cmds.length]));
      for (let i = 0; i < 6; i++) a.room.handleChat(chat(`g${i}`, '!participar'));
      tick(a.room, 1500);
      expect(a.room.persistable()).toBe(true);

      const before = view(a.room);
      const dump = viaJson(a.room.dumpLive());

      const b = makeRoom();
      expect(b.room.persistable()).toBe(false);
      expect(b.room.restoreLive(dump)).toBe(true);
      expect(view(b.room)).toEqual(before);
      // uma foto nova da sala restaurada é igual à original
      expect(sameDump(viaJson(b.room.dumpLive()))).toBe(sameDump(dump));

      // o jogo segue andando sem erro e sem repetir o anúncio de abertura
      // e não repete nenhum anúncio que a outra instância já fez
      const spoken = b.sent.length;
      tick(b.room, 300);
      vi.advanceTimersByTime(5000);
      expect(b.sent.slice(spoken)).toEqual([]);
      for (let i = 0; i < 6; i++) b.room.handleChat(chat(`n${i}`, cmds[i % cmds.length]));
      tick(b.room, 120_000);
    });
  }

  it('sorteio fechado esperando o streamer sortear continua igual', () => {
    const a = makeRoom();
    a.room.startGiveaway('Teclado', { minutes: 5 });
    for (let i = 0; i < 20; i++) a.room.handleChat(chat(`g${i}`, '!participar'));
    a.room.closeGiveaway();
    const dump = viaJson(a.room.dumpLive());
    const b = makeRoom();
    b.room.restoreLive(dump);
    expect(b.room.giveawaySnapshot()?.status).toBe('closed');
    expect(b.room.giveawaySnapshot()?.entries).toBe(20);
    expect(b.room.drawGiveaway()).toEqual({ ok: true });
    expect(b.room.giveawaySnapshot()?.status).toBe('rolling');
  });

  it('sala sem nada rolando não precisa ser guardada', () => {
    const { room } = makeRoom();
    expect(room.persistable()).toBe(false);
  });
});
