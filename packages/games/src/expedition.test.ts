import { describe, expect, it } from 'vitest';
import { normalizeExpeditionConfig, type ChatEvent, type SupportEvent } from '@clipei/shared';
import { ExpeditionGame, expEnemyHp, expSeasonOf, expXpToNext, type ExpeditionSave } from './expedition.ts';

const T0 = Date.UTC(2026, 11, 8, 20); // 8/dez, 17h em Brasília

const chat = (name: string, text: string, extra: Partial<ChatEvent['user']> = {}): ChatEvent => ({
  id: Math.random().toString(36),
  platform: 'twitch',
  channelId: 'c',
  text,
  ts: 0,
  user: { id: name, login: name, displayName: name, isSub: false, isMod: false, isVip: false, isBroadcaster: false, ...extra },
});

function game(patch: Parameters<typeof normalizeExpeditionConfig>[0] = {}, save: ExpeditionSave | null = null) {
  return new ExpeditionGame(normalizeExpeditionConfig({ enabled: true, ...patch }), () => save);
}

/** Avança o relógio rodando a expedição a cada 250 ms. */
function run(g: ExpeditionGame, from: number, ms: number, running = true) {
  const say: string[] = [];
  let coins = 0;
  for (let t = from; t <= from + ms; t += 250) {
    const r = g.tick(t, running);
    say.push(...r.say);
    coins += r.coins.reduce((a, c) => a + c.amount, 0);
  }
  return { say, coins, now: from + ms };
}

describe('Expedição do Chat', () => {
  it('quem está no chat ganha XP assistindo e o grupo derrota monstros', () => {
    const g = game();
    for (let i = 0; i < 5; i++) g.present(`twitch:v${i}`, `v${i}`, 'twitch', T0);
    const { coins } = run(g, T0, 5 * 60_000);
    const snap = g.snapshot(T0 + 5 * 60_000);
    expect(snap.party).toBe(5);
    expect(snap.kills).toBeGreaterThan(5);
    expect(snap.floor).toBeGreaterThan(1);
    expect(snap.heroes[0].lv).toBeGreaterThan(1);
    expect(coins).toBeGreaterThan(0);
  });

  it('sem ninguém no grupo nada acontece; fora da live também não', () => {
    const g = game();
    run(g, T0, 60_000);
    expect(g.snapshot(T0 + 60_000).kills).toBe(0);
    g.present('twitch:a', 'a', 'twitch', T0);
    run(g, T0, 60_000, false);
    expect(g.snapshot(T0 + 60_000).kills).toBe(0);
    expect(g.snapshot(T0 + 60_000).running).toBe(false);
  });

  it('!classe escolhe a classe e responde a lista quando não reconhece', () => {
    const g = game();
    expect(g.handle(chat('ana', '!classe'), T0).reply).toMatch(/Guerreiro.*Mago.*Arqueiro.*Clérigo.*Ladino/);
    expect(g.handle(chat('ana', '!classe maga'), T0).reply).toMatch(/ana agora é Mago/);
    expect(g.handle(chat('ana', '!classe banana'), T0).reply).toMatch(/escolha sua classe/);
    expect(g.heroRows()[0].cls).toBe('mago');
    expect(g.handle(chat('ana', '!heroi'), T0).reply).toMatch(/ana · nível 1 Mago/);
  });

  it('!skill dá um golpe forte e tem espera de 90 s', () => {
    const g = game();
    g.handle(chat('ana', 'oi'), T0);
    g.tick(T0, true);
    const hp0 = g.snapshot(T0).enemy!.hp;
    g.handle(chat('ana', '!skill'), T0 + 10);
    const hp1 = g.snapshot(T0 + 10).enemy?.hp ?? 0;
    expect(hp1).toBeLessThan(hp0);
    expect(g.snapshot(T0 + 10).events.some((e) => e.kind === 'skill' && e.name === 'ana')).toBe(true);
    const before = g.snapshot(T0 + 20).events.length;
    g.handle(chat('ana', '!skill'), T0 + 20);
    expect(g.snapshot(T0 + 20).events.filter((e) => e.kind === 'skill')).toHaveLength(1);
    expect(g.snapshot(T0 + 20).events.length).toBe(before);
  });

  it('chefe a cada 5 andares: perde, volta um andar, treina e tenta de novo', () => {
    // 1 herói nível 1 contra o chefe do andar 5: não dá tempo
    const save: ExpeditionSave = { v: 1, season: expSeasonOf(T0), floor: 5, wave: 1, best: 5, kills: 0, lastAt: 0, heroes: {}, hall: [] };
    const g = game({}, save);
    g.present('twitch:a', 'a', 'twitch', T0);
    g.tick(T0, true);
    expect(g.snapshot(T0).enemy?.skin).not.toBeNull();
    expect(g.snapshot(T0).enemy?.maxHp).toBe(expEnemyHp(5, true));
    const r = run(g, T0, 31_000);
    expect(r.say.some((t) => /venceu desta vez/.test(t))).toBe(true);
    const snap = g.snapshot(r.now);
    expect(snap.floor).toBe(4);
    expect(snap.retryAt).not.toBeNull();
    expect(snap.events.some((e) => e.kind === 'boss-fail')).toBe(true);
    // enquanto espera, fica no andar 4
    run(g, r.now, 60_000);
    expect(g.snapshot(r.now + 60_000).floor).toBe(4);
  });

  it('limite diário: depois das horas do dia, para de ganhar XP por assistir', () => {
    const g = game({ dailyHours: 1 });
    g.present('twitch:a', 'a', 'twitch', T0);
    let now = T0;
    // mantém presente por 2 h, sem monstros (só XP de assistir): conta só 1 h
    for (let i = 0; i < 120; i++) {
      g.present('twitch:a', 'a', 'twitch', now);
      run(g, now, 60_000);
      now += 60_000;
    }
    const save = g.snapshotSave().heroes['twitch:a'];
    expect(save.dm).toBeGreaterThanOrEqual(3_600_000);
    expect(save.dm).toBeLessThan(3_700_000);
  });

  it('Fúria: bits viram dano x2 por alguns segundos', () => {
    const g = game({ furyPer100Bits: 30 });
    const e: SupportEvent = { kind: 'bits', platform: 'twitch', user: { id: 'b', name: 'bia' }, amount: 200 };
    expect(g.support(e, T0)).toBe(60);
    expect(g.snapshot(T0).fury?.until).toBe(T0 + 60_000);
    expect(g.support({ ...e, kind: 'sub', amount: 1 }, T0)).toBe(60);
    expect(g.snapshot(T0).fury?.until).toBe(T0 + 120_000);
  });

  it('progresso offline: ao voltar depois de horas, conta o que a guilda fez', () => {
    const g = game();
    for (let i = 0; i < 8; i++) g.present(`twitch:v${i}`, `v${i}`, 'twitch', T0);
    const a = run(g, T0, 20 * 60_000);
    const floor = g.snapshot(a.now).floor;
    run(g, a.now, 1000, false);
    const save = JSON.parse(JSON.stringify(g.snapshotSave())) as ExpeditionSave;
    const killsBefore = save.kills;
    // servidor novo, 6 h depois
    const g2 = game({}, save);
    const back = a.now + 6 * 3_600_000;
    const r = g2.tick(back, true);
    expect(r.say.some((t) => /Enquanto vocês estavam fora \(6 h\)/.test(t))).toBe(true);
    expect(g2.snapshot(back).kills).toBeGreaterThan(killsBefore);
    expect(g2.snapshot(back).floor).toBeGreaterThanOrEqual(floor);
  });

  it('virou o mês: temporada nova no andar 1, níveis continuam, hall da fama guarda o recorde', () => {
    const g = game();
    for (let i = 0; i < 5; i++) g.present(`twitch:v${i}`, `v${i}`, 'twitch', T0);
    run(g, T0, 10 * 60_000);
    const lv = g.heroRows()[0].lv;
    const best = g.snapshot(T0).best;
    const jan = Date.UTC(2027, 0, 1, 12);
    const r = g.tick(jan, true);
    expect(r.say.some((t) => /Fim da temporada de dezembro de 2026/.test(t))).toBe(true);
    const snap = g.snapshot(jan);
    expect(snap.floor).toBe(1);
    expect(snap.season).toBe('2027-01');
    expect(g.heroRows()[0].lv).toBe(lv);
    expect(g.hall()[0]).toMatchObject({ season: '2026-12', best });
  });

  it('mods pausam e continuam pelo chat; espectadores não', () => {
    const g = game();
    expect(g.handle(chat('ana', '!expedicao pausar'), T0).reply).toMatch(/Expedição: andar 1/);
    expect(g.paused).toBe(false);
    expect(g.handle(chat('mod', '!expedicao pausar', { isMod: true }), T0).reply).toMatch(/pausada/);
    expect(g.paused).toBe(true);
    g.handle(chat('mod', '!expedicao continuar', { isMod: true }), T0);
    expect(g.paused).toBe(false);
  });

  it('a curva de nível cresce', () => {
    expect(expXpToNext(1)).toBe(40);
    expect(expXpToNext(10)).toBeGreaterThan(expXpToNext(9));
  });
});
